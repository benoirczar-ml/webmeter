// Cotygodniowy raport SEO: Google Search Console (frazy, pozycje, indeksowanie każdej strony z mapy),
// Bing Webmaster (gdy jest klucz) i nasz anonimowy licznik. Zapis w tabeli seo_pomiary, mail do administratora.
// Ręcznie: docker compose exec -T worker node src/raport-seo.ts [--wyslij]
import { baza } from './core/baza.ts';
import { gsc, usluga, gscDostepne } from './core/gsc.ts';
import { wyslij } from './core/mail.ts';

const STRONA = 'https://webmeter.pl';
const dzien = (d: Date) => d.toISOString().slice(0, 10);
const dniTemu = (n: number) => dzien(new Date(Date.now() - n * 86_400_000));

interface Wiersz { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }

async function daneGoogle() {
  const u = await usluga();
  const sciezka = `sites/${encodeURIComponent(u)}/searchAnalytics/query`;
  // Dane GSC mają 2–3 dni opóźnienia: okno 7 dni kończy się 3 dni temu.
  const okno = { startDate: dniTemu(9), endDate: dniTemu(3) };
  const [suma, frazy, strony] = await Promise.all([
    gsc<{ rows?: Wiersz[] }>(sciezka, { ...okno, dimensions: [] }),
    gsc<{ rows?: Wiersz[] }>(sciezka, { ...okno, dimensions: ['query'], rowLimit: 250 }),
    gsc<{ rows?: Wiersz[] }>(sciezka, { ...okno, dimensions: ['page'], rowLimit: 100 }),
  ]);
  const mapa = await fetch(`${STRONA}/sitemap.xml`).then((r) => r.text());
  const adresy = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const indeks: { url: string; stan: string; pobrano?: string }[] = [];
  for (const url of adresy) {
    const i = await gsc<{ inspectionResult?: { indexStatusResult?: { coverageState?: string; verdict?: string; lastCrawlTime?: string } } }>(
      'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: u, languageCode: 'pl' }).catch(() => undefined);
    const r = i?.inspectionResult?.indexStatusResult;
    indeks.push({ url: url.replace(STRONA, '') || '/', stan: r?.coverageState ?? 'błąd sprawdzenia', pobrano: r?.lastCrawlTime });
  }
  const s = suma.rows?.[0];
  const f = frazy.rows ?? [];
  return {
    okno,
    klikniecia: s?.clicks ?? 0, wyswietlenia: s?.impressions ?? 0, pozycja: s ? Math.round(s.position * 10) / 10 : null,
    frazy: f.length,
    top3: f.filter((x) => x.position <= 3).length, top10: f.filter((x) => x.position <= 10).length,
    najlepsze: f.sort((a, b) => b.impressions - a.impressions).slice(0, 15).map((x) => ({ fraza: x.keys[0], wysw: x.impressions, klik: x.clicks, poz: Math.round(x.position * 10) / 10 })),
    // „Prawie na pierwszej stronie”: tu poprawki dają najwięcej.
    blisko: f.filter((x) => x.position > 7 && x.position <= 20).sort((a, b) => b.impressions - a.impressions).slice(0, 15)
      .map((x) => ({ fraza: x.keys[0], wysw: x.impressions, poz: Math.round(x.position * 10) / 10 })),
    strony: (strony.rows ?? []).slice(0, 15).map((x) => ({ strona: x.keys[0].replace(STRONA, '') || '/', wysw: x.impressions, klik: x.clicks, poz: Math.round(x.position * 10) / 10 })),
    zaindeksowane: indeks.filter((x) => /zindeksowan|indexed/i.test(x.stan) && !/nie/i.test(x.stan)).length,
    wMapie: adresy.length,
    indeks,
  };
}

async function daneBing() {
  const k = process.env.BING_KLUCZ;
  if (!k) return undefined;
  const api = (m: string) => fetch(`https://ssl.bing.com/webmaster/api.svc/json/${m}?siteUrl=${encodeURIComponent(STRONA + '/')}&apikey=${k}`, { signal: AbortSignal.timeout(20_000) })
    .then((r) => r.json() as Promise<{ d?: { Query?: string; Impressions: number; Clicks: number; AvgImpressionPosition?: number; Date?: string }[] }>).catch(() => ({ d: [] }));
  const [ruch, frazy] = await Promise.all([api('GetRankAndTrafficStats'), api('GetQueryStats')]);
  const od = Date.now() - 7 * 86_400_000;
  const tydzien = (ruch.d ?? []).filter((x) => Number(x.Date?.match(/\d+/)?.[0] ?? 0) >= od);
  return {
    wyswietlenia: tydzien.reduce((a, x) => a + x.Impressions, 0), klikniecia: tydzien.reduce((a, x) => a + x.Clicks, 0),
    frazy: (frazy.d ?? []).sort((a, b) => b.Impressions - a.Impressions).slice(0, 10).map((x) => ({ fraza: x.Query, wysw: x.Impressions, klik: x.Clicks, poz: x.AvgImpressionPosition })),
  };
}

async function daneLicznika() {
  const q = (sql: string) => baza.query(sql).then((r) => r.rows);
  return {
    wejscia: (await q(`SELECT coalesce(sum(n),0)::int AS n FROM statystyki WHERE dzien > current_date - 7`))[0].n as number,
    zrodla: await q(`SELECT zrodlo, sum(n)::int AS n FROM statystyki WHERE dzien > current_date - 7 GROUP BY zrodlo ORDER BY 2 DESC LIMIT 12`),
    strony: await q(`SELECT sciezka, sum(n)::int AS n FROM statystyki WHERE dzien > current_date - 7 GROUP BY sciezka ORDER BY 2 DESC LIMIT 12`),
  };
}

function tekst(d: { google?: Awaited<ReturnType<typeof daneGoogle>>; bing?: Awaited<ReturnType<typeof daneBing>>; licznik: Awaited<ReturnType<typeof daneLicznika>> }): string {
  const L: string[] = [`Raport SEO WebMeter, ${dzien(new Date())}`, ''];
  const g = d.google;
  if (g) {
    L.push(`GOOGLE (${g.okno.startDate} – ${g.okno.endDate})`,
      `Zaindeksowane: ${g.zaindeksowane} z ${g.wMapie} stron z mapy`,
      `Wyświetlenia: ${g.wyswietlenia}, kliknięcia: ${g.klikniecia}, średnia pozycja: ${g.pozycja ?? '—'}`,
      `Frazy: ${g.frazy} (top 10: ${g.top10}, top 3: ${g.top3})`, '');
    if (g.najlepsze.length) { L.push('Najczęściej wyświetlane frazy:'); for (const x of g.najlepsze) L.push(`  ${x.fraza}: ${x.wysw} wyśw., ${x.klik} klik., poz. ${x.poz}`); L.push(''); }
    if (g.blisko.length) { L.push('Blisko pierwszej strony (poz. 8–20), do poprawy najpierw:'); for (const x of g.blisko) L.push(`  ${x.fraza}: poz. ${x.poz}, ${x.wysw} wyśw.`); L.push(''); }
    L.push('Stan indeksowania:'); for (const x of g.indeks) L.push(`  ${x.url}: ${x.stan}${x.pobrano ? ` (pobrano ${x.pobrano.slice(0, 10)})` : ''}`); L.push('');
  } else L.push('GOOGLE: brak klucza GSC_KLUCZ', '');
  const b = d.bing;
  if (b) { L.push('BING (7 dni)', `Wyświetlenia: ${b.wyswietlenia}, kliknięcia: ${b.klikniecia}`); for (const x of b.frazy) L.push(`  ${x.fraza}: ${x.wysw} wyśw., poz. ${x.poz ?? '—'}`); L.push(''); }
  L.push('NASZ LICZNIK (7 dni)', `Wejścia: ${d.licznik.wejscia}`, 'Źródła: ' + (d.licznik.zrodla.map((x) => `${x.zrodlo} ${x.n}`).join(', ') || 'brak'),
    'Strony: ' + (d.licznik.strony.map((x) => `${x.sciezka} ${x.n}`).join(', ') || 'brak'));
  return L.join('\n');
}

export async function raportSeo(wyslijMail: boolean): Promise<string> {
  await baza.query(`CREATE TABLE IF NOT EXISTS seo_pomiary (dzien date PRIMARY KEY, dane jsonb NOT NULL)`);
  const [google, bing, licznik] = await Promise.all([
    gscDostepne() ? daneGoogle().catch((e) => { console.error('GSC:', (e as Error).message); return undefined; }) : undefined,
    daneBing(), daneLicznika(),
  ]);
  const dane = { google, bing, licznik };
  await baza.query(`INSERT INTO seo_pomiary (dzien, dane) VALUES (current_date, $1) ON CONFLICT (dzien) DO UPDATE SET dane = EXCLUDED.dane`, [JSON.stringify(dane)]);
  const t = tekst(dane);
  if (wyslijMail) await wyslij('kontakt@webmeter.pl', `Raport SEO WebMeter ${dzien(new Date())}`, t, `<pre style="font:14px/1.5 monospace">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`);
  return t;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(await raportSeo(process.argv.includes('--wyslij')));
  await baza.end();
  process.exit(0); // otwarte połączenia keep-alive fetch trzymałyby proces
}
