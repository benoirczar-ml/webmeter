import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca, skroc } from './_pomoc.ts';
import { parsujRobots, blokujeCalosc } from '../core/robots.ts';

const s = tworca('ai');

// Roboty, które pobierają strony do odpowiedzi wyszukiwarek AI (cytowanie w wynikach).
const WYSZUKIWARKI_AI = ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot', 'Claude-User'];
// Roboty zbierające dane do trenowania modeli. Blokada to świadomy wybór właściciela, nie błąd.
const TRENOWANIE = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot'];

/** Wyciąga typy (@type) z obiektu JSON-LD, także z @graph i zagnieżdżeń. */
function typy(o: unknown, acc: Set<string>): void {
  if (Array.isArray(o)) { o.forEach((x) => typy(x, acc)); return; }
  if (o && typeof o === 'object') {
    const t = (o as Record<string, unknown>)['@type'];
    if (typeof t === 'string') acc.add(t); else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && acc.add(x));
    Object.values(o).forEach((v) => typy(v, acc));
  }
}

export function jsonLd($: import('cheerio').CheerioAPI): { dane: unknown[]; bledy: number } {
  const dane: unknown[] = []; let bledy = 0;
  $('script[type="application/ld+json"]').each((_, e) => { try { dane.push(JSON.parse($(e).text())); } catch { bledy++; } });
  return { dane, bledy };
}

export const ai: Modul = (k, $) => {
  const w: Sprawdzenie[] = [];
  const grupy = k.robots ? parsujRobots(k.robots.cialo) : [];
  const zablokowaneWyszukiwarki = WYSZUKIWARKI_AI.filter((b) => blokujeCalosc(grupy, b));
  w.push(s('boty_wyszukiwarek', 'Dostęp wyszukiwarek AI (ChatGPT, Perplexity, Claude)', zablokowaneWyszukiwarki.length ? 'blad' : 'ok', 3,
    zablokowaneWyszukiwarki.length ? `robots.txt blokuje: ${zablokowaneWyszukiwarki.join(', ')}` : 'robots.txt nie blokuje robotów wyszukiwarek AI',
    'Odblokuj w robots.txt roboty wyszukiwarek AI, jeśli strona ma być cytowana w odpowiedziach czatów.'));
  const zablokowaneTrening = TRENOWANIE.filter((b) => blokujeCalosc(grupy, b));
  w.push(s('boty_trening', 'Roboty trenujące modele AI', 'ok', 0.5,
    zablokowaneTrening.length ? `Zablokowane (Twój wybór): ${zablokowaneTrening.join(', ')}` : 'Nie blokujesz robotów trenujących modele'));

  if (!$) return w;
  const { dane, bledy } = jsonLd($);
  const znalezione = new Set<string>(); typy(dane, znalezione);
  w.push(s('jsonld', 'Dane strukturalne JSON-LD', bledy ? 'blad' : dane.length ? 'ok' : 'uwaga', 2,
    bledy ? `Bloki z błędem składni: ${bledy}` : dane.length ? `Typy: ${skroc([...znalezione].join(', ') || 'brak @type', 150)}` : 'Brak danych JSON-LD',
    bledy ? 'Popraw składnię JSON-LD (sprawdź w Rich Results Test Google).' : 'Dodaj JSON-LD z typem Organization lub LocalBusiness: nazwa, adres, telefon, godziny, logo.'));
  const kluczowe = ['Organization', 'LocalBusiness', 'Corporation', 'OnlineStore', 'Store', 'WebSite', 'Person', 'ProfessionalService'];
  const maKluczowy = [...znalezione].some((t) => kluczowe.includes(t) || /Business|Store|Service|Organization/.test(t));
  w.push(s('fakty', 'Fakty o firmie w danych strukturalnych', maKluczowy ? 'ok' : 'uwaga', 1,
    maKluczowy ? 'Jest opis firmy lub serwisu' : 'Brak typu Organization / LocalBusiness / WebSite',
    'AI bierze nazwę, adres, kontakt i ofertę z danych strukturalnych. Dodaj typ Organization lub LocalBusiness.'));

  // Pytania w nagłówkach z krótką odpowiedzią pod spodem
  let pary = 0;
  $('h2, h3').each((_, e) => {
    const t = $(e).text().trim();
    if (!t.endsWith('?')) return;
    const nast = $(e).nextAll('p').first().text().trim();
    const slowa = nast.split(/\s+/).filter(Boolean).length;
    if (slowa >= 8 && slowa <= 80) pary++;
  });
  const faq = znalezione.has('FAQPage');
  w.push(s('pytania', 'Pytania z krótkimi odpowiedziami', pary >= 2 || faq ? 'ok' : 'uwaga', 1,
    `Pytań w nagłówkach z odpowiedzią: ${pary}${faq ? ', jest FAQPage' : ''}`,
    'Dodaj sekcję pytań w nagłówkach H2/H3 z konkretną odpowiedzią w 1–3 zdaniach. Taki format AI cytuje najchętniej.'));

  const l = k.llms;
  const llmsOk = !!l && l.status === 200 && /^\s*#\s+\S/.test(l.cialo) && !/<html/i.test(l.cialo);
  w.push(s('llms', 'Plik llms.txt', llmsOk ? 'ok' : 'uwaga', 0.5,
    llmsOk ? 'Jest, w formacie Markdown' : 'Brak pliku /llms.txt (lub nie jest Markdownem)',
    'Opcjonalnie: dodaj /llms.txt z opisem oferty. To propozycja standardu i nie ma potwierdzenia, że główne modele go czytają.'));
  return w;
};
