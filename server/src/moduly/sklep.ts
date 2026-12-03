import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca } from './_pomoc.ts';

const s = tworca('sklep');

// Kategoria „Sklep internetowy”: obowiązki informacyjne wobec kupujących widoczne z zewnątrz.
// To nie jest porada prawna: sprawdzamy obecność informacji, nie ich treść prawną.
export const sklep: Modul = (k) => {
  const d = k.sklep;
  const w: Sprawdzenie[] = [];
  if (!d) return w;
  if (!d.jestSklepem) {
    w.push(s('wykrycie', 'Sklep internetowy', 'nd', 1, 'Strona nie wygląda na sklep internetowy (brak platformy sklepowej, koszyka i ofert produktów).'));
    return w;
  }

  w.push(s('dane', 'Dane sprzedawcy', d.nazwaFirmy && d.adresFirmy ? 'ok' : d.nazwaFirmy || d.adresFirmy ? 'uwaga' : 'blad', 3,
    `${d.nazwaFirmy ? 'Jest nazwa firmy' : 'Nie znaleźliśmy nazwy firmy'}; ${d.adresFirmy ? 'jest adres z kodem pocztowym' : 'nie znaleźliśmy adresu z kodem pocztowym'} (strona główna i ${d.pobraneDokumenty} ${d.pobraneDokumenty === 1 ? 'podstrona' : 'podstron'} z dokumentami).`,
    'Podaj pełną nazwę firmy i adres w stopce albo na stronie Kontakt. Kupujący musi wiedzieć, z kim zawiera umowę (art. 12 ustawy o prawach konsumenta).'));

  w.push(s('nip', 'NIP sprzedawcy', d.nip === 'poprawny' ? 'ok' : d.nip === 'bledny' ? 'blad' : 'uwaga', 2,
    d.nip === 'poprawny' ? 'Jest NIP z poprawną sumą kontrolną.' : d.nip === 'bledny' ? 'Podany NIP ma błędną sumę kontrolną: prawdopodobnie literówka.' : 'Nie znaleźliśmy numeru NIP.',
    d.nip === 'bledny' ? 'Sprawdź i popraw numer NIP na stronie.' : 'Podaj NIP w stopce lub na stronie Kontakt (Prawo przedsiębiorców wymaga go w ofercie).'));

  w.push(s('regulamin', 'Regulamin sklepu', d.dokumenty.regulamin ? 'ok' : 'blad', 3,
    d.dokumenty.regulamin ? 'Link do regulaminu jest na stronie głównej.' : 'Nie znaleźliśmy linku do regulaminu na stronie głównej.',
    'Opublikuj regulamin i podlinkuj go w stopce każdej strony. Sklep musi go udostępnić przed zawarciem umowy.'));

  w.push(s('odstapienie', 'Prawo odstąpienia od umowy (14 dni)', d.odstapienie14 ? 'ok' : d.odstapienie ? 'uwaga' : 'blad', 3,
    d.odstapienie14 ? 'Jest informacja o odstąpieniu od umowy w terminie 14 dni.'
      : d.odstapienie ? 'Jest wzmianka o odstąpieniu od umowy, ale nie znaleźliśmy terminu 14 dni. Sprawdź, czy sklep nie wyłącza tego prawa szerzej, niż pozwala art. 38 ustawy o prawach konsumenta.'
      : 'Nie znaleźliśmy informacji o prawie odstąpienia od umowy (strona główna, regulamin, zwroty, kontakt).',
    'Opisz prawo odstąpienia od umowy: 14 dni, sposób zwrotu i koszty, najlepiej z wzorem formularza odstąpienia. Wyjątki są tylko te z art. 38 ustawy o prawach konsumenta.'));

  w.push(s('reklamacje', 'Reklamacje', d.reklamacje ? 'ok' : 'uwaga', 2,
    d.reklamacje ? 'Jest informacja o reklamacjach.' : 'Nie znaleźliśmy informacji, jak złożyć reklamację.',
    'Opisz tryb reklamacji: dokąd zgłosić, w jakim terminie odpowiadasz.'));

  w.push(s('prywatnosc', 'Polityka prywatności', d.dokumenty.prywatnosc ? 'ok' : 'blad', 2,
    d.dokumenty.prywatnosc ? 'Link do polityki prywatności jest na stronie głównej.' : 'Nie znaleźliśmy linku do polityki prywatności.',
    'Opublikuj politykę prywatności (RODO, art. 13) i podlinkuj ją w stopce.'));

  w.push(s('dostawa', 'Dostawa i płatności', d.dokumenty.dostawa ? 'ok' : 'uwaga', 1,
    d.dokumenty.dostawa ? 'Jest strona o dostawie lub płatnościach.' : 'Nie znaleźliśmy strony o kosztach dostawy i metodach płatności.',
    'Dodaj stronę z kosztami i czasem dostawy oraz metodami płatności, podlinkowaną w stopce.'));

  const p = d.produkty;
  if (p.promocje) {
    const bez = p.promocjeBezOmnibus;
    w.push(s('omnibus', 'Omnibus: najniższa cena z 30 dni przy promocji', bez ? 'blad' : 'ok', 3,
      bez
        ? `Na ${bez} z ${p.promocje} sprawdzonych stron produktów w promocji nie znaleźliśmy informacji o najniższej cenie z 30 dni przed obniżką.`
        : `Na wszystkich sprawdzonych stronach produktów w promocji (${p.promocje}) jest informacja o najniższej cenie z 30 dni.`,
      'Przy każdej obniżce ceny pokaż najniższą cenę z 30 dni przed obniżką (art. 6a ustawy o informowaniu o cenach towarów i usług). Większość platform ma do tego gotową wtyczkę lub ustawienie.'));
  } else if (d.promocjaNaGlownej.jest) {
    w.push(s('omnibus', 'Omnibus: najniższa cena z 30 dni przy promocji', d.promocjaNaGlownej.omnibus ? 'ok' : 'uwaga', 3,
      d.promocjaNaGlownej.omnibus
        ? 'Na stronie głównej są obniżki i jest przy nich informacja o najniższej cenie z 30 dni.'
        : 'Na stronie głównej są przekreślone ceny bez informacji o najniższej cenie z 30 dni. Nie udało się otworzyć strony produktu w promocji, żeby to potwierdzić.',
      'Przy każdej obniżce ceny, także na listach produktów, pokaż najniższą cenę z 30 dni przed obniżką (art. 6a ustawy o informowaniu o cenach towarów i usług).'));
  } else {
    w.push(s('omnibus', 'Omnibus: najniższa cena z 30 dni przy promocji', 'nd', 3,
      `Na stronie głównej i ${p.sprawdzone} sprawdzonych stronach produktów nie znaleźliśmy przekreślonych cen, więc nie było czego ocenić.`));
  }

  if (p.sprawdzone) {
    w.push(s('schema_produkt', 'Dane strukturalne produktu (Product)', p.zSchema === p.sprawdzone ? 'ok' : p.zSchema ? 'uwaga' : 'uwaga', 1,
      `Dane Product na ${p.zSchema} z ${p.sprawdzone} sprawdzonych stron produktów.`,
      'Dodaj dane strukturalne Product z ceną i dostępnością: Google i asystenci AI pokażą je w wynikach.'));
  }
  return w;
};
