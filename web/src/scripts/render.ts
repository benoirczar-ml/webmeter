// Wspólne rysowanie wyników (raport i narzędzia). Dane z cudzych stron: tylko textContent.
export type Stan = 'ok' | 'uwaga' | 'blad' | 'nd';
export interface Spr { id: string; tytul: string; stan: Stan; dowod?: string; naprawa?: string; etykieta?: string; kategoria: string; linki?: { tekst: string; url: string }[] }
export const NAZWA_STANU: Record<Stan, string> = { blad: 'Błąd', uwaga: 'Uwaga', ok: 'OK', nd: 'Nie dotyczy' };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, klasa?: string, ...dzieci: (Node | string | null | undefined)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  for (const d of dzieci) if (d !== null && d !== undefined) e.append(d);
  return e;
}
export function sprawdzenie(s: Spr): HTMLElement {
  const li = el('li', 'spr', el('span', `znak ${s.stan}`, NAZWA_STANU[s.stan]), el('h3', undefined, s.tytul));
  if (s.dowod) li.append(el('p', 'dowod', s.dowod));
  if (s.naprawa && s.stan !== 'ok' && s.stan !== 'nd') li.append(el('p', 'naprawa', el('b', undefined, `${s.etykieta ?? 'Jak naprawić'}: `), s.naprawa));
  const linki = (s.linki ?? []).filter((l) => /^https:\/\//.test(l.url));
  if (linki.length) li.append(el('ul', 'zrodla', ...linki.map((l) => {
    const a = el('a', undefined, l.tekst); a.href = l.url; a.rel = 'noopener nofollow'; a.target = '_blank';
    return el('li', undefined, a);
  })));
  return li;
}
