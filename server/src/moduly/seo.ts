import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca, skroc } from './_pomoc.ts';
import { parsujRobots, blokujeCalosc } from '../core/robots.ts';

const s = tworca('szybkosc_seo');

export const seo: Modul = (k, $) => {
  const w: Sprawdzenie[] = [];
  const st = k.strona;
  if (!st) return [s('dostepna', 'Strona odpowiada', 'blad', 5, k.bladStrony ?? 'Brak odpowiedzi', 'Sprawdź, czy strona działa pod adresem https://.')];
  if ([401, 403, 429, 503].includes(st.status)) return [s('dostepna', 'Strona odpowiada', 'nd', 5, `Strona blokuje automatyczne sprawdzenie (kod ${st.status}), nie zmierzyliśmy tej części`)];
  if (st.status >= 400) return [s('dostepna', 'Strona odpowiada', 'blad', 5, `Kod HTTP ${st.status}`, 'Strona główna zwraca błąd. Sprawdź serwer i konfigurację.')];
  if (!$) return [s('dostepna', 'Strona zwraca HTML', 'blad', 5, `Typ odpowiedzi: ${st.naglowki['content-type'] ?? 'nieznany'}`, 'Strona główna powinna zwracać dokument HTML.')];

  // Szybkość odpowiedzi (pomiar z naszego serwera)
  const ttfb = st.msDoNaglowkow;
  w.push(s('ttfb', 'Czas odpowiedzi serwera (TTFB)', ttfb < 600 ? 'ok' : ttfb < 1500 ? 'uwaga' : 'blad', 2,
    `${ttfb} ms (pomiar z serwera w Niemczech)`, 'Włącz cache strony po stronie serwera, sprawdź hosting i zapytania do bazy.'));
  const kb = Math.round(st.bajty / 1024);
  w.push(s('waga_html', 'Waga dokumentu HTML', kb < 200 ? 'ok' : kb < 600 ? 'uwaga' : 'blad', 1,
    `${kb} KB${st.obcieto ? ' (obcięte przy pobieraniu)' : ''}`, 'Usuń z HTML osadzone duże skrypty, style i dane. Ładuj je jako osobne pliki.'));

  // Indeksowalność
  const metaRobots = ($('meta[name="robots" i]').attr('content') ?? '') + ' ' + (st.naglowki['x-robots-tag'] ?? '');
  const noindex = /noindex/i.test(metaRobots);
  w.push(s('noindex', 'Strona może trafić do Google', noindex ? 'blad' : 'ok', 3,
    noindex ? `Znaleziono noindex: ${skroc(metaRobots.trim())}` : 'Brak blokady noindex', 'Usuń noindex z meta robots / X-Robots-Tag, jeśli strona ma być w Google.'));
  const blokujeWszystko = !!k.robots && blokujeCalosc(parsujRobots(k.robots.cialo), 'Googlebot');
  w.push(s('robots', 'Plik robots.txt', !k.robots ? 'uwaga' : blokujeWszystko ? 'blad' : 'ok', blokujeWszystko ? 3 : 1,
    !k.robots ? 'Brak robots.txt' : blokujeWszystko ? 'robots.txt blokuje całą stronę (Disallow: /)' : 'Jest i nie blokuje strony',
    blokujeWszystko ? 'Usuń „Disallow: /” dla User-agent: *.' : 'Dodaj plik robots.txt z adresem mapy strony.'));
  w.push(s('sitemap', 'Mapa strony (sitemap)', k.sitemap?.znaleziona ? 'ok' : 'uwaga', 1,
    k.sitemap?.znaleziona ? k.sitemap.url : 'Nie znaleziono sitemap.xml ani wpisu w robots.txt', 'Wygeneruj sitemap.xml i wpisz ją do robots.txt oraz Google Search Console.'));

  // Metadane
  const title = $('head > title').first().text().trim();
  w.push(s('title', 'Tytuł strony (title)', !title ? 'blad' : title.length >= 25 && title.length <= 65 ? 'ok' : 'uwaga', 2,
    title ? `„${skroc(title, 90)}” (${title.length} znaków)` : 'Brak znacznika <title>', 'Napisz unikalny tytuł 25–65 znaków: usługa lub produkt, miejsce, nazwa firmy.'));
  const opis = $('meta[name="description" i]').attr('content')?.trim() ?? '';
  w.push(s('opis', 'Opis strony (meta description)', !opis ? 'blad' : opis.length >= 70 && opis.length <= 165 ? 'ok' : 'uwaga', 1,
    opis ? `${opis.length} znaków` : 'Brak meta description', 'Dodaj opis 70–160 znaków zachęcający do kliknięcia w wynikach wyszukiwania.'));
  const canonical = $('link[rel="canonical" i]').attr('href');
  let canStan: 'ok' | 'uwaga' = canonical ? 'ok' : 'uwaga'; let canDowod = canonical ? canonical : 'Brak link rel="canonical"';
  if (canonical) { try { const c = new URL(canonical, st.url); if (c.hostname !== new URL(st.url).hostname) { canStan = 'uwaga'; canDowod = `Wskazuje inną domenę: ${c.hostname}`; } } catch { canStan = 'uwaga'; canDowod = 'Niepoprawny adres w canonical'; } }
  w.push(s('canonical', 'Adres kanoniczny (canonical)', canStan, 1, canDowod, 'Dodaj link rel="canonical" z pełnym adresem tej strony.'));
  const viewport = $('meta[name="viewport" i]').attr('content');
  w.push(s('viewport', 'Wersja na telefony (viewport)', viewport ? 'ok' : 'blad', 2, viewport ?? 'Brak meta viewport', 'Dodaj <meta name="viewport" content="width=device-width, initial-scale=1">.'));
  const lang = $('html').attr('lang');
  w.push(s('lang', 'Język strony (lang)', lang ? 'ok' : 'uwaga', 0.5, lang ? `lang="${lang}"` : 'Brak atrybutu lang', 'Dodaj <html lang="pl">.'));

  // Nagłówki
  const h1 = $('h1');
  w.push(s('h1', 'Jeden nagłówek H1', h1.length === 1 ? 'ok' : h1.length === 0 ? 'blad' : 'uwaga', 2,
    h1.length === 1 ? `„${skroc(h1.first().text().trim(), 90)}”` : `Liczba H1: ${h1.length}`, 'Zostaw dokładnie jeden H1 opisujący, czym zajmuje się strona.'));
  const poziomy = $('h1,h2,h3,h4,h5,h6').toArray().map((e) => Number(e.tagName[1]));
  let skok = '';
  for (let i = 1; i < poziomy.length; i++) if (poziomy[i] > poziomy[i - 1] + 1) { skok = `H${poziomy[i - 1]} → H${poziomy[i]}`; break; }
  w.push(s('hierarchia', 'Hierarchia nagłówków', poziomy.length < 2 ? 'nd' : skok ? 'uwaga' : 'ok', 1,
    skok ? `Przeskok poziomu: ${skok}` : `${poziomy.length} nagłówków w poprawnej kolejności`, 'Nie przeskakuj poziomów nagłówków (po H2 idzie H3, nie H4).'));

  // Obrazy
  const img = $('img').toArray();
  const bezAlt = img.filter((e) => $(e).attr('alt') === undefined).length;
  w.push(s('alt', 'Opisy obrazów (alt)', !img.length ? 'nd' : bezAlt === 0 ? 'ok' : bezAlt / img.length < 0.25 ? 'uwaga' : 'blad', 1,
    img.length ? `Bez atrybutu alt: ${bezAlt} z ${img.length}` : 'Brak obrazów', 'Dodaj alt do każdego obrazu: opis treści albo alt="" dla ozdobników.'));
  const zrodla = img.map((e) => $(e).attr('src') ?? '').filter((x) => x && !x.startsWith('data:'));
  const nowoczesne = $('picture source[type="image/avif"], picture source[type="image/webp"]').length;
  const stare = zrodla.filter((x) => /\.(png|jpe?g)(\?|$)/i.test(x)).length;
  const stan = !zrodla.length ? 'nd' : nowoczesne > 0 || stare / zrodla.length <= 0.5 ? 'ok' : 'uwaga';
  w.push(s('formaty', 'Nowoczesne formaty obrazów (WebP / AVIF)', stan, 1,
    zrodla.length ? `PNG/JPG: ${stare} z ${zrodla.length}${nowoczesne ? `, źródła WebP/AVIF w <picture>: ${nowoczesne}` : ''}` : 'Brak obrazów',
    'Konwertuj zdjęcia do WebP lub AVIF; zwykle są 30–50% lżejsze.'));
  return w;
};
