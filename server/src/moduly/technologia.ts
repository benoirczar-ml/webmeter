import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { porownaj } from '../core/cms.ts';
import { ZRODLO_PODATNOSCI } from '../core/podatnosci.ts';
import { tworca, skroc } from './_pomoc.ts';

// Sprawdzenia silnika liczą się do kategorii Bezpieczeństwo.
const s = tworca('bezpieczenstwo');

export const technologia: Modul = (k) => {
  const w: Sprawdzenie[] = [];
  const c = k.cms;
  if (!c) return w;

  if (c.php) {
    const p = c.php;
    if (p.koniecWsparcia) {
      w.push(s('php', 'Wersja PHP', p.poKoncu ? 'blad' : 'ok', 2,
        p.poKoncu
          ? `PHP ${p.wersja}: wsparcie, także poprawki bezpieczeństwa, skończyło się ${p.koniecWsparcia}`
          : `PHP ${p.wersja}: ${p.tylkoBezpieczenstwo ? 'już tylko poprawki bezpieczeństwa' : 'wspierana'} do ${p.koniecWsparcia}`,
        'Poproś hosting albo administratora o przejście na wspieraną wersję PHP. Przed zmianą sprawdź zgodność wtyczek i motywu na kopii strony.'));
    }
  }

  const wp = c.wordpress;
  if (!wp) return w;

  if (!wp.wersja) {
    w.push(s('wp_wersja', 'Wersja WordPressa', 'ok', 1, 'Strona nie ujawnia wersji WordPressa, więc nie da się jej ocenić z zewnątrz.'));
  } else if (wp.najnowszaWGalezi && porownaj(wp.wersja, wp.najnowszaWGalezi) < 0) {
    w.push(s('wp_wersja', 'Wersja WordPressa', 'blad', 3,
      `WordPress ${wp.wersja} (z: ${wp.zrodloWersji}). W tej gałęzi jest już ${wp.najnowszaWGalezi}, najnowszy to ${wp.najnowsza}.`,
      'Zaktualizuj WordPressa (Kokpit → Aktualizacje) i włącz automatyczne aktualizacje poprawek. Wydania poprawkowe zwykle łatają luki bezpieczeństwa.'));
  } else if (wp.najnowsza && porownaj(wp.wersja, wp.najnowsza) < 0) {
    w.push(s('wp_wersja', 'Wersja WordPressa', 'uwaga', 2,
      `WordPress ${wp.wersja}: poprawki w tej gałęzi są aktualne, ale najnowsza wersja to ${wp.najnowsza}.`,
      'Zaplanuj aktualizację do najnowszej wersji. Starsze gałęzie dostają poprawki tylko przez pewien czas.'));
  } else {
    w.push(s('wp_wersja', 'Wersja WordPressa', 'ok', 3, `WordPress ${wp.wersja}: aktualny.`));
  }

  const ocenione = wp.dodatki.filter((d) => d.wersja && d.najnowsza);
  const stare = ocenione.filter((d) => porownaj(d.wersja!, d.najnowsza!) < 0);
  if (wp.dodatki.length) {
    const nazwa = (d: typeof wp.dodatki[number]) => `${d.rodzaj === 'motyw' ? 'motyw ' : ''}${d.slug} ${d.wersja} → ${d.najnowsza}`;
    const nieznane = wp.dodatki.length - ocenione.length;
    const dopisek = nieznane ? ` Bez oceny: ${nieznane} (płatne, własne albo z ukrytą wersją).` : '';
    w.push(s('wp_dodatki', 'Aktualność wtyczek i motywu', stare.length ? 'uwaga' : ocenione.length ? 'ok' : 'nd', 2,
      stare.length
        ? `Nieaktualne: ${skroc(stare.map(nazwa).join('; '), 300)}.${dopisek}`
        : ocenione.length ? `Sprawdzone: ${ocenione.length}, wszystkie aktualne.${dopisek}` : `Wykryto ${wp.dodatki.length}, ale nie dało się odczytać wersji.`,
      'Zaktualizuj wymienione wtyczki i motyw. Nieaktualne wtyczki to najczęstsza droga włamań na WordPressa. Nieużywane usuń zamiast tylko wyłączać.'));
  }

  if (wp.bazaPodatnosci) {
    const znalezione = [
      ...(wp.podatnosciRdzenia ?? []).map((p) => ({ co: `WordPress ${wp.wersja}`, p })),
      ...wp.dodatki.flatMap((d) => (d.podatnosci ?? []).map((p) => ({ co: `${d.rodzaj === 'motyw' ? 'motyw ' : ''}${d.slug} ${d.wersja}`, p }))),
    ];
    const sp = s('wp_podatnosci', 'Znane podatności w wykrytych wersjach', znalezione.length ? 'blad' : 'ok', 3,
      znalezione.length
        ? `Znaleziono ${znalezione.length}: ${skroc(znalezione.slice(0, 6).map((z) => `${z.co}: ${z.p.tytul}`).join('; '), 500)}${znalezione.length > 6 ? ' i inne' : ''}. ${ZRODLO_PODATNOSCI}`
        : `Brak znanych podatności w wersjach, które dało się odczytać. ${ZRODLO_PODATNOSCI}`,
      'Zaktualizuj wymienione elementy do wersji z poprawką. Jeśli wtyczka nie ma poprawki, wyłącz ją i usuń albo zastąp inną.');
    if (znalezione.length) sp.linki = znalezione.slice(0, 10).filter((z) => z.p.url.startsWith('https://')).map((z) => ({ tekst: `${z.co}: ${skroc(z.p.tytul, 80)}`, url: z.p.url }));
    if (sp.linki?.length) sp.linki.push({ tekst: `Prawa: ${(wp.prawaPodatnosci ?? ['Copyright Defiant Inc.']).join('; ')} · licencja danych`, url: 'https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/' });
    w.push(sp);
  }

  w.push(s('wp_uzytkownicy', 'Publiczna lista kont (REST API)', wp.uzytkownicy ? 'uwaga' : 'ok', 1,
    wp.uzytkownicy ? `/wp-json/wp/v2/users pokazuje ${wp.uzytkownicy}${wp.uzytkownicyWiecej ? "+" : ""} kont z loginami, np. ${wp.przykladLoginu}` : 'Lista kont nie jest publicznie dostępna.',
    'Ukryj endpoint użytkowników dla niezalogowanych (wtyczka bezpieczeństwa albo filtr rest_endpoints) i ustaw nazwy wyświetlane inne niż login.'));
  w.push(s('wp_xmlrpc', 'XML-RPC', wp.xmlrpc ? 'uwaga' : 'ok', 0.5,
    wp.xmlrpc ? 'xmlrpc.php jest włączony' : 'xmlrpc.php nie odpowiada',
    'Jeśli nie używasz aplikacji mobilnej WordPressa ani Jetpacka, wyłącz XML-RPC. Bywa używany do zgadywania haseł.'));
  w.push(s('wp_uploads', 'Listing katalogu uploads', wp.listingUploads ? 'blad' : 'ok', 2,
    wp.listingUploads ? '/wp-content/uploads/ pokazuje listę plików każdemu' : 'Katalog uploads nie pokazuje listy plików',
    'Wyłącz listowanie katalogów na serwerze (Options -Indexes w .htaccess albo autoindex off w nginx).'));
  return w;
};
