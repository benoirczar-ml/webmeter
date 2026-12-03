import { NAZWY_KATEGORII, type Kategoria, type Sprawdzenie } from './typy.ts';

export const WERSJA_METODOLOGII = '0.3.0';
const PUNKTY = { ok: 1, uwaga: 0.5, blad: 0 } as const;

export interface WynikKategorii { kategoria: Kategoria; nazwa: string; wynik: number | null; sprawdzenia: Sprawdzenie[] }
export interface Raport { domena: string; wersja: string; data: string; wynik: number | null; kategorie: WynikKategorii[]; uwagi: string[]; technologia?: string[] }

/** Kategoria = średnia ważona (bez „nie dotyczy”); wynik ogólny = średnia kategorii, które dotyczą strony. */
export function policz(domena: string, sprawdzenia: Sprawdzenie[], kolejnosc: Kategoria[]): Raport {
  const kategorie = kolejnosc.map((kat) => {
    const lista = sprawdzenia.filter((s) => s.kategoria === kat);
    const liczone = lista.filter((s) => s.stan !== 'nd');
    const wagi = liczone.reduce((a, s) => a + s.waga, 0);
    const wynik = wagi ? Math.round((liczone.reduce((a, s) => a + s.waga * PUNKTY[s.stan as keyof typeof PUNKTY], 0) / wagi) * 100) : null;
    return { kategoria: kat, nazwa: NAZWY_KATEGORII[kat], wynik, sprawdzenia: lista };
  });
  const dotyczy = kategorie.filter((k) => k.wynik !== null);
  const wynik = dotyczy.length ? Math.round(dotyczy.reduce((a, k) => a + (k.wynik as number), 0) / dotyczy.length) : null;
  return { domena, wersja: WERSJA_METODOLOGII, data: new Date().toISOString(), wynik, kategorie, uwagi: [] };
}
