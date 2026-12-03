import { przygotuj, token, reset } from './turnstile.ts';
import { el, sprawdzenie, type Spr } from './render.ts';

interface Wynik { domena: string; podsumowanie: string; stan: 'ok' | 'uwaga' | 'blad'; sprawdzenia: Spr[]; szczegoly?: Record<string, string>; tekst?: { tytul: string; zawartosc: string; plik: string } }

for (const box of document.querySelectorAll<HTMLElement>('.narz')) {
  const form = box.querySelector('form') as HTMLFormElement;
  const ts = box.querySelector('.ts') as HTMLElement;
  const blad = box.querySelector('.narz-blad') as HTMLElement;
  const wynik = box.querySelector('.narz-wynik') as HTMLElement;
  const przycisk = form.querySelector('button') as HTMLButtonElement;
  form.addEventListener('focusin', () => { przygotuj(ts); }, { once: true });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); blad.hidden = true;
    const domena = String(new FormData(form).get('domena') ?? '').trim();
    if (!domena) { blad.textContent = 'Podaj adres strony.'; blad.hidden = false; return; }
    przycisk.disabled = true; przycisk.textContent = 'Sprawdzam…';
    try {
      const t = await token(ts);
      if (!t) throw new Error('Potwierdź, że jesteś człowiekiem (pole Cloudflare powyżej).');
      const r = await fetch(`/api/narzedzie/${box.dataset.typ}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ domena, turnstile: t }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.blad ?? 'Nie udało się sprawdzić strony.');
      pokaz(j as Wynik);
    } catch (err) {
      blad.textContent = (err as Error).message; blad.hidden = false;
    } finally {
      przycisk.disabled = false; przycisk.textContent = przycisk.dataset.tekst ?? 'Sprawdź'; reset(ts);
    }
  });

  function pokaz(w: Wynik) {
    wynik.replaceChildren();
    wynik.append(el('p', `werdykt ${w.stan}`, w.podsumowanie, el('small', undefined, w.domena)));
    if (w.szczegoly) {
      const dl = el('dl');
      for (const [k, v] of Object.entries(w.szczegoly)) dl.append(el('dt', undefined, k), el('dd', undefined, v));
      wynik.append(dl);
    }
    wynik.append(el('ul', 'lista', ...w.sprawdzenia.map(sprawdzenie)));
    if (w.tekst) {
      const pole = el('textarea', 'mono'); pole.value = w.tekst.zawartosc; pole.rows = 14; pole.setAttribute('aria-label', w.tekst.tytul);
      const kopiuj = el('button', 'wtorny', 'Kopiuj'); kopiuj.type = 'button';
      kopiuj.addEventListener('click', async () => { await navigator.clipboard.writeText(pole.value).catch(() => pole.select()); kopiuj.textContent = 'Skopiowano'; });
      const pobierz = el('a', 'wtorny', `Pobierz ${w.tekst.plik}`);
      pobierz.href = URL.createObjectURL(new Blob([w.tekst.zawartosc], { type: 'text/plain;charset=utf-8' })); pobierz.download = w.tekst.plik;
      pole.addEventListener('input', () => { pobierz.href = URL.createObjectURL(new Blob([pole.value], { type: 'text/plain;charset=utf-8' })); });
      wynik.append(el('div', 'generator', el('h3', undefined, w.tekst.tytul), el('p', 'dowod', 'Możesz edytować tekst tutaj, a potem skopiować go albo pobrać jako plik.'), pole, el('div', 'akcje', kopiuj, pobierz)));
    }
    const a = el('a', undefined, 'Pełny audyt strony'); a.href = '/';
    wynik.append(el('div', 'cta', el('span', undefined, 'To tylko fragment. Pełny audyt sprawdza szybkość, SEO, widoczność w AI, bezpieczeństwo i dostępność.'), a));
    wynik.hidden = false;
    wynik.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
