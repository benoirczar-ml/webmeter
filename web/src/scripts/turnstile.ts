// Cloudflare Turnstile ładowany dopiero przy pierwszej interakcji z formularzem (lżejsza strona, brak przesunięć układu).
type TS = { render: (el: HTMLElement, o: object) => string; getResponse: (id: string) => string | undefined; reset: (id: string) => void };
const okno = window as unknown as { turnstile?: TS; onTs?: () => void };
let ladowanie: Promise<void> | null = null;
const widgety = new Map<HTMLElement, string>();

function zaladuj(): Promise<void> {
  if (ladowanie) return ladowanie;
  ladowanie = new Promise((ok) => {
    okno.onTs = () => ok();
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTs';
    sc.async = true; document.head.append(sc);
  });
  return ladowanie;
}

export async function przygotuj(box: HTMLElement): Promise<void> {
  await zaladuj();
  if (!widgety.has(box)) widgety.set(box, okno.turnstile!.render(box, { sitekey: box.dataset.sitekey, theme: 'dark', language: 'pl', size: 'flexible' }));
}
/** Token weryfikacji; czeka do 5 s, bo weryfikacja zwykle przechodzi sama. */
export async function token(box: HTMLElement): Promise<string | undefined> {
  await przygotuj(box);
  const id = widgety.get(box)!;
  for (let i = 0; i < 20; i++) { const t = okno.turnstile!.getResponse(id); if (t) return t; await new Promise((r) => setTimeout(r, 250)); }
  return undefined;
}
export function reset(box: HTMLElement): void { const id = widgety.get(box); if (id) okno.turnstile!.reset(id); }
