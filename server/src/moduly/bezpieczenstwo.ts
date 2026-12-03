import type { Modul } from '../core/typy.ts';
import { tworca, skroc } from './_pomoc.ts';

const s = tworca('bezpieczenstwo');

export const bezpieczenstwo: Modul = (k, $) => {
  const w = [];
  const h = k.strona?.naglowki ?? {};

  // HTTPS i certyfikat
  if (k.httpPrzekierowujeNaHttps !== undefined) {
    w.push(s('https', 'Wymuszone HTTPS', k.httpPrzekierowujeNaHttps ? 'ok' : 'blad', 3,
      k.httpPrzekierowujeNaHttps ? 'http:// przekierowuje na https://' : 'Wersja http:// nie przekierowuje na https://',
      'Ustaw na serwerze stałe przekierowanie (301) z http:// na https://.'));
  }
  const c = k.certyfikat;
  if (c) {
    const stan = !c.wazny ? 'blad' : (c.dniDoKonca ?? 99) < 14 ? 'uwaga' : 'ok';
    w.push(s('certyfikat', 'Certyfikat SSL', stan, 3,
      c.wazny ? `Ważny${c.wystawca ? `, wystawca: ${c.wystawca}` : ''}, wygasa za ${c.dniDoKonca} dni` : `Nieważny: ${c.blad}`,
      c.wazny ? 'Certyfikat wkrótce wygaśnie: sprawdź automatyczne odnawianie.' : 'Zainstaluj ważny certyfikat (np. darmowy Let’s Encrypt) z pełnym łańcuchem.'));
  }
  if (k.strona) {
    const hsts = h['strict-transport-security'];
    const maxAge = Number(hsts?.match(/max-age=(\d+)/i)?.[1] ?? 0);
    w.push(s('hsts', 'Nagłówek HSTS', hsts && maxAge >= 15_552_000 ? 'ok' : 'uwaga', 1,
      hsts ? `Strict-Transport-Security: ${skroc(hsts)}` : 'Brak nagłówka Strict-Transport-Security',
      'Dodaj nagłówek Strict-Transport-Security z max-age co najmniej 6 miesięcy (15552000).'));

    const csp = h['content-security-policy'] ?? '';
    const ramki = !!h['x-frame-options'] || /frame-ancestors/i.test(csp);
    w.push(s('ramki', 'Ochrona przed osadzaniem w ramce (clickjacking)', ramki ? 'ok' : 'uwaga', 1,
      ramki ? 'Jest X-Frame-Options albo CSP frame-ancestors' : 'Brak X-Frame-Options i CSP frame-ancestors',
      'Dodaj nagłówek X-Frame-Options: SAMEORIGIN albo CSP frame-ancestors.'));
    const nosniff = /nosniff/i.test(h['x-content-type-options'] ?? '');
    w.push(s('nosniff', 'X-Content-Type-Options', nosniff ? 'ok' : 'uwaga', 1,
      nosniff ? 'nosniff' : 'Brak nagłówka', 'Dodaj nagłówek X-Content-Type-Options: nosniff.'));
    w.push(s('referrer', 'Referrer-Policy', h['referrer-policy'] ? 'ok' : 'uwaga', 0.5,
      h['referrer-policy'] ?? 'Brak nagłówka', 'Dodaj Referrer-Policy: strict-origin-when-cross-origin.'));
    w.push(s('csp', 'Content-Security-Policy', csp ? 'ok' : 'uwaga', 1,
      csp ? skroc(csp) : 'Brak nagłówka', 'Wprowadź politykę CSP, zaczynając od trybu Report-Only.'));

    // Ujawnione wersje oprogramowania (tylko informacje jawne)
    const wersje: string[] = [];
    for (const n of ['server', 'x-powered-by', 'x-aspnet-version', 'x-generator']) if (h[n] && /\d/.test(h[n])) wersje.push(`${n}: ${h[n]}`);
    const gen = $?.('meta[name="generator" i]').attr('content');
    if (gen && /\d/.test(gen)) wersje.push(`meta generator: ${gen}`);
    w.push(s('wersje', 'Ujawnione wersje oprogramowania', wersje.length ? 'uwaga' : 'ok', 1,
      wersje.length ? skroc(wersje.join('; '), 200) : 'Strona nie ujawnia numerów wersji',
      'Ukryj numery wersji w nagłówkach serwera i w meta generator. Ułatwiają dobranie ataku na znane luki.'));
  }

  // Poczta
  const maPoczte = k.dns.mx.length > 0;
  const spf = k.dns.txt.find((t) => /^v=spf1\b/i.test(t));
  if (!spf) {
    w.push(s('spf', 'SPF (kto może wysyłać pocztę z domeny)', maPoczte ? 'blad' : 'uwaga', 2, 'Brak rekordu SPF',
      maPoczte ? 'Dodaj rekord TXT v=spf1 z serwerami, które wysyłają Twoją pocztę, zakończony -all lub ~all.' : 'Domena nie odbiera poczty: dodaj v=spf1 -all, żeby nikt nie wysyłał maili w jej imieniu.'));
  } else {
    const koniec = spf.match(/([+~?-])all\b/i)?.[1];
    const stan = koniec === '-' || koniec === '~' ? 'ok' : 'blad';
    w.push(s('spf', 'SPF (kto może wysyłać pocztę z domeny)', stan, 2, skroc(spf),
      'Zakończ rekord SPF na -all (lub ~all). +all albo ?all pozwala podszywać się pod domenę.'));
  }
  const dmarc = k.dns.dmarc.find((t) => /^v=DMARC1/i.test(t));
  if (!dmarc) {
    w.push(s('dmarc', 'DMARC (ochrona przed podszywaniem się)', maPoczte ? 'blad' : 'uwaga', 2, 'Brak rekordu _dmarc',
      'Dodaj rekord TXT _dmarc z polityką, zaczynając od p=none z raportami, docelowo p=quarantine lub p=reject.'));
  } else {
    const p = dmarc.match(/;\s*p=(\w+)/i)?.[1]?.toLowerCase();
    w.push(s('dmarc', 'DMARC (ochrona przed podszywaniem się)', p === 'quarantine' || p === 'reject' ? 'ok' : 'uwaga', 2, skroc(dmarc),
      'Polityka p=none tylko obserwuje. Po sprawdzeniu raportów zmień na p=quarantine lub p=reject.'));
  }
  w.push(s('caa', 'Rekord CAA (kto może wystawić certyfikat)', k.dns.caa.length ? 'ok' : 'uwaga', 0.5,
    k.dns.caa.length ? skroc(k.dns.caa.join('; ')) : 'Brak rekordów CAA',
    'Dodaj rekord CAA wskazujący urząd certyfikacji, z którego korzystasz (np. letsencrypt.org).'));
  return w;
};
