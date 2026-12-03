// Bezpieczne pobieranie cudzych stron. KAŻDE połączenie skanera idzie przez ten moduł (CLAUDE.md, SSRF).
// - adresy docelowe sprawdzane po rozwiązaniu DNS, przy samym połączeniu (chroni też przed DNS rebinding),
// - przekierowania obsługiwane ręcznie, każde sprawdzane od nowa,
// - tylko http/https na portach 80/443, limity czasu, rozmiaru i liczby przekierowań.
import { BlockList, isIP, isIPv4 } from 'node:net';
import dns from 'node:dns';
import tls from 'node:tls';
import { Agent, fetch as ufetch } from 'undici';
import type { Certyfikat, Odpowiedz } from './typy.ts';

export const USER_AGENT = 'Mozilla/5.0 (compatible; WebMeterBot/1.0; +https://webmeter.pl/bot)';

const zablokowane = new BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) zablokowane.addSubnet(a, p, 'ipv4');
for (const [a, p] of [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['2001:db8::', 32],
  ['100::', 64], ['2001::', 23], ['::', 96],
] as const) zablokowane.addSubnet(a, p, 'ipv6');

/** Czy wolno łączyć się z tym adresem IP. */
export function ipDozwolone(ip: string): boolean {
  const czysty = ip.replace(/^\[|\]$/g, '').split('%')[0];
  const wersja = isIP(czysty);
  if (!wersja) return false;
  if (wersja === 4) return !zablokowane.check(czysty, 'ipv4');
  const v6 = czysty.toLowerCase();
  // IPv4 zapisane w IPv6 (::ffff:a.b.c.d, 64:ff9b::a.b.c.d) sprawdzamy jako IPv4.
  const osadzone = v6.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (osadzone) return isIPv4(osadzone[1]) && !zablokowane.check(osadzone[1], 'ipv4');
  if (v6.startsWith('::ffff:') || v6.startsWith('64:ff9b:')) return false;
  return !zablokowane.check(v6, 'ipv6');
}

export class BladSieci extends Error {}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

/** Lookup dla połączeń: rozwiązuje nazwę i odrzuca, jeśli KTÓRYKOLWIEK adres jest niedozwolony. */
export function bezpiecznyLookup(hostname: string, options: dns.LookupOptions, cb: LookupCb): void {
  dns.lookup(hostname, { all: true, family: options?.family ?? 0 }, (err, adresy) => {
    if (err) return cb(err, '');
    const lista = adresy as dns.LookupAddress[];
    if (!lista.length || lista.some((a) => !ipDozwolone(a.address))) {
      const e = new BladSieci(`Adres ${hostname} wskazuje na sieć, której nie skanujemy.`) as NodeJS.ErrnoException;
      e.code = 'EWEBMETER_BLOCKED';
      return cb(e, '');
    }
    if (options?.all) return cb(null, lista);
    cb(null, lista[0].address, lista[0].family);
  });
}

const agent = new Agent({
  connect: { lookup: bezpiecznyLookup as never, timeout: 10_000 },
  headersTimeout: 15_000,
  bodyTimeout: 15_000,
});

function sprawdzUrl(u: URL): void {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new BladSieci(`Niedozwolony protokół: ${u.protocol}`);
  if (u.port && u.port !== '80' && u.port !== '443') throw new BladSieci(`Niedozwolony port: ${u.port}`);
  if (u.username || u.password) throw new BladSieci('Adres z danymi logowania.');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(h) && !ipDozwolone(h)) throw new BladSieci('Przekierowanie do sieci, której nie skanujemy.');
}

export interface OpcjePobrania { maxBajtow?: number; maxPrzekierowan?: number; zwrocPrzekierowanie?: boolean; metoda?: 'GET' | 'HEAD'; timeoutMs?: number }

export async function pobierz(adres: string, o: OpcjePobrania = {}): Promise<Odpowiedz> {
  const maxBajtow = o.maxBajtow ?? 3_000_000;
  const maxPrzekierowan = o.maxPrzekierowan ?? 5;
  const przekierowania: string[] = [];
  let url = new URL(adres);
  for (let i = 0; ; i++) {
    sprawdzUrl(url);
    const t0 = performance.now();
    const ctrl = new AbortController();
    const zegar = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20_000);
    try {
      const res = await ufetch(url, {
        method: o.metoda ?? 'GET', redirect: 'manual', dispatcher: agent, signal: ctrl.signal,
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8', 'accept-language': 'pl,en;q=0.5' },
      });
      const msDoNaglowkow = Math.round(performance.now() - t0);
      const naglowki: Record<string, string> = {};
      res.headers.forEach((v, k) => { naglowki[k] = v; });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location') && !o.zwrocPrzekierowanie) {
        await res.body?.cancel();
        if (i >= maxPrzekierowan) throw new BladSieci('Za dużo przekierowań.');
        const nast = new URL(res.headers.get('location')!, url);
        przekierowania.push(nast.toString());
        url = nast;
        continue;
      }
      let bajty = 0; let obcieto = false; const kawalki: Uint8Array[] = [];
      if (res.body && o.metoda !== 'HEAD') {
        for await (const k of res.body as AsyncIterable<Uint8Array>) {
          bajty += k.byteLength;
          if (bajty > maxBajtow) {
            // Zachowaj to, co mieści się w limicie; break zamyka strumień bez błędu AbortError.
            kawalki.push(k.subarray(0, Math.max(0, maxBajtow - (bajty - k.byteLength))));
            obcieto = true; bajty = maxBajtow;
            break;
          }
          kawalki.push(k);
        }
      }
      const cialo = new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(kawalki));
      return { url: url.toString(), status: res.status, naglowki, cialo, bajty, obcieto, msDoNaglowkow, przekierowania };
    } catch (e) {
      if (e instanceof BladSieci) throw e;
      const przyczyna = (e as { cause?: { code?: string; message?: string } }).cause;
      if (przyczyna?.code === 'EWEBMETER_BLOCKED') throw new BladSieci(przyczyna.message ?? 'Zablokowany adres.');
      if ((e as Error).name === 'AbortError') throw new BladSieci('Strona nie odpowiedziała w czasie.');
      throw new BladSieci(`Nie udało się połączyć: ${przyczyna?.code ?? (e as Error).message}`);
    } finally {
      clearTimeout(zegar);
    }
  }
}

/** Certyfikat TLS hosta. Łączymy się z adresem sprawdzonym przez bezpiecznyLookup. */
export function sprawdzCertyfikat(host: string): Promise<Certyfikat> {
  return new Promise((resolve) => {
    bezpiecznyLookup(host, {}, (err, adres) => {
      if (err) return resolve({ wazny: false, blad: err.message });
      const s = tls.connect({ host: adres as string, port: 443, servername: host, rejectUnauthorized: false, timeout: 10_000 });
      const koniec = (c: Certyfikat) => { s.destroy(); resolve(c); };
      s.once('secureConnect', () => {
        const cert = s.getPeerCertificate();
        const wygasa = cert?.valid_to ? new Date(cert.valid_to) : undefined;
        koniec({
          wazny: s.authorized,
          blad: s.authorized ? undefined : String(s.authorizationError ?? 'nieznany błąd'),
          wystawca: [cert?.issuer?.O ?? cert?.issuer?.CN].flat()[0],
          wygasa: wygasa?.toISOString(),
          dniDoKonca: wygasa ? Math.floor((wygasa.getTime() - Date.now()) / 86_400_000) : undefined,
          protokol: s.getProtocol() ?? undefined,
          nazwy: cert?.subjectaltname?.split(', ').map((x) => x.replace(/^DNS:/, '')).slice(0, 10),
        });
      });
      s.once('timeout', () => koniec({ wazny: false, blad: 'Brak odpowiedzi na porcie 443.' }));
      s.once('error', (e) => koniec({ wazny: false, blad: e.message }));
    });
  });
}
