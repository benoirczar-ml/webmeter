// Szybkie narzędzia (strony docelowe SEO): natychmiastowy wynik, bez maila i bez zapisu w bazie.
import * as cheerio from 'cheerio';
import { zbierzKontekst } from './core/kontekst.ts';
import { pobierzPsi } from './core/psi.ts';
import type { Sprawdzenie } from './core/typy.ts';
import { bezpieczenstwo } from './moduly/bezpieczenstwo.ts';
import { seo } from './moduly/seo.ts';
import { wydajnosc } from './moduly/wydajnosc.ts';
import { ai } from './moduly/ai.ts';
import { parsujRobots, blokujeCalosc } from './core/robots.ts';
import { pobierz, BladSieci } from './core/siec.ts';
import { zbierzCms } from './core/cms.ts';
import { zbierzSklep } from './core/sklep.ts';
import { bezOgonkow } from './moduly/_pomoc.ts';
import { technologia } from './moduly/technologia.ts';
import type { Kontekst } from './core/typy.ts';

export interface WynikNarzedzia { domena: string; podsumowanie: string; stan: 'ok' | 'uwaga' | 'blad'; sprawdzenia: Sprawdzenie[]; szczegoly?: Record<string, string>; tekst?: { tytul: string; zawartosc: string; plik: string } }

const zbiorczy = (l: Sprawdzenie[]): 'ok' | 'uwaga' | 'blad' => (l.some((s) => s.stan === 'blad') ? 'blad' : l.some((s) => s.stan === 'uwaga') ? 'uwaga' : 'ok');
const wybierz = (l: Sprawdzenie[], ids: string[]) => ids.map((id) => l.find((s) => s.id.endsWith(`.${id}`))).filter((x): x is Sprawdzenie => !!x);

// --- Lista ostrzeżeń CERT Polska (domeny wyłudzające dane), odświeżana co 6 h.
let listaCert = new Set<string>(); let listaCertCzas = 0;
async function odswiezListeCert(): Promise<void> {
  try {
    const r = await fetch('https://hole.cert.pl/domains/v2/domains.txt', { signal: AbortSignal.timeout(20_000) });
    if (r.ok) { listaCert = new Set((await r.text()).split('\n').map((x) => x.trim().toLowerCase()).filter(Boolean)); listaCertCzas = Date.now(); }
  } catch { /* zostaje poprzednia lista */ }
}
export function startListyCert(): void { odswiezListeCert(); setInterval(odswiezListeCert, 6 * 3600_000).unref(); }

// Domena rejestrowana (bez subdomen), z obsługą polskich domen regionalnych i funkcjonalnych.
const DRUGI_POZIOM = /^(com|net|org|info|biz|edu|gov|mil|waw|wroclaw|krakow|poznan|gda|gdansk|lodz|szczecin|katowice|lublin|torun|bydgoszcz|olsztyn|rzeszow|opole|bialystok|kielce|zgora|gorzow|radom|czest|sklep|shop|media|biz|mail|nom|art|pc)\.pl$/;
export function domenaRejestrowana(host: string): string {
  const cz = host.replace(/^www\./, '').split('.');
  if (cz.length >= 3 && DRUGI_POZIOM.test(cz.slice(-2).join('.'))) return cz.slice(-3).join('.');
  if (cz.length >= 3 && /^(co|com|org|net|gov|ac)$/.test(cz.at(-2)!) && cz.at(-1)!.length === 2) return cz.slice(-3).join('.');
  return cz.slice(-2).join('.');
}

async function wiekDomeny(domena: string): Promise<{ rejestracja?: string; dni?: number }> {
  try {
    const d0 = domenaRejestrowana(domena);
    // .pl bezpośrednio w NASK; reszta przez rdap.org (przekierowuje do właściwego rejestru).
    const url = d0.endsWith('.pl') ? `https://rdap.dns.pl/domain/${encodeURIComponent(d0)}` : `https://rdap.org/domain/${encodeURIComponent(d0)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(8_000), headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'WebMeterBot/1.0 (+https://webmeter.pl/bot)' } });
    if (!r.ok) return {};
    const d = await r.json() as { events?: { eventAction: string; eventDate: string }[] };
    const rej = d.events?.find((e) => e.eventAction === 'registration')?.eventDate;
    return rej ? { rejestracja: rej, dni: Math.floor((Date.now() - Date.parse(rej)) / 86_400_000) } : {};
  } catch { return {}; }
}

export async function narzedzieSsl(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  const lista = wybierz(bezpieczenstwo(k, null), ['https', 'certyfikat', 'hsts']);
  const c = k.certyfikat;
  if (c?.protokol) lista.push({ id: 'bezpieczenstwo.tls', kategoria: 'bezpieczenstwo', tytul: 'Wersja protokołu TLS', stan: /TLSv1\.[23]/.test(c.protokol) ? 'ok' : 'blad', waga: 1, dowod: c.protokol, naprawa: /TLSv1\.[23]/.test(c.protokol) ? undefined : 'Wyłącz TLS 1.0 i 1.1, zostaw TLS 1.2 i 1.3.' });
  const stan = zbiorczy(lista);
  return {
    domena, stan, sprawdzenia: lista,
    podsumowanie: !c?.wazny ? 'Certyfikat SSL jest nieważny albo go brakuje.' : stan === 'ok' ? `Certyfikat SSL jest ważny jeszcze ${c.dniDoKonca} dni i połączenie jest dobrze zabezpieczone.` : `Certyfikat jest ważny (${c.dniDoKonca} dni), ale konfiguracja ma braki.`,
    szczegoly: c?.wazny ? { 'Wystawca': c.wystawca ?? '—', 'Ważny do': c.wygasa ? new Date(c.wygasa).toLocaleDateString('pl-PL') : '—', 'Protokół': c.protokol ?? '—', 'Nazwy w certyfikacie': (c.nazwy ?? []).join(', ') || '—' } : undefined,
  };
}

export async function narzedzieSzybkosc(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  if (k.strona && k.strona.status < 400) k.psi = await pobierzPsi(k.strona.url);
  const $ = k.strona ? cheerio.load(k.strona.cialo) : null;
  const lista = [...wybierz(wydajnosc(k, $), ['lighthouse', 'cwv']), ...wybierz(seo(k, $), ['dostepna', 'ttfb', 'waga_html', 'formaty'])];
  const p = k.psi;
  return {
    domena, stan: zbiorczy(lista), sprawdzenia: lista,
    podsumowanie: p?.wydajnosc !== undefined ? `Wynik szybkości na telefonie: ${p.wydajnosc}/100, serwer odpowiada w ${k.strona?.msDoNaglowkow} ms.` : k.bladStrony ?? 'Nie udało się zmierzyć szybkości.',
  };
}

/** Wspólne sygnały zaufania: lista CERT Polska, wiek domeny, HTTPS i certyfikat (dla odwiedzających). */
function sygnalyZaufania(domena: string, k: Kontekst, wiek: { rejestracja?: string; dni?: number }): { lista: Sprawdzenie[]; naLiscie: boolean } {
  const lista: Sprawdzenie[] = [];
  const naLiscie = listaCert.has(domena) || listaCert.has(domena.replace(/^www\./, '')) || listaCert.has(domenaRejestrowana(domena));
  lista.push({ id: 'bezpieczenstwo.cert_pl', kategoria: 'bezpieczenstwo', tytul: 'Lista ostrzeżeń CERT Polska', stan: naLiscie ? 'blad' : listaCertCzas ? 'ok' : 'nd', waga: 5,
    dowod: naLiscie ? 'Domena jest na liście stron wyłudzających dane prowadzonej przez CERT Polska.' : listaCertCzas ? `Nie ma jej na liście (${listaCert.size.toLocaleString('pl-PL')} domen).` : 'Lista chwilowo niedostępna.',
    naprawa: naLiscie ? 'Nie podawaj na tej stronie żadnych danych ani haseł i niczego nie płać. Jeśli już to zrobiłeś, zadzwoń do banku i zmień hasła.' : undefined, etykieta: 'Co robić' });
  if (wiek.dni !== undefined) lista.push({ id: 'bezpieczenstwo.wiek', kategoria: 'bezpieczenstwo', tytul: 'Wiek domeny', stan: wiek.dni < 30 ? 'blad' : wiek.dni < 180 ? 'uwaga' : 'ok', waga: 2,
    dowod: `Zarejestrowana ${new Date(wiek.rejestracja!).toLocaleDateString('pl-PL')} (${wiek.dni} dni temu).`,
    naprawa: wiek.dni < 180 ? 'Bardzo młode domeny są częstym narzędziem oszustów. To nie przesądza o niczym, ale przed płatnością sprawdź opinie o sklepie w innych miejscach.' : undefined, etykieta: 'Co robić' });
  lista.push(...wybierz(bezpieczenstwo(k, null), ['https', 'certyfikat']));
  return { lista, naLiscie };
}

export async function narzedzieBezpieczna(domena: string): Promise<WynikNarzedzia> {
  const [k, wiek] = await Promise.all([zbierzKontekst(domena), wiekDomeny(domena)]);
  const { lista, naLiscie } = sygnalyZaufania(domena, k, wiek);
  const stan = zbiorczy(lista);
  return {
    domena, stan, sprawdzenia: lista,
    podsumowanie: naLiscie ? 'Uwaga: CERT Polska ostrzega przed tą stroną.' : stan === 'ok' ? 'Nie widzimy sygnałów ostrzegawczych. To nie jest gwarancja uczciwości sprzedawcy, ale podstawy są w porządku.' : 'Są sygnały, które warto wziąć pod uwagę przed podaniem danych lub zapłatą.',
  };
}

// --- Wykaz podatników VAT (biała lista MF). Limit API: 100 zapytań na dobę, więc cache 24 h i własny licznik.
interface WpisVat { nazwa: string; status: string; od?: string; usunieto?: string }
const cacheVat = new Map<string, { t: number; w: WpisVat | null }>();
let licznikVat = { dzien: '', n: 0 };
async function wykazVat(nip: string): Promise<WpisVat | null | undefined> {
  const c = cacheVat.get(nip);
  if (c && Date.now() - c.t < 24 * 3600_000) return c.w;
  const dzien = new Date().toISOString().slice(0, 10);
  if (licznikVat.dzien !== dzien) licznikVat = { dzien, n: 0 };
  if (licznikVat.n >= 90) return undefined; // zapas do limitu MF; po północy licznik się zeruje
  licznikVat.n++;
  try {
    const r = await fetch(`https://wl-api.mf.gov.pl/api/search/nip/${nip}?date=${dzien}`, { signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return undefined;
    const s = ((await r.json()) as { result?: { subject?: { name: string; statusVat: string; registrationLegalDate?: string; removalDate?: string } | null } }).result?.subject;
    const w = s ? { nazwa: s.name, status: s.statusVat, od: s.registrationLegalDate ?? undefined, usunieto: s.removalDate ?? undefined } : null;
    cacheVat.set(nip, { t: Date.now(), w });
    return w;
  } catch { return undefined; }
}

const FORMY = new Set(['spolka', 'ograniczona', 'ograniczonej', 'odpowiedzialnoscia', 'akcyjna', 'jawna', 'komandytowa', 'komandytowo', 'cywilna', 'firma', 'handlowa', 'handlowo', 'uslugowa', 'uslugowo', 'produkcyjno', 'przedsiebiorstwo', 'phu', 'fhu', 'ppuh', 'pphu', 'sp', 'zoo', 'z', 'o', 'oo', 's', 'a', 'sa', 'sc', 'sj', 'sk', 'i', 'w', 'oraz']);
/** Czy nazwa z rejestru pojawia się na stronie (większość znaczących słów nazwy). */
export function nazwaZgodna(nazwaRejestr: string, tekstStrony: string): boolean {
  const norm = (s: string) => bezOgonkow(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const slowa = norm(nazwaRejestr).split(' ').filter((x) => x.length >= 3 && !FORMY.has(x));
  if (!slowa.length) return true;
  const tekst = ' ' + norm(tekstStrony) + ' ';
  return slowa.filter((x) => tekst.includes(' ' + x + ' ')).length >= Math.ceil(slowa.length / 2);
}

export async function narzedzieSklep(domena: string): Promise<WynikNarzedzia> {
  const [k, wiek] = await Promise.all([zbierzKontekst(domena), wiekDomeny(domena)]);
  const { lista, naLiscie } = sygnalyZaufania(domena, k, wiek);
  const $ = k.strona && k.strona.status < 400 ? cheerio.load(k.strona.cialo) : null;
  k.cms = await zbierzCms(k, $).catch(() => undefined);
  const sk = await zbierzSklep(k, $).catch(() => undefined);
  const szczegoly: Record<string, string> = {};
  const S = (id: string, tytul: string, stan: Sprawdzenie['stan'], waga: number, dowod: string, naprawa?: string): Sprawdzenie =>
    ({ id: `sklep.${id}`, kategoria: 'sklep', tytul, stan, waga, dowod, naprawa: stan === 'ok' || stan === 'nd' ? undefined : naprawa, etykieta: 'Co robić' });

  if (sk?.jestSklepem) {
    const plat = k.cms?.platformy.filter((p) => p !== 'PHP' && p !== 'WordPress').join(', ');
    if (plat) szczegoly['Platforma'] = plat;
    lista.push(S('dane', 'Dane sprzedawcy na stronie', sk.nazwaFirmy && sk.adresFirmy ? 'ok' : 'uwaga', 3,
      sk.nazwaFirmy && sk.adresFirmy ? 'Sklep podaje nazwę firmy i adres.' : `${sk.nazwaFirmy ? 'Jest nazwa firmy' : 'Brak nazwy firmy'}, ${sk.adresFirmy ? 'jest adres' : 'brak adresu z kodem pocztowym'} (sprawdziliśmy stronę główną i dokumenty).`,
      'Uczciwy sklep podaje, kim jest i gdzie ma siedzibę. Bez tych danych trudno dochodzić swoich praw: zapytaj sprzedawcę albo poszukaj innego sklepu.'));
    lista.push(S('nip', 'NIP sprzedawcy', sk.nip === 'poprawny' ? 'ok' : sk.nip === 'bledny' ? 'blad' : 'uwaga', 2,
      sk.nip === 'poprawny' ? 'Na stronie jest NIP z poprawną sumą kontrolną.' : sk.nip === 'bledny' ? 'NIP podany na stronie jest niepoprawny (zła suma kontrolna).' : 'Nie znaleźliśmy numeru NIP.',
      sk.nip === 'bledny' ? 'Błędny NIP to sygnał ostrzegawczy (albo zwykła literówka). Sprawdź firmę w rejestrze, zanim zapłacisz.' : 'Polskie firmy podają NIP. Jego brak to nie dowód oszustwa, ale powód, żeby sprawdzić sklep dokładniej.'));
    if (sk.nipWartosc) {
      const w = await wykazVat(sk.nipWartosc);
      if (w === undefined) lista.push(S('vat', 'Firma w wykazie podatników VAT', 'nd', 3, 'Rejestr Ministerstwa Finansów jest chwilowo niedostępny albo wyczerpaliśmy dzisiejszy limit zapytań. Spróbuj jutro albo sprawdź NIP na podatki.gov.pl.'));
      else if (w === null) lista.push(S('vat', 'Firma w wykazie podatników VAT', 'uwaga', 3, 'Tego NIP-u nie ma w wykazie podatników VAT.',
        'To nie musi oznaczać oszustwa: w wykazie nie ma np. działalności nierejestrowanych. Sprawdź firmę w CEIDG (biznes.gov.pl) albo KRS, zanim zapłacisz większą kwotę.'));
      else {
        const zgodna = nazwaZgodna(w.nazwa, sk.tekst ?? '');
        const status = w.status === 'Czynny' ? 'czynny podatnik VAT' : w.status === 'Zwolniony' ? 'podatnik zwolniony z VAT' : w.status.toLowerCase();
        szczegoly['Firma w rejestrze'] = w.nazwa;
        szczegoly['Status VAT'] = w.status + (w.od ? `, od ${new Date(w.od).toLocaleDateString('pl-PL')}` : '');
        lista.push(S('vat', 'Firma w wykazie podatników VAT', w.status === 'Niezarejestrowany' || w.usunieto ? 'uwaga' : zgodna ? 'ok' : 'uwaga', 3,
          `NIP należy do: ${w.nazwa} (${status}).${zgodna ? ' Nazwa zgadza się z danymi na stronie.' : ' Nie znaleźliśmy tej nazwy na stronie sklepu.'}`,
          zgodna ? 'Firma nie jest czynna w rejestrze VAT. Sprawdź ją w CEIDG lub KRS przed zapłatą.' : 'Sprawdź, czy dane firmy na stronie zgadzają się z rejestrem. Oszuści czasem podają NIP prawdziwej, cudzej firmy.'));
      }
    }
    lista.push(S('regulamin', 'Regulamin', sk.dokumenty.regulamin ? 'ok' : 'blad', 2,
      sk.dokumenty.regulamin ? 'Sklep ma regulamin podlinkowany na stronie głównej.' : 'Nie znaleźliśmy regulaminu na stronie głównej.',
      'Sklep musi mieć regulamin. Bez niego nie wiesz, na jakich zasadach kupujesz: lepiej poszukaj innego sprzedawcy.'));
    lista.push(S('odstapienie', 'Zwrot w 14 dni', sk.odstapienie14 ? 'ok' : 'uwaga', 2,
      sk.odstapienie14 ? 'Sklep informuje o prawie odstąpienia od umowy w 14 dni.' : sk.odstapienie ? 'Sklep wspomina o odstąpieniu od umowy, ale nie znaleźliśmy terminu 14 dni.' : 'Nie znaleźliśmy informacji o prawie do zwrotu.',
      'Przy zakupach przez internet zwykle masz 14 dni na odstąpienie od umowy bez podania przyczyny (z wyjątkami, np. dla rzeczy szybko się psujących albo robionych na zamówienie). Przeczytaj regulamin przed zakupem.'));
    lista.push(S('kontakt', 'Kontakt ze sprzedawcą', sk.kontaktKlikalny ? 'ok' : 'uwaga', 1,
      sk.kontaktKlikalny ? 'Jest strona kontaktowa, telefon albo e-mail.' : 'Nie znaleźliśmy telefonu, e-maila ani strony kontaktowej.',
      'Brak kontaktu utrudnia reklamację. Sprawdź, czy da się do sklepu napisać lub zadzwonić, zanim zapłacisz.'));
  }
  const stan = zbiorczy(lista);
  const podsumowanie = naLiscie ? 'Uwaga: CERT Polska ostrzega przed tą stroną. Nie podawaj danych i nie płać.'
    : !k.strona ? (k.bladStrony ?? 'Nie udało się pobrać strony.')
    : !sk?.jestSklepem ? 'Ta strona nie wygląda na sklep internetowy. Pokazujemy tylko podstawowe sygnały bezpieczeństwa.'
    : stan === 'ok' ? 'Nie widzimy sygnałów ostrzegawczych. To nie gwarancja uczciwości sprzedawcy, ale podstawy są w porządku.'
    : stan === 'blad' ? 'Są poważne sygnały ostrzegawcze. Zastanów się dwa razy przed zapłatą.'
    : 'Są rzeczy, które warto sprawdzić przed zakupem.';
  return { domena, stan, sprawdzenia: lista, szczegoly: Object.keys(szczegoly).length ? szczegoly : undefined, podsumowanie };
}

export async function narzedziePoczta(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  const lista = wybierz(bezpieczenstwo(k, null), ['spf', 'dmarc']);
  const spfy = k.dns.txt.filter((t) => /^v=spf1\b/i.test(t));
  if (spfy.length > 1) lista.push({ id: 'bezpieczenstwo.spf_wiele', kategoria: 'bezpieczenstwo', tytul: 'Jeden rekord SPF', stan: 'blad', waga: 2, dowod: `Rekordów SPF: ${spfy.length}. Przy kilku rekordach SPF przestaje działać.`, naprawa: 'Połącz wszystkie wpisy w jeden rekord v=spf1 z kilkoma include.' });
  const stan = zbiorczy(lista);
  return {
    domena, stan, sprawdzenia: lista,
    podsumowanie: stan === 'ok' ? 'Domena jest dobrze chroniona przed podszywaniem się w poczcie.' : stan === 'uwaga' ? 'Ochrona poczty działa częściowo. Ktoś nadal może wysyłać maile podszywające się pod tę domenę.' : 'Brakuje podstawowej ochrony poczty: łatwo podszyć się pod tę domenę.',
    szczegoly: { 'Serwery poczty (MX)': k.dns.mx.join(', ') || 'brak', 'SPF': spfy.join(' | ') || 'brak', 'DMARC': k.dns.dmarc.join(' | ') || 'brak' },
  };
}

export async function narzedzieNaglowki(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  const lista = wybierz(bezpieczenstwo(k, null), ['https', 'hsts', 'csp', 'ramki', 'nosniff', 'referrer', 'wersje']);
  const h = k.strona?.naglowki ?? {};
  if (k.strona) lista.push({ id: 'bezpieczenstwo.permissions', kategoria: 'bezpieczenstwo', tytul: 'Permissions-Policy', stan: h['permissions-policy'] ? 'ok' : 'uwaga', waga: 0.5,
    dowod: h['permissions-policy'] ?? 'Brak nagłówka', naprawa: h['permissions-policy'] ? undefined : 'Wyłącz niepotrzebne funkcje przeglądarki, np. Permissions-Policy: camera=(), microphone=(), geolocation=().' });
  const pokaz = ['strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'server', 'x-powered-by'];
  const szczegoly: Record<string, string> = {};
  for (const n of pokaz) szczegoly[n] = h[n] ?? '—';
  const stan = zbiorczy(lista);
  const ok = lista.filter((x) => x.stan === 'ok').length;
  return { domena, stan, sprawdzenia: lista, szczegoly, podsumowanie: k.strona ? `Spełnione: ${ok} z ${lista.length} zabezpieczeń.` : k.bladStrony ?? 'Nie udało się pobrać strony.' };
}

const BOTY: [string, string][] = [
  ['OAI-SearchBot', 'wyszukiwarka ChatGPT'], ['ChatGPT-User', 'ChatGPT na prośbę użytkownika'], ['PerplexityBot', 'wyszukiwarka Perplexity'],
  ['Claude-SearchBot', 'wyszukiwarka Claude'], ['Claude-User', 'Claude na prośbę użytkownika'], ['Googlebot', 'Google (wyniki i AI Overviews)'], ['Bingbot', 'Bing i Copilot'],
  ['GPTBot', 'trenowanie modeli OpenAI'], ['ClaudeBot', 'trenowanie modeli Anthropic'], ['Google-Extended', 'trenowanie Gemini'], ['CCBot', 'Common Crawl (zbiory treningowe)'],
];
export async function narzedzieRoboty(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  const lista = wybierz(ai(k, null), ['boty_wyszukiwarek', 'boty_trening']);
  const grupy = k.robots ? parsujRobots(k.robots.cialo) : [];
  const szczegoly: Record<string, string> = {};
  for (const [b, opis] of BOTY) szczegoly[`${b} (${opis})`] = blokujeCalosc(grupy, b) ? 'zablokowany' : 'dozwolony';
  const googleZablokowany = blokujeCalosc(grupy, 'Googlebot');
  if (googleZablokowany) lista.unshift({ id: 'ai.google', kategoria: 'ai', tytul: 'Dostęp Google', stan: 'blad', waga: 5, dowod: 'robots.txt blokuje Googlebota: strona nie pojawi się ani w wynikach, ani w AI Overviews.', naprawa: 'Usuń Disallow: / dla Googlebota albo dla User-agent: *.' });
  if (!k.robots) lista.push({ id: 'ai.brak_robots', kategoria: 'ai', tytul: 'Plik robots.txt', stan: 'uwaga', waga: 1, dowod: 'Brak pliku robots.txt: wszystkie roboty mają dostęp.', naprawa: 'Dodaj robots.txt, żeby świadomie zdecydować o robotach AI i wskazać mapę strony.' });
  const stan = zbiorczy(lista);
  return { domena, stan, sprawdzenia: lista, szczegoly,
    podsumowanie: stan === 'ok' ? 'Wyszukiwarki AI mają dostęp do strony, więc mogą ją cytować w odpowiedziach.' : 'Część robotów wyszukiwarek nie ma dostępu do strony: tracisz szansę na cytowania w odpowiedziach AI.' };
}

export async function narzedzieLlms(domena: string): Promise<WynikNarzedzia> {
  const k = await zbierzKontekst(domena);
  const lista = wybierz(ai(k, null), ['llms']);
  // Szkic llms.txt: tytuł i opis ze strony głównej + adresy z mapy strony (do 25).
  const $ = k.strona ? cheerio.load(k.strona.cialo) : null;
  const nazwa = ($?.('meta[property="og:site_name"]').attr('content') ?? $?.('title').first().text() ?? domena).trim().split(/\s[|·–-]\s/)[0] || domena;
  const opis = ($?.('meta[name="description" i]').attr('content') ?? '').trim();
  let adresy: string[] = [];
  if (k.sitemap?.znaleziona) {
    try {
      const sm = await pobierz(k.sitemap.url, { maxBajtow: 2_000_000 });
      adresy = [...sm.cialo.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]).filter((u) => !/\.xml(\?|$)/.test(u)).slice(0, 25);
    } catch { /* bez listy */ }
  }
  const baza = k.strona ? new URL(k.strona.url).origin : `https://${domena}`;
  if (!adresy.length) adresy = [`${baza}/`];
  const linie = [`# ${nazwa}`, '', `> ${opis || 'Krótko: czym zajmuje się firma, dla kogo i gdzie działa.'}`, '', 'Najważniejsze informacje o ofercie, obszarze działania i kontakcie (uzupełnij 2–4 zdaniami).', '', '## Strony', '',
    ...adresy.map((u) => `- [${decodeURIComponent(new URL(u).pathname.replace(/\/$/, '').split('/').pop() || 'Strona główna').replace(/[-_]/g, ' ')}](${u})`), ''];
  const stan = zbiorczy(lista);
  return { domena, stan, sprawdzenia: lista,
    podsumowanie: stan === 'ok' ? 'Strona ma plik llms.txt w formacie Markdown.' : 'Strona nie ma pliku llms.txt. Poniżej gotowy szkic do uzupełnienia.',
    tekst: { tytul: stan === 'ok' ? 'Szkic do porównania' : 'Szkic pliku llms.txt', zawartosc: linie.join('\n'), plik: 'llms.txt' } };
}

export async function narzedzieWordpress(domena: string): Promise<WynikNarzedzia> {
  const strona = await pobierz(`https://${domena}/`).catch((e: Error) => e);
  if (strona instanceof Error) return { domena, stan: 'blad', sprawdzenia: [], podsumowanie: strona instanceof BladSieci ? strona.message : 'Nie udało się pobrać strony.' };
  if (strona.status >= 400) return { domena, stan: 'blad', sprawdzenia: [], podsumowanie: `Strona odpowiedziała kodem ${strona.status}, więc nie da się jej sprawdzić.` };
  const k: Kontekst = { domena, start: new Date().toISOString(), strona, dns: { mx: [], txt: [], dmarc: [], caa: [] } };
  const $ = cheerio.load(strona.cialo);
  k.cms = await zbierzCms(k, $);
  const lista = technologia(k, $);
  const c = k.cms;
  const wp = c?.wordpress;
  const szczegoly: Record<string, string> = { Platforma: c?.platformy.filter((p) => p !== 'PHP').join(', ') || 'nie rozpoznano' };
  if (wp) szczegoly['Wersja WordPressa'] = wp.wersja ? `${wp.wersja} (najnowsza: ${wp.najnowsza ?? '?'})` : 'ukryta';
  if (c?.php) szczegoly['PHP'] = `${c.php.wersja}${c.php.koniecWsparcia ? `, wsparcie do ${c.php.koniecWsparcia}` : ''}`;
  for (const d of wp?.dodatki ?? []) szczegoly[`${d.rodzaj === 'motyw' ? 'Motyw' : 'Wtyczka'}: ${d.slug}`] = d.wersja ? `${d.wersja}${d.najnowsza ? ` (najnowsza: ${d.najnowsza})` : ''}` : 'wersja nieznana';
  if (!wp) return { domena, stan: 'ok', sprawdzenia: lista, szczegoly, podsumowanie: c?.platformy.length ? `To nie jest WordPress. Wykryto: ${szczegoly.Platforma}.` : 'Nie rozpoznaliśmy WordPressa na tej stronie.' };
  const stan = zbiorczy(lista);
  const problemy = lista.filter((x) => x.stan === 'blad' || x.stan === 'uwaga').length;
  return { domena, stan, sprawdzenia: lista, szczegoly, podsumowanie: problemy ? `WordPress: do poprawy ${problemy} z ${lista.length} sprawdzeń.` : 'WordPress: bez znalezionych problemów.' };
}

export const NARZEDZIA = { ssl: narzedzieSsl, szybkosc: narzedzieSzybkosc, bezpieczna: narzedzieBezpieczna, poczta: narzedziePoczta, naglowki: narzedzieNaglowki, roboty: narzedzieRoboty, llms: narzedzieLlms, wordpress: narzedzieWordpress, sklep: narzedzieSklep } as const;
