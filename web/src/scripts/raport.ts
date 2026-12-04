// Renderowanie raportu. Dane pochodzą z cudzych stron (tytuły, nagłówki), więc tylko textContent, nigdy innerHTML.
type Stan = 'ok' | 'uwaga' | 'blad' | 'nd';
import type { Spr } from './render.ts';
interface Kat { kategoria: string; nazwa: string; wynik: number | null; sprawdzenia: Spr[] }
interface Raport { domena: string; data: string; wynik: number | null; wersja: string; kategorie: Kat[]; uwagi: string[]; technologia?: string[] }

import { sprawdzenie } from './render.ts';

const SVG = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, klasa?: string, ...dzieci: (Node | string | null | undefined)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  for (const d of dzieci) if (d !== null && d !== undefined) e.append(d);
  return e;
}
const kolor = (w: number | null) => (w === null ? 'var(--line-strong)' : w >= 65 ? 'var(--accent)' : 'var(--warn)');

function wskaznik(w: number | null): HTMLElement {
  const box = el('div', 'gauge');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', w === null ? 'Wynik niepełny' : `Wynik ${w} na 100`);
  const c = 2 * Math.PI * 86;
  for (const [stroke, dash] of [['var(--line)', `${c} ${c}`], [kolor(w), `${((w ?? 0) / 100) * c} ${c}`]]) {
    const k = document.createElementNS(SVG, 'circle');
    for (const [a, v] of Object.entries({ cx: '100', cy: '100', r: '86', fill: 'none', stroke, 'stroke-width': '14', 'stroke-linecap': 'round', 'stroke-dasharray': dash, transform: 'rotate(-90 100 100)' })) k.setAttribute(a, v);
    svg.append(k);
  }
  const num = el('div', 'num', el('b', undefined, w === null ? '—' : String(w)), el('small', undefined, w === null ? 'wynik niepełny' : 'na 100'));
  num.setAttribute('aria-hidden', 'true');
  box.append(svg, num);
  return box;
}


function kategoria(k: Kat): HTMLElement {
  const sek = el('section', 'kat', el('h2', undefined, k.nazwa, el('span', undefined, k.wynik === null ? 'nie dotyczy' : `${k.wynik}/100`)));
  sek.id = `kat-${k.kategoria}`;
  const waga: Record<Stan, number> = { blad: 0, uwaga: 1, ok: 2, nd: 3 };
  const problemy = k.sprawdzenia.filter((s) => s.stan === 'blad' || s.stan === 'uwaga').sort((a, b) => waga[a.stan] - waga[b.stan]);
  const ok = k.sprawdzenia.filter((s) => s.stan === 'ok');
  const nd = k.sprawdzenia.filter((s) => s.stan === 'nd');
  if (problemy.length) sek.append(el('ul', 'lista', ...problemy.map(sprawdzenie)));
  else if (ok.length) sek.append(el('p', 'naprawa', 'Bez problemów w tej kategorii.'));
  if (ok.length) {
    // Reguły WCAG zaliczone przez axe mają techniczne nazwy: pokazujemy je zbiorczo.
    const wcag = ok.filter((s) => s.kategoria === 'dostepnosc');
    const reszta = ok.filter((s) => s.kategoria !== 'dostepnosc');
    const d = el('details', undefined, el('summary', undefined, `Spełnione (${ok.length})`));
    if (reszta.length) d.append(el('ul', 'lista', ...reszta.map(sprawdzenie)));
    if (wcag.length) d.append(el('p', 'dowod', `Zaliczone automatyczne reguły WCAG: ${wcag.length}.`));
    sek.append(d);
  }
  if (nd.length) sek.append(el('details', undefined, el('summary', undefined, `Nie dotyczy lub nie zmierzono (${nd.length})`), el('ul', 'lista', ...nd.map(sprawdzenie))));
  return sek;
}

// PDF bez obciążania serwera: drukowanie z przeglądarki („Zapisz jako PDF”) z osobnym stylem do druku.
function akcje(): HTMLElement {
  const pdf = el('button', 'przycisk', 'Pobierz PDF'); pdf.type = 'button';
  pdf.addEventListener('click', () => window.print());
  const kopiuj = el('button', 'przycisk drugi', 'Kopiuj link do raportu'); kopiuj.type = 'button';
  kopiuj.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); kopiuj.textContent = 'Skopiowano'; } catch { kopiuj.textContent = 'Skopiuj adres z paska przeglądarki'; }
    setTimeout(() => { kopiuj.textContent = 'Kopiuj link do raportu'; }, 2500);
  });
  return el('div', 'akcje', pdf, kopiuj, el('span', 'meta', 'Link działa 30 dni. W oknie drukowania wybierz „Zapisz jako PDF”.'));
}
// Do druku rozwijamy wszystkie sekcje, po druku przywracamy stan.
let zwiniete: HTMLDetailsElement[] = [];
addEventListener('beforeprint', () => { zwiniete = [...document.querySelectorAll<HTMLDetailsElement>('#raport details:not([open])')]; zwiniete.forEach((d) => { d.open = true; }); });
addEventListener('afterprint', () => { zwiniete.forEach((d) => { d.open = false; }); zwiniete = []; });

async function start() {
  const kontener = document.getElementById('raport') as HTMLElement;
  const token = new URLSearchParams(location.search).get('t') ?? '';
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) { kontener.dataset.stan = 'blad'; return; }
  // Pomiar może jeszcze trwać (np. po zerwanym połączeniu z postępem): czekamy do 3 minut.
  let r: Response | null = null;
  for (let i = 0; i < 60; i++) {
    r = await fetch(`/api/raport/${encodeURIComponent(token)}`).catch(() => null);
    if (!r || r.status !== 202) break;
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  if (!r || r.status !== 200) { kontener.dataset.stan = 'blad'; return; }
  const raport = (await r.json()) as Raport;
  document.title = `${raport.domena}: ${raport.wynik ?? '—'}/100 · Raport WebMeter`;

  const tresc = document.getElementById('raport-tresc') as HTMLElement;
  const data = new Date(raport.data).toLocaleString('pl-PL', { dateStyle: 'long', timeStyle: 'short' });
  const naglowek = el('header', 'naglowek', wskaznik(raport.wynik),
    el('div', undefined, el('p', 'kicker', 'Raport WebMeter'), el('h1', undefined, raport.domena), (() => { const m = el('p', 'meta', `Pomiar: ${data} · `); const a = el('a', undefined, `metodologia ${raport.wersja}`); a.href = '/jak-mierzymy'; m.append(a); return m; })(),
      raport.technologia?.length ? el('p', 'meta', `Wykryta technologia: ${raport.technologia.join(' · ')}`) : null));
  tresc.append(naglowek);
  tresc.append(akcje());
  for (const u of raport.uwagi) tresc.append(el('p', 'uwaga-ogolna', u));

  const paski = el('ul', 'paski');
  for (const k of raport.kategorie) {
    const a = el('a', undefined, el('span', undefined, k.nazwa), el('span', 'wart', k.wynik === null ? '—' : String(k.wynik)));
    a.href = `#kat-${k.kategoria}`;
    const track = el('span', 'track'); const fill = el('span', 'fill');
    fill.style.width = `${k.wynik ?? 0}%`; fill.style.background = kolor(k.wynik);
    track.append(fill); a.append(track);
    paski.append(el('li', undefined, a));
  }
  tresc.append(paski);
  for (const k of raport.kategorie) tresc.append(kategoria(k));

  const ponownie = el('a', undefined, 'Zmierz ponownie'); ponownie.href = '/';
  const usun = el('a', undefined, 'Usuń historię tej domeny'); usun.href = '/usun';
  tresc.append(el('div', 'stopka-raportu', el('span', undefined, 'Wyniki są automatyczne i orientacyjne.'), ponownie, usun));
  kontener.dataset.stan = 'ok';
}
start();
