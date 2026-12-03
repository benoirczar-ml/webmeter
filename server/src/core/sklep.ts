// Dane do kategorii „Sklep internetowy”. Tylko to, co widzi każdy kupujący: strona główna, podstrony
// z dokumentami (regulamin, kontakt, zwroty) i kilka stron produktów. Bez koszyka, bez formularzy.
// Numerów NIP ani adresów nie zapisujemy w raporcie (polityka prywatności): tylko „jest / brak / poprawny”.
import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import { pobierz } from './siec.ts';
import type { Kontekst } from './typy.ts';

export interface DaneSklepu {
  jestSklepem: boolean;
  powod?: string;
  dokumenty: { regulamin?: string; kontakt?: string; zwroty?: string; dostawa?: string; prywatnosc?: string };
  pobraneDokumenty: number;
  nip: 'poprawny' | 'bledny' | 'brak';
  /** Tylko w pamięci (narzędzie sprawdza go w wykazie VAT); nie trafia do raportu. */
  nipWartosc?: string;
  /** Tekst strony głównej i dokumentów, tylko w pamięci (porównanie nazwy firmy). */
  tekst?: string;
  kontaktKlikalny: boolean;
  adresFirmy: boolean;
  nazwaFirmy: boolean;
  odstapienie: boolean;
  odstapienie14: boolean;
  reklamacje: boolean;
  produkty: { sprawdzone: number; promocje: number; promocjeBezOmnibus: number; zSchema: number };
  promocjaNaGlownej: { jest: boolean; omnibus: boolean };
}

const PLATFORMY_SKLEPOWE = ['WooCommerce', 'PrestaShop', 'Shopify', 'Shoper', 'IdoSell', 'Magento'];

/** Suma kontrolna NIP (wagi 6,5,7,2,3,4,5,6,7). */
export function nipPoprawny(nip: string): boolean {
  const c = nip.replace(/\D/g, '');
  if (c.length !== 10 || /^(\d)\1{9}$/.test(c)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const s = w.reduce((a, x, i) => a + x * Number(c[i]), 0) % 11;
  return s !== 10 && s === Number(c[9]);
}

const NIP = /\bNIP\b[\s:.\-–]*(?:PL\s?)?((?:\d[\s-]?){9}\d)\b/gi;
const tekstStrony = ($: CheerioAPI) => { $('script,style,noscript,svg').remove(); return $('body').text().replace(/\s+/g, ' '); };

// Promocje: przekreślona cena w popularnych platformach (WooCommerce, Shopify, PrestaShop, Shoper, IdoSell) i ogólnie <del>/<s> z kwotą.
const PROMOCJA_OGOLNA = /<(del|s)\b[^>]*>[^<]{0,40}(?:<[^>]+>[^<]{0,40}){0,6}\d[\d\s.,]*\s?(zł|pln)|class="[^"]*(regular-price|old-price|price--old|price__old|price-old|was-price|maxprice|price_old)[^"]*"/i;
// Motywy Shopify (np. Dawn) mają ukrytą przekreśloną cenę także bez promocji: liczy się tylko klasa price--on-sale.
const PROMOCJA_SHOPIFY = /class="[^"]*\bprice--on-sale\b/i;
const OMNIBUS = /najni(?:ż|z)sz\w*\s+(?:cen\w*|kwot\w*)|cena\s+sprzed\s+obni|30\s+dni\s+przed/i;

interface Link { href: string; sciezka: string; tekst: string; stopka: boolean }

function linkiTegoSamegoHosta($: CheerioAPI, baza: URL): Link[] {
  const out: Link[] = [];
  $('a[href]').each((_, a) => {
    try {
      const u = new URL($(a).attr('href')!, baza);
      if (u.hostname.replace(/^www\./, '') !== baza.hostname.replace(/^www\./, '') || !/^https?:$/.test(u.protocol)) return;
      if (/\/cdn-cgi\//.test(u.pathname)) return;
      u.hash = '';
      out.push({
        href: u.toString(),
        sciezka: decodeURIComponent(u.pathname).toLowerCase(),
        tekst: $(a).text().replace(/\s+/g, ' ').trim().toLowerCase(),
        stopka: $(a).closest('footer, [class*="footer" i], [id*="footer" i]').length > 0,
      });
    } catch { /* zły adres */ }
  });
  // Linki ze stopki najpierw: tam są dokumenty sklepu, a w treści bywają produkty o podobnych nazwach.
  return out.sort((a, b) => Number(b.stopka) - Number(a.stopka));
}

const L = '(?:^|[^a-ząćęłńóśźż])'; // początek słowa także dla polskich liter
const PRODUKT = /\/(produkt|product|products|p)\//;

/** Dokument: dopasowanie w ścieżce albo w krótkim tekście linku; bez stron produktów i wykluczeń. */
function znajdz(linki: Link[], wzor: string, wyklucz?: RegExp): string | undefined {
  const re = new RegExp(L + '(?:' + wzor + ')', 'i');
  return linki.find((l) => !PRODUKT.test(l.sciezka) && !(wyklucz && (wyklucz.test(l.sciezka) || wyklucz.test(l.tekst)))
    && (re.test(l.sciezka) || (l.tekst.length <= 50 && re.test(l.tekst))))?.href;
}

async function strona(url: string): Promise<CheerioAPI | undefined> {
  const r = await pobierz(url, { maxBajtow: 600_000, timeoutMs: 10_000, maxPrzekierowan: 3 }).catch(() => undefined);
  if (!r || r.status >= 400 || !/html/i.test(r.naglowki['content-type'] ?? 'text/html')) return undefined;
  return cheerio.load(r.cialo);
}

function maSchemaProduct($: CheerioAPI): boolean {
  let jest = false;
  $('script[type="application/ld+json"]').each((_, e) => { if (/"@type"\s*:\s*"Product"/i.test($(e).text())) jest = true; });
  return jest || $('[itemtype*="schema.org/Product" i]').length > 0;
}

export async function zbierzSklep(k: Kontekst, $: CheerioAPI | null): Promise<DaneSklepu | undefined> {
  if (!k.strona || !$ || k.strona.status >= 400) return undefined;
  const html = k.strona.cialo;
  const baza = new URL(k.strona.url);
  const platforma = k.cms?.platformy.find((p) => PLATFORMY_SKLEPOWE.includes(p));
  const linki = linkiTegoSamegoHosta($, baza);
  const PROMOCJA = platforma === 'Shopify' ? PROMOCJA_SHOPIFY : PROMOCJA_OGOLNA;
  const koszyk = linki.some((l) => /\/(koszyk|cart|basket|checkout|zamowienie)\b/i.test(l.sciezka));
  const schemaProd = maSchemaProduct($) || /"@type"\s*:\s*"(Offer|AggregateOffer)"/i.test(html);
  const jestSklepem = !!platforma || (koszyk && schemaProd) || (koszyk && PROMOCJA.test(html));
  const d: DaneSklepu = {
    jestSklepem, powod: platforma ? `platforma ${platforma}` : koszyk ? 'koszyk i oferta produktów' : undefined,
    dokumenty: {}, pobraneDokumenty: 0, nip: 'brak', kontaktKlikalny: false, adresFirmy: false, nazwaFirmy: false, odstapienie: false, odstapienie14: false, reklamacje: false,
    produkty: { sprawdzone: 0, promocje: 0, promocjeBezOmnibus: 0, zSchema: 0 }, promocjaNaGlownej: { jest: false, omnibus: false },
  };
  if (!jestSklepem) return d;

  const nieSklep = /konkurs|promocj|program|lojaln|newsletter|rekrutac|partner|affiliat|blog/i;
  d.dokumenty = {
    regulamin: znajdz(linki, 'policies/terms-of-service|regulamin|warunki sprzeda|terms', nieSklep),
    kontakt: znajdz(linki, 'kontakt|contact', nieSklep),
    zwroty: znajdz(linki, 'policies/refund-policy|zwrot|odstąpi|odstapi|reklamac|returns|refund', nieSklep),
    dostawa: znajdz(linki, 'policies/shipping-policy|dostaw|wysyłk|wysylk|płatnoś|platnos|shipping|delivery', nieSklep),
    prywatnosc: znajdz(linki, 'policies/privacy-policy|polityk\\w* prywatno|prywatnoś|prywatnos|privacy|rodo(?![a-ząćęłńóśźż])', nieSklep),
  };

  // Produkty: typowe ścieżki i klasy kart produktów; preferujemy te z oznaczeniem promocji.
  const kartyPromo = new Set<string>();
  const KARTA = 'li, article, .product, .product-miniature, .card, .card-wrapper, .grid__item, .product-item, .product-tile';
  $('.onsale, .price--on-sale, .product-flag.discount, .product-flag.on-sale, .badge--sale, del, s.price-item').each((_, e) => {
    const a = $(e).closest(KARTA).find('a[href]').first().attr('href');
    if (a) try { kartyPromo.add(new URL(a, baza).toString().replace(/#.*$/, '')); } catch { /* */ }
  });
  const produkty = [...new Set(linki.filter((l) => /\/(produkt|product|products|p)\/[^/?#]+/i.test(l.sciezka) || /-\d+\.html$/i.test(l.sciezka)).map((l) => l.href))];
  const doSprawdzenia = [...[...kartyPromo].filter((h) => produkty.includes(h)).slice(0, 3), ...produkty].filter((h, i, a) => a.indexOf(h) === i).slice(0, 4);

  const tekstGlownej = tekstStrony(cheerio.load(html));
  d.promocjaNaGlownej = { jest: PROMOCJA.test(html), omnibus: OMNIBUS.test(tekstGlownej) };

  const dokumenty = [...new Set([d.dokumenty.regulamin, d.dokumenty.kontakt, d.dokumenty.zwroty].filter((x): x is string => !!x))];
  const [stronyDok, stronyProd] = await Promise.all([
    Promise.all(dokumenty.map(strona)),
    Promise.all(doSprawdzenia.map(async (u) => {
      const r = await pobierz(u, { maxBajtow: 1_500_000, timeoutMs: 10_000, maxPrzekierowan: 3 }).catch(() => undefined);
      return r && r.status < 400 ? r.cialo : undefined;
    })),
  ]);

  // Dane sprzedawcy: szukamy na głównej i w dokumentach. Numeru nie zapisujemy.
  const teksty = [tekstGlownej, ...stronyDok.filter((x): x is CheerioAPI => !!x).map(tekstStrony)];
  d.pobraneDokumenty = stronyDok.filter(Boolean).length;
  const wszystko = teksty.join(' \n ');
  const nipy = [...wszystko.matchAll(NIP)].map((m) => m[1]);
  d.nip = nipy.some(nipPoprawny) ? 'poprawny' : nipy.length ? 'bledny' : 'brak';
  d.nipWartosc = nipy.find(nipPoprawny)?.replace(/\D/g, '');
  d.tekst = wszystko.slice(0, 300_000);
  d.kontaktKlikalny = $('a[href^="tel:" i], a[href^="mailto:" i]').length > 0 || !!d.dokumenty.kontakt;
  d.adresFirmy = /\b\d{2}-\d{3}\s+[A-ZŁŚŻŹĆĄĘÓŃ][a-ząćęłńóśźż]+/.test(wszystko);
  d.nazwaFirmy = /\b(sp\.?\s?z\s?o\.?\s?o\.?|spółka|s\.?\s?a\.|sp\.?\s?j\.|sp\.?\s?k\.|p\.?\s?h\.?\s?u|f\.?\s?h\.?\s?u|firma\s|przedsiębiorstwo|s\.c\.)/i.test(wszystko);
  d.odstapienie = /odstąpi|odstapi|zwrot\w* towar/i.test(wszystko);
  d.odstapienie14 = d.odstapienie && /14\s*(\([^)]{0,20}\)\s*)?(dni|dniach)|czternast/i.test(wszystko);
  d.reklamacje = /reklamac|rękojm|rekojm/i.test(wszystko);

  for (const p of stronyProd) {
    if (!p) continue;
    d.produkty.sprawdzone++;
    const $p = cheerio.load(p);
    if (maSchemaProduct($p)) d.produkty.zSchema++;
    if (PROMOCJA.test(p)) {
      d.produkty.promocje++;
      if (!OMNIBUS.test(tekstStrony($p))) d.produkty.promocjeBezOmnibus++;
    }
  }
  return d;
}
