import { Resolver } from 'node:dns/promises';
import { pobierz, sprawdzCertyfikat, BladSieci } from './siec.ts';
import type { Kontekst, Odpowiedz } from './typy.ts';

const resolver = new Resolver({ timeout: 5000, tries: 2 });

async function txt(nazwa: string): Promise<string[]> {
  try { return (await resolver.resolveTxt(nazwa)).map((r) => r.join('')); } catch { return []; }
}

async function bezBledu<T>(p: Promise<T>): Promise<T | undefined> {
  try { return await p; } catch { return undefined; }
}

/** Zbiera wszystko, czego potrzebują moduły: jedno pobranie strony, DNS, TLS, robots, llms, sitemap. */
export async function zbierzKontekst(domena: string): Promise<Kontekst> {
  const k: Kontekst = { domena, start: new Date().toISOString(), dns: { mx: [], txt: [], dmarc: [], caa: [] } };

  const [strona, http, cert, mx, txtRek, dmarc, caa] = await Promise.all([
    pobierz(`https://${domena}/`).catch((e: Error) => e),
    bezBledu(pobierz(`http://${domena}/`, { zwrocPrzekierowanie: true, maxBajtow: 50_000 })),
    sprawdzCertyfikat(domena),
    bezBledu(resolver.resolveMx(domena)),
    txt(domena),
    txt(`_dmarc.${domena}`),
    bezBledu(resolver.resolveCaa(domena)),
  ]);

  if (strona instanceof Error) k.bladStrony = strona instanceof BladSieci ? strona.message : 'Nie udało się pobrać strony.';
  else k.strona = strona;

  if (http) {
    const loc = http.naglowki['location'];
    k.httpPrzekierowujeNaHttps = http.status >= 300 && http.status < 400 && !!loc && loc.startsWith('https://');
  }
  k.certyfikat = cert;
  k.dns.mx = (mx ?? []).map((m) => m.exchange);
  k.dns.txt = txtRek;
  k.dns.dmarc = dmarc;
  k.dns.caa = (caa ?? []).flatMap((c) => (['issue', 'issuewild', 'iodef'] as const).filter((t) => t in c).map((t) => `${t} ${(c as unknown as Record<string, unknown>)[t]}`));

  // Pliki z katalogu głównego hosta, pod który faktycznie trafiliśmy (np. www.).
  const baza = k.strona ? new URL(k.strona.url).origin : `https://${domena}`;
  const [robots, llms] = await Promise.all([
    bezBledu(pobierz(`${baza}/robots.txt`, { maxBajtow: 500_000 })),
    bezBledu(pobierz(`${baza}/llms.txt`, { maxBajtow: 500_000 })),
  ]);
  k.robots = robots?.status === 200 ? robots : undefined;
  k.llms = llms;

  const zRobots = k.robots?.cialo.match(/^\s*sitemap:\s*(\S+)/im)?.[1];
  if (zRobots) k.sitemap = { url: zRobots, znaleziona: true };
  else {
    const sm: Odpowiedz | undefined = await bezBledu(pobierz(`${baza}/sitemap.xml`, { maxBajtow: 200_000 }));
    k.sitemap = { url: `${baza}/sitemap.xml`, znaleziona: !!sm && sm.status === 200 && /<(urlset|sitemapindex)/i.test(sm.cialo) };
  }
  return k;
}
