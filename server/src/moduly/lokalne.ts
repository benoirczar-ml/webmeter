import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca, bezOgonkow } from './_pomoc.ts';
import { jsonLd } from './ai.ts';

const s = tworca('lokalne');

function znajdzAdres(o: unknown): Record<string, string> | null {
  if (Array.isArray(o)) { for (const x of o) { const r = znajdzAdres(x); if (r) return r; } return null; }
  if (o && typeof o === 'object') {
    const r = o as Record<string, unknown>;
    if (r['@type'] === 'PostalAddress' || (r.postalCode && r.addressLocality)) return r as Record<string, string>;
    for (const v of Object.values(r)) { const x = znajdzAdres(v); if (x) return x; }
  }
  return null;
}
function znajdzTelefon(o: unknown): string | null {
  if (Array.isArray(o)) { for (const x of o) { const r = znajdzTelefon(x); if (r) return r; } return null; }
  if (o && typeof o === 'object') {
    const r = o as Record<string, unknown>;
    if (typeof r.telephone === 'string') return r.telephone;
    for (const v of Object.values(r)) { const x = znajdzTelefon(v); if (x) return x; }
  }
  return null;
}
const cyfry = (t: string) => t.replace(/\D/g, '').slice(-9);

export const lokalne: Modul = (k, $) => {
  if (!$ || !k.strona) return [];
  const { dane } = jsonLd($);
  const adresSchema = znajdzAdres(dane);
  const telSchema = znajdzTelefon(dane);
  const tekst = $('body').text().replace(/\s+/g, ' ');
  const kodPocztowy = tekst.match(/\b(\d{2}-\d{3})\s+([A-ZĄĆĘŁŃÓŚŹŻ][\p{L}-]+(?:\s[A-ZĄĆĘŁŃÓŚŹŻ][\p{L}-]+)?)/u);
  const telLinki = $('a[href^="tel:" i]').toArray().map((e) => $(e).attr('href')!.slice(4));
  const lokalna = !!adresSchema || !!kodPocztowy;

  const nd = (id: string, tytul: string): Sprawdzenie => s(id, tytul, 'nd', 1, 'Strona nie wygląda na firmę z lokalem (brak adresu)');
  if (!lokalna) return [nd('nap', 'Spójność nazwy, adresu i telefonu'), nd('tel', 'Klikalny telefon'), nd('mapa', 'Mapa lub link do wizytówki Google'), nd('miasto', 'Miasto w tytule i nagłówku')];

  const w: Sprawdzenie[] = [];
  // NAP: adres i telefon na stronie zgodne z danymi strukturalnymi
  const problemy: string[] = [];
  if (!adresSchema) problemy.push('brak adresu w danych strukturalnych');
  else if (adresSchema.postalCode && !tekst.includes(String(adresSchema.postalCode))) problemy.push(`kod ${adresSchema.postalCode} z danych strukturalnych nie występuje w treści`);
  const telTekst = telLinki[0] ?? tekst.match(/(?:\+48[\s-]?)?\d{3}[\s-]?\d{3}[\s-]?\d{3}/)?.[0];
  if (telSchema && telTekst && cyfry(telSchema) !== cyfry(telTekst)) problemy.push('telefon w danych strukturalnych różni się od telefonu na stronie');
  if (!telSchema) problemy.push('brak telefonu w danych strukturalnych');
  w.push(s('nap', 'Spójność nazwy, adresu i telefonu', problemy.length ? 'uwaga' : 'ok', 2,
    problemy.length ? problemy.join('; ') : 'Adres i telefon w treści zgadzają się z danymi strukturalnymi',
    'Podaj ten sam adres i telefon w treści, w danych strukturalnych (LocalBusiness) i w wizytówce Google.'));

  w.push(s('tel', 'Klikalny telefon', telLinki.length ? 'ok' : 'uwaga', 1,
    telLinki.length ? `Linki tel: ${telLinki.length}` : 'Brak linku tel:', 'Zamień numer telefonu w link <a href="tel:+48…">, żeby dało się zadzwonić jednym dotknięciem.'));
  const mailto = $('a[href^="mailto:" i]').length;
  w.push(s('mail', 'Klikalny e-mail', mailto ? 'ok' : 'uwaga', 0.5, mailto ? `Linki mailto: ${mailto}` : 'Brak linku mailto:', 'Dodaj klikalny adres e-mail lub formularz kontaktowy.'));

  const mapy = $('iframe[src*="google.com/maps" i], a[href*="google.com/maps" i], a[href*="maps.google" i], a[href*="maps.app.goo.gl" i], a[href*="goo.gl/maps" i], a[href*="g.page" i], a[href*="business.google" i]').length;
  w.push(s('mapa', 'Mapa lub link do wizytówki Google', mapy ? 'ok' : 'uwaga', 1,
    mapy ? 'Jest mapa lub link do Map Google' : 'Brak mapy i linku do wizytówki', 'Dodaj link do Profilu Firmy w Google (albo osadzoną mapę) przy danych kontaktowych.'));

  const miasto = (adresSchema?.addressLocality as string | undefined) ?? kodPocztowy?.[2];
  if (!miasto) w.push(s('miasto', 'Miasto w tytule i nagłówku', 'nd', 1, 'Nie ustaliliśmy miasta'));
  else {
    const m = bezOgonkow(miasto);
    const wTytule = bezOgonkow($('head > title').text()).includes(m);
    const wH1 = bezOgonkow($('h1').first().text()).includes(m);
    w.push(s('miasto', 'Miasto w tytule i nagłówku', wTytule && wH1 ? 'ok' : wTytule || wH1 ? 'uwaga' : 'blad', 1,
      `${miasto}: w tytule ${wTytule ? 'tak' : 'nie'}, w H1 ${wH1 ? 'tak' : 'nie'}`,
      `Dodaj nazwę miejscowości („${miasto}”) do tytułu strony i głównego nagłówka.`));
  }
  return w;
};
