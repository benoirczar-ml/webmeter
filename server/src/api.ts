import Fastify from 'fastify';
import { randomBytes, createHash } from 'node:crypto';
import { PgBoss } from 'pg-boss';
import { baza, migruj, wykluczona } from './core/baza.ts';
import { normalizujDomene, BladAdresu } from './core/adres.ts';
import { wyslijOczekujace } from './core/wysylka.ts';
import { NARZEDZIA, startListyCert } from './narzedzia.ts';
import { migrujPodatnosci } from './core/podatnosci.ts';

const REGULAMIN_WERSJA = process.env.REGULAMIN_WERSJA ?? '2026-12-04';
// Musi być identyczna z etykietą checkboxa w ScanForm.astro (zapisujemy dokładną treść zgody).
export const TRESC_ZGODY = 'Zgadzam się na otrzymywanie e-mailem od Jarosława Katy (WebMeter) przypomnień o ponownym pomiarze oraz informacji o nowych funkcjach i usługach WebMeter. Zgodę mogę wycofać w każdej chwili.';
const LIMIT_EMAIL = Number(process.env.LIMIT_EMAIL ?? 3);
const LIMIT_IP = Number(process.env.LIMIT_IP ?? 5);
// Skrót IP do limitów: sól losowana raz na dobę i trzymana tylko w pamięci procesu (nigdzie niezapisana).
// Po zmianie doby (albo restarcie) starej soli już nie ma, więc zapisanych skrótów nie da się powiązać z adresem IP.
let sol = { dzien: '', wartosc: randomBytes(32) };
function skrotIp(ip: string): string {
  const dzien = new Date().toISOString().slice(0, 10);
  if (sol.dzien !== dzien) sol = { dzien, wartosc: randomBytes(32) };
  return createHash('sha256').update(sol.wartosc).update(ip).digest('hex').slice(0, 32);
}
const WYKLUCZONA = 'Właściciel tej domeny poprosił o wyłączenie jej z badań WebMeter.';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[a-z]{2,}$/i;

async function turnstileOk(token: unknown, ip: string): Promise<boolean> {
  const sekret = process.env.TURNSTILE_SECRET;
  if (!sekret) return true; // do czasu podpięcia Turnstile (PLAN.md, etap 2d)
  if (typeof token !== 'string' || !token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: sekret, response: token, remoteip: ip }), signal: AbortSignal.timeout(8_000),
  }).then((x) => x.json()).catch(() => ({ success: false }));
  return !!(r as { success?: boolean }).success;
}

// Bez logowania każdego żądania: nie trzymamy dziennika odwiedzin z adresami IP (polityka prywatności).
const app = Fastify({ trustProxy: true, bodyLimit: 10_000, logger: { level: 'info' }, disableRequestLogging: true });
const boss = new PgBoss({ connectionString: process.env.DATABASE_URL });

app.get('/api/zdrowie', async () => ({ ok: true }));

app.post('/api/skan', async (req, rep) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (b.regulamin !== true) return rep.code(400).send({ blad: 'Zaakceptuj regulamin.' });
  // E-mail jest dobrowolny: raport otwiera się w przeglądarce, mail to tylko kopia linku.
  const email = String(b.email ?? '').trim().toLowerCase() || null;
  if (email && (!EMAIL.test(email) || email.length > 254)) return rep.code(400).send({ blad: 'Podaj poprawny adres e-mail albo zostaw pole puste.' });
  if (b.marketing === true && !email) return rep.code(400).send({ blad: 'Zgoda na wiadomości wymaga adresu e-mail.' });
  let domena: string;
  try { domena = normalizujDomene(String(b.domena ?? '')); } catch (e) {
    return rep.code(400).send({ blad: e instanceof BladAdresu ? e.message : 'Niepoprawny adres strony.' });
  }
  if (await wykluczona(domena)) return rep.code(403).send({ blad: WYKLUCZONA });
  if (!(await turnstileOk(b.turnstile, req.ip))) return rep.code(400).send({ blad: 'Weryfikacja antyspamowa nie przeszła. Odśwież stronę i spróbuj ponownie.' });

  const ip = skrotIp(req.ip);
  const { rows: [lim] } = await baza.query(
    `SELECT count(*) FILTER (WHERE email = $1) AS e, count(*) FILTER (WHERE ip_skrot = $2) AS i
       FROM zlecenia WHERE utworzono > now() - interval '24 hours' AND (email = $1 OR ip_skrot = $2)`, [email, ip]);
  if (email && Number(lim.e) >= LIMIT_EMAIL) return rep.code(429).send({ blad: `Limit: ${LIMIT_EMAIL} raporty na dobę na jeden adres e-mail.` });
  if (Number(lim.i) >= LIMIT_IP) return rep.code(429).send({ blad: 'Za dużo zleceń z tego połączenia. Spróbuj jutro.' });

  // Ten sam skan dla domeny: trwający albo gotowy z ostatnich 24 h.
  let skan = (await baza.query(
    `SELECT id, status FROM skany WHERE domena = $1 AND (status IN ('kolejka','trwa') OR (status = 'gotowy' AND zakonczono > now() - interval '24 hours'))
      ORDER BY utworzono DESC LIMIT 1`, [domena])).rows[0];
  if (!skan) {
    skan = (await baza.query(`INSERT INTO skany (domena) VALUES ($1) RETURNING id, status`, [domena])).rows[0];
    await boss.send('skan', { skanId: skan.id }, { retryLimit: 1, expireInSeconds: 300 });
  }
  const token = randomBytes(24).toString('base64url');
  await baza.query(
    `INSERT INTO zlecenia (skan_id, token, email, ip_skrot, regulamin_wersja) VALUES ($1, $2, $3, $4, $5)`,
    [skan.id, token, email, ip, REGULAMIN_WERSJA]);
  // Zgoda marketingowa (dobrowolna, osobny checkbox): zapisujemy dokładną treść, datę i IP jako dowód zgody.
  if (b.marketing === true && email) {
    await baza.query(
      `INSERT INTO zgody (email, tresc, ip, token) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET tresc = EXCLUDED.tresc, ip = EXCLUDED.ip, utworzono = now()`,
      [email, TRESC_ZGODY, req.ip, randomBytes(18).toString('base64url')]);
  }
  // Zawsze próbujemy: jeśli skan skończył się w międzyczasie, worker mógł już rozesłać maile bez tego zlecenia.
  wyslijOczekujace(skan.id).catch((e) => req.log.error(e));
  // Token raportu wraca do przeglądarki zlecającego (przekierowanie po skanie); jeśli podał e-mail, ten sam link idzie też mailem.
  return rep.code(202).send({ id: skan.id, status: skan.status, token });
});

// Postęp skanu na żywo (SSE). Bez wyników: raport otwiera się po tokenie zlecenia.
app.get('/api/skan/:id/postep', async (req, rep) => {
  const id = (req.params as { id: string }).id;
  if (!/^[0-9a-f-]{36}$/.test(id)) return rep.code(404).send();
  rep.hijack();
  rep.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  let poprzedni = ''; const start = Date.now();
  const tik = async () => {
    const s = (await baza.query(
      `SELECT status, etap, (SELECT count(*) FROM skany k WHERE k.status = 'kolejka' AND k.utworzono < s.utworzono) AS przed FROM skany s WHERE id = $1`, [id])).rows[0];
    const dane = JSON.stringify(s ? { status: s.status, etap: s.etap, przed: Number(s.przed) } : { status: 'brak' });
    if (dane !== poprzedni) { rep.raw.write(`data: ${dane}\n\n`); poprzedni = dane; }
    if (!s || s.status === 'gotowy' || s.status === 'blad' || Date.now() - start > 180_000) { clearInterval(t); rep.raw.end(); }
  };
  const t = setInterval(() => tik().catch(() => { clearInterval(t); rep.raw.end(); }), 1000);
  req.raw.on('close', () => clearInterval(t));
  await tik();
});

// Szybkie narzędzia: wynik od razu, bez maila i bez zapisu. Limit w pamięci: 30 użyć na godzinę na IP.
const uzycia = new Map<string, number[]>();
app.post('/api/narzedzie/:typ', async (req, rep) => {
  const typ = (req.params as { typ: string }).typ as keyof typeof NARZEDZIA;
  const fn = NARZEDZIA[typ];
  if (!fn) return rep.code(404).send({ blad: 'Nie ma takiego narzędzia.' });
  const b = (req.body ?? {}) as Record<string, unknown>;
  let domena: string;
  try { domena = normalizujDomene(String(b.domena ?? '')); } catch (e) { return rep.code(400).send({ blad: e instanceof BladAdresu ? e.message : 'Niepoprawny adres strony.' }); }
  if (await wykluczona(domena)) return rep.code(403).send({ blad: WYKLUCZONA });
  if (!(await turnstileOk(b.turnstile, req.ip))) return rep.code(400).send({ blad: 'Weryfikacja antyspamowa nie przeszła. Odśwież stronę i spróbuj ponownie.' });
  const klucz = skrotIp(req.ip); const teraz = Date.now();
  const lista = (uzycia.get(klucz) ?? []).filter((t) => teraz - t < 3600_000);
  if (lista.length >= 30) return rep.code(429).send({ blad: 'Za dużo sprawdzeń z tego połączenia. Spróbuj za godzinę.' });
  lista.push(teraz); uzycia.set(klucz, lista);
  try { return await fn(domena); } catch (e) { req.log.error(e); return rep.code(502).send({ blad: 'Nie udało się sprawdzić tej strony.' }); }
});
setInterval(() => { const t = Date.now(); for (const [k, v] of uzycia) if (v.every((x) => t - x > 3600_000)) uzycia.delete(k); }, 600_000).unref();

app.get('/api/raport/:token', async (req, rep) => {
  const token = (req.params as { token: string }).token;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return rep.code(404).send({ blad: 'Nie ma takiego raportu.' });
  const r = (await baza.query(
    `UPDATE zlecenia z SET otwarto = coalesce(z.otwarto, now()) FROM skany s
      WHERE z.token = $1 AND s.id = z.skan_id RETURNING s.domena, s.status, s.raport, s.zakonczono`, [token])).rows[0];
  if (r && (r.status === 'kolejka' || r.status === 'trwa')) return rep.code(202).send({ status: r.status });
  if (!r || r.status !== 'gotowy') return rep.code(404).send({ blad: 'Nie ma takiego raportu albo link wygasł.' });
  rep.header('cache-control', 'private, no-store').header('x-robots-tag', 'noindex');
  return r.raport;
});

// Anonimowy licznik wejść (sendBeacon z web/src/scripts/licznik.ts). Zapisujemy wyłącznie zbiorcze liczby:
// dzień + ścieżka + domena źródła. Bez IP, bez User-Agenta, bez ciasteczek i identyfikatorów.
const SCIEZKA = /^\/[a-z0-9-]{0,60}$/;
const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|fetch|monitor/i;
app.post('/api/s', async (req, rep) => {
  rep.code(204);
  if (ROBOT.test(String(req.headers['user-agent'] ?? ''))) return;
  let b: Record<string, unknown> = {};
  try { b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body as Record<string, unknown>) ?? {}; } catch { return; }
  const sciezka = String(b.p ?? '').replace(/\.html$/, '').replace(/\/index$/, '/');
  if (!SCIEZKA.test(sciezka)) return;
  let zrodlo = 'bezpośrednio';
  const r = String(b.r ?? '');
  if (r) { try { const h = new URL(r).hostname.toLowerCase().replace(/^www\./, ''); if (h && h !== 'webmeter.pl') zrodlo = h.slice(0, 100); } catch { /* pomiń */ } }
  await baza.query(
    `INSERT INTO statystyki (dzien, sciezka, zrodlo, n) VALUES (current_date, $1, $2, 1)
     ON CONFLICT (dzien, sciezka, zrodlo) DO UPDATE SET n = statystyki.n + 1`, [sciezka, zrodlo]).catch(() => {});
});

// Wycofanie zgody marketingowej jednym kliknięciem (link w każdym mailu do osoby, która ją wyraziła).
app.post('/api/wypisz', async (req, rep) => {
  const token = String((req.body as Record<string, unknown> | undefined)?.token ?? '');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return rep.code(400).send({ blad: 'Niepoprawny link.' });
  const r = await baza.query(`DELETE FROM zgody WHERE token = $1`, [token]);
  return { ok: true, wypisano: (r.rowCount ?? 0) > 0 };
});

app.post('/api/usun', async (req, rep) => {
  let domena: string;
  try { domena = normalizujDomene(String((req.body as Record<string, unknown> | undefined)?.domena ?? '')); } catch { return rep.code(400).send({ blad: 'Niepoprawny adres strony.' }); }
  const r = await baza.query(`DELETE FROM skany WHERE domena = $1 OR domena = $2`, [domena, domena.startsWith('www.') ? domena.slice(4) : `www.${domena}`]);
  req.log.info({ domena, usunieto: r.rowCount }, 'usunięcie historii domeny');
  return { ok: true, usunieto: r.rowCount };
});

await migruj();
await migrujPodatnosci();
startListyCert();
await boss.start();
await boss.createQueue('skan').catch(() => {});
await app.listen({ host: '0.0.0.0', port: 3000 });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await app.close(); await boss.stop(); await baza.end(); process.exit(0); });
