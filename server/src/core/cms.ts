// Rozpoznanie silnika strony (CMS, sklep, PHP) i dodatkowe sprawdzenia WordPressa.
// Zasada: tylko to, co jest publicznie dostępne dla każdego odwiedzającego (HTML, nagłówki,
// publiczne pliki readme wtyczek, publiczne API). Żadnego zgadywania ścieżek do kopii, .env, .git.
import type { CheerioAPI } from 'cheerio';
import { pobierz } from './siec.ts';
import type { Kontekst } from './typy.ts';
import { znajdzPodatnosci, prawaPodatnosci, type Podatnosc } from './podatnosci.ts';

export interface Dodatek { slug: string; rodzaj: 'wtyczka' | 'motyw'; wersja?: string; najnowsza?: string; podatnosci?: Podatnosc[] }
export interface DaneCms {
  platformy: string[];
  php?: { wersja: string; cykl: string; koniecWsparcia?: string; poKoncu?: boolean; tylkoBezpieczenstwo?: boolean };
  wordpress?: {
    wersja?: string;
    zrodloWersji?: string;
    najnowsza?: string;
    najnowszaWGalezi?: string;
    dodatki: Dodatek[];
    /** undefined = brak bazy podatności (nic nie twierdzimy) */
    podatnosciRdzenia?: Podatnosc[];
    bazaPodatnosci?: boolean;
    prawaPodatnosci?: string[];
    uzytkownicy?: number;
    uzytkownicyWiecej?: boolean;
    przykladLoginu?: string;
    xmlrpc?: boolean;
    listingUploads?: boolean;
  };
}

// ---- dane zewnętrzne (cache w pamięci procesu) ----
interface Cykl { cycle: string; eol: string | boolean; support: string | boolean; latest: string }
const cache = new Map<string, { t: number; v: unknown }>();
async function json<T>(url: string, ttlMs = 12 * 3600_000): Promise<T | undefined> {
  const c = cache.get(url);
  if (c && Date.now() - c.t < ttlMs) return c.v as T;
  try {
    const r = await pobierz(url, { maxBajtow: 2_000_000, timeoutMs: 10_000 });
    if (r.status !== 200) return undefined;
    const v = JSON.parse(r.cialo) as T;
    cache.set(url, { t: Date.now(), v });
    return v;
  } catch { return undefined; }
}
const cykle = (produkt: string) => json<Cykl[]>(`https://endoflife.date/api/${produkt}.json`);

/** Porównanie wersji typu 1.2.10 vs 1.10. Zwraca <0, 0, >0. */
export function porownaj(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// ---- rozpoznanie platform ----
const SYGNATURY: [string, (html: string, h: Record<string, string>, gen: string) => boolean][] = [
  ['WordPress', (x, h, g) => /\/wp-content\/|\/wp-includes\//i.test(x) || /api\.w\.org/i.test(h['link'] ?? '') || /^wordpress/i.test(g)],
  ['WooCommerce', (x, _h, g) => /\/plugins\/woocommerce\/|woocommerce-no-js/i.test(x) || /woocommerce/i.test(g)],
  ['PrestaShop', (x, h, g) => /prestashop/i.test(g) || /var\s+prestashop\s*=/i.test(x) || /PrestaShop-/i.test(h['set-cookie'] ?? '')],
  ['Shopify', (x, h) => /cdn\.shopify\.com/i.test(x) || 'x-shopid' in h || /shopify/i.test(h['powered-by'] ?? '')],
  ['Shoper', (x) => /\/\/(www\.)?shoper\.pl/i.test(x)],
  ['IdoSell', (x) => /idosell\.com|iai-shop/i.test(x)],
  ['Magento', (x, h) => /Magento_|mage\/cookies/i.test(x) || /mage-/i.test(h['set-cookie'] ?? '')],
  ['Joomla', (_x, _h, g) => /joomla/i.test(g)],
  ['Drupal', (_x, h, g) => /drupal/i.test(g) || 'x-drupal-cache' in h || /drupal/i.test(h['x-generator'] ?? '')],
  ['Wix', (_x, h) => 'x-wix-request-id' in h],
  ['Squarespace', (x) => /static1\.squarespace\.com/i.test(x)],
  ['Webflow', (x, _h, g) => /webflow/i.test(g) || /data-wf-site=/i.test(x)],
];

async function zLimitem<T, R>(lista: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const wyn: R[] = new Array(lista.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => {
    while (i < lista.length) { const j = i++; wyn[j] = await f(lista[j]); }
  }));
  return wyn;
}

async function wersjaDodatku(baza: string, d: Dodatek): Promise<void> {
  const sciezka = d.rodzaj === 'wtyczka' ? `wp-content/plugins/${d.slug}/readme.txt` : `wp-content/themes/${d.slug}/style.css`;
  const [plik, info] = await Promise.all([
    pobierz(`${baza}/${sciezka}`, { maxBajtow: 30_000, timeoutMs: 8000, maxPrzekierowan: 1 }).catch(() => undefined),
    json<{ version?: string; error?: string }>(d.rodzaj === 'wtyczka'
      ? `https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request[slug]=${encodeURIComponent(d.slug)}&request[fields][sections]=0`
      : `https://api.wordpress.org/themes/info/1.2/?action=theme_information&request[slug]=${encodeURIComponent(d.slug)}&request[fields][sections]=0`),
  ]);
  if (plik?.status === 200) {
    const m = d.rodzaj === 'wtyczka' ? plik.cialo.match(/^\s*Stable tag:\s*([0-9][\w.-]*)/im) : plik.cialo.match(/^\s*Version:\s*([0-9][\w.-]*)/im);
    if (m) d.wersja = m[1];
  }
  if (info?.version) d.najnowsza = info.version;
}

/** Zbiera dane o silniku. Dodatkowe zapytania wykonuje tylko dla WordPressa. */
export async function zbierzCms(k: Kontekst, $: CheerioAPI | null): Promise<DaneCms | undefined> {
  if (!k.strona) return undefined;
  const html = k.strona.cialo;
  const h = k.strona.naglowki;
  const gen = ($?.('meta[name="generator" i]').map((_, e) => $(e).attr('content') ?? '').get() ?? []).join(' | ');
  const dane: DaneCms = { platformy: SYGNATURY.filter(([, f]) => f(html, h, gen)).map(([n]) => n) };

  // PHP: tylko z nagłówka X-Powered-By (bez wersji nic nie oceniamy).
  const php = (h['x-powered-by'] ?? '').match(/PHP\/(\d+\.\d+)(\.\d+)?/i);
  if (php) {
    if (!dane.platformy.includes('PHP')) dane.platformy.push('PHP');
    const cykl = php[1];
    const c = (await cykle('php'))?.find((x) => x.cycle === cykl);
    const dzis = new Date().toISOString().slice(0, 10);
    dane.php = { wersja: php[1] + (php[2] ?? ''), cykl };
    if (c && typeof c.eol === 'string') {
      dane.php.koniecWsparcia = c.eol;
      dane.php.poKoncu = c.eol < dzis;
      dane.php.tylkoBezpieczenstwo = typeof c.support === 'string' && c.support < dzis && !dane.php.poKoncu;
    }
  }

  if (!dane.platformy.includes('WordPress') || k.strona.status >= 400) return dane;

  const baza = new URL(k.strona.url).origin;
  const wp: NonNullable<DaneCms['wordpress']> = { dodatki: [] };
  dane.wordpress = wp;

  // Wersja: meta generator, potem ?ver= plików rdzenia, potem kanał RSS.
  const zGen = gen.match(/WordPress\s+(\d+\.\d+(\.\d+)?)/i);
  if (zGen) { wp.wersja = zGen[1]; wp.zrodloWersji = 'meta generator'; }
  else {
    // Tylko pliki rdzenia z wersją WordPressa w ?ver= (biblioteki jak jQuery mają własne numery).
    const zVer = html.match(/(?:wp-emoji-release\.min\.js|block-library\\?\/style(?:\.min)?\.css|dashicons(?:\.min)?\.css)\?ver=(\d+\.\d+(?:\.\d+)?)/i);
    if (zVer) { wp.wersja = zVer[1]; wp.zrodloWersji = 'parametr ?ver= plików WordPressa'; }
    else {
      const feed = await pobierz(`${baza}/feed/`, { maxBajtow: 100_000, timeoutMs: 8000 }).catch(() => undefined);
      const m = feed?.cialo.match(/<generator>https?:\/\/wordpress\.org\/\?v=(\d+\.\d+(?:\.\d+)?)<\/generator>/i);
      if (m) { wp.wersja = m[1]; wp.zrodloWersji = 'kanał RSS'; }
    }
  }

  // Wtyczki i motyw z adresów plików w HTML.
  const slugi = (re: RegExp) => [...new Set([...html.matchAll(re)].map((m) => m[1].toLowerCase()))];
  for (const s of slugi(/\/wp-content\/plugins\/([a-z0-9_-]+)\//gi).slice(0, 20)) wp.dodatki.push({ slug: s, rodzaj: 'wtyczka' });
  for (const s of slugi(/\/wp-content\/themes\/([a-z0-9_-]+)\//gi).slice(0, 2)) wp.dodatki.push({ slug: s, rodzaj: 'motyw' });

  const [cykleWp, users, xmlrpc, uploads] = await Promise.all([
    cykle('wordpress'),
    pobierz(`${baza}/wp-json/wp/v2/users?per_page=100`, { maxBajtow: 300_000, timeoutMs: 8000, maxPrzekierowan: 1 }).catch(() => undefined),
    pobierz(`${baza}/xmlrpc.php`, { maxBajtow: 5_000, timeoutMs: 8000, maxPrzekierowan: 1 }).catch(() => undefined),
    pobierz(`${baza}/wp-content/uploads/`, { maxBajtow: 20_000, timeoutMs: 8000, maxPrzekierowan: 1 }).catch(() => undefined),
    zLimitem(wp.dodatki, 4, (d) => wersjaDodatku(baza, d)),
  ]);

  if (cykleWp?.length) {
    wp.najnowsza = cykleWp[0].latest;
    if (wp.wersja) wp.najnowszaWGalezi = cykleWp.find((c) => wp.wersja!.startsWith(c.cycle + '.') || wp.wersja === c.cycle)?.latest;
  }
  if (users?.status === 200) {
    try {
      const lista = JSON.parse(users.cialo) as { slug?: string }[];
      if (Array.isArray(lista) && lista.some((u) => u.slug)) {
        wp.uzytkownicy = lista.length;
        if (lista.length >= 100) wp.uzytkownicyWiecej = true;
        const s = lista.find((u) => u.slug)!.slug!;
        wp.przykladLoginu = s[0] + '•'.repeat(Math.min(6, Math.max(2, s.length - 1)));
      }
    } catch { /* nie JSON: API zablokowane albo przekierowane */ }
  }
  // Znane podatności (tylko gdy znamy wersję i mamy bazę).
  if (wp.wersja) wp.podatnosciRdzenia = await znajdzPodatnosci('core', 'wordpress', wp.wersja);
  for (const d of wp.dodatki) if (d.wersja) d.podatnosci = await znajdzPodatnosci(d.rodzaj === 'wtyczka' ? 'plugin' : 'theme', d.slug, d.wersja);
  wp.bazaPodatnosci = wp.podatnosciRdzenia !== undefined || wp.dodatki.some((d) => d.podatnosci !== undefined);
  if (wp.bazaPodatnosci) {
    // Jedna (najnowsza) nota na właściciela praw, np. „Copyright 2012-2026 Defiant Inc.”
    const prawa = await prawaPodatnosci();
    wp.prawaPodatnosci = ['Defiant', 'MITRE'].map((w) => prawa.filter((p) => p.includes(w)).sort().at(-1)).filter((x): x is string => !!x);
  }
  wp.xmlrpc = !!xmlrpc && (xmlrpc.status === 405 || /XML-RPC server accepts POST requests only/i.test(xmlrpc.cialo));
  wp.listingUploads = !!uploads && uploads.status === 200 && /<title>\s*Index of/i.test(uploads.cialo);
  return dane;
}
