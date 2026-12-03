import type { Modul, Sprawdzenie } from '../core/typy.ts';
import { tworca } from './_pomoc.ts';

const s = tworca('dostepnosc');
const WAGI: Record<string, number> = { critical: 3, serious: 2, moderate: 1, minor: 0.5 };

export const dostepnosc: Modul = (k) => {
  const axe = k.przegladarka?.axe;
  if (!axe) return [s('axe', 'Automatyczny test WCAG', 'nd', 1, `Nie udało się uruchomić testu${k.przegladarka?.blad ? `: ${k.przegladarka.blad}` : ''}`)];
  const w: Sprawdzenie[] = axe.naruszenia.map((v) =>
    s(v.id, v.pomoc, v.impact === 'critical' || v.impact === 'serious' ? 'blad' : 'uwaga', WAGI[v.impact ?? 'moderate'] ?? 1,
      `Elementów z problemem: ${v.wezly}`, v.opis));
  for (const id of axe.zaliczone) w.push(s(id, `Reguła ${id}`, 'ok', 1));
  return w;
};
