import type { Kategoria, Sprawdzenie, Stan } from '../core/typy.ts';

export function tworca(kategoria: Kategoria) {
  return (id: string, tytul: string, stan: Stan, waga: number, dowod?: string, naprawa?: string): Sprawdzenie =>
    ({ id: `${kategoria}.${id}`, kategoria, tytul, stan, waga, dowod, naprawa: stan === 'ok' || stan === 'nd' ? undefined : naprawa });
}

export const skroc = (s: string, n = 120) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const bezOgonkow = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
