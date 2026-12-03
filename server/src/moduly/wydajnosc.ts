import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca } from './_pomoc.ts';

const s = tworca('szybkosc_seo');
const sek = (ms?: number) => (ms === undefined ? '—' : `${(ms / 1000).toFixed(1)} s`);

export const wydajnosc: Modul = (k) => {
  const w: Sprawdzenie[] = [];
  const psi = k.psi;
  if (!psi || psi.blad || psi.wydajnosc === undefined) {
    w.push(s('lighthouse', 'Wydajność na telefonie (Lighthouse)', 'nd', 3, psi?.blad ?? 'Brak pomiaru'));
  } else {
    const v = psi.wydajnosc;
    w.push(s('lighthouse', 'Wydajność na telefonie (Lighthouse)', v >= 90 ? 'ok' : v >= 50 ? 'uwaga' : 'blad', 3,
      `${v}/100; LCP ${sek(psi.lab.lcpMs)}, CLS ${psi.lab.cls?.toFixed(2) ?? '—'}, TBT ${Math.round(psi.lab.tbtMs ?? 0)} ms (pomiar laboratoryjny Google)`,
      'Zmniejsz i skompresuj obrazy, ogranicz skrypty firm trzecich, włącz cache i lazy-loading.'));
    const p = psi.pole;
    if (!p) w.push(s('cwv', 'Core Web Vitals od prawdziwych użytkowników', 'nd', 3, 'Google nie ma danych: strona ma za mały ruch'));
    else {
      const stan = p.ocena === 'FAST' ? 'ok' : p.ocena === 'AVERAGE' ? 'uwaga' : 'blad';
      w.push(s('cwv', 'Core Web Vitals od prawdziwych użytkowników', stan, 3,
        `LCP ${sek(p.lcpMs)}, INP ${p.inpMs ?? '—'} ms, CLS ${p.cls?.toFixed(2) ?? '—'} (dane Google z 28 dni, ${p.zrodlo === 'strona' ? 'ta strona' : 'cała domena'})`,
        'Popraw najsłabszy wskaźnik: LCP (szybkość głównej treści), INP (reakcja na kliknięcia) albo CLS (przeskakujący układ).'));
    }
  }
  const pr = k.przegladarka;
  if (pr && !pr.blad && pr.bajty > 0) {
    const mb = pr.bajty / 1_048_576;
    w.push(s('waga', 'Waga całej strony', mb < 1.5 ? 'ok' : mb < 3 ? 'uwaga' : 'blad', 1,
      `${mb.toFixed(1)} MB w ${pr.liczbaZadan} żądaniach`, 'Odchudź stronę: obrazy w WebP/AVIF, mniej skryptów i czcionek, ładowanie obrazów poniżej ekranu dopiero przy przewijaniu.'));
  }
  return w;
};
