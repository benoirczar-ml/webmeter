// Jeden przebieg Chromium na skan: trackery przed zgodą, ciasteczka, waga strony, dostępność (axe).
// Każde żądanie przeglądarki przechodzi przez sprawdzenie adresu (SSRF) jak w siec.ts.
import { chromium, type Browser } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { ipDozwolone, USER_AGENT } from './siec.ts';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const AXE_PL = readFileSync(require.resolve('axe-core/locales/pl.json'), 'utf8');

export interface WynikAxe { id: string; impact: string | null; opis: string; pomoc: string; wezly: number }
export interface WynikPrzegladarki {
  blad?: string;
  zadania: { url: string; typ: string }[];
  ciasteczka: { nazwa: string; domena: string }[];
  bajty: number;
  liczbaZadan: number;
  axe?: { naruszenia: WynikAxe[]; zaliczone: string[] };
}

let przegladarka: Browser | null = null;
export async function uruchomPrzegladarke(): Promise<Browser> {
  if (przegladarka?.isConnected()) return przegladarka;
  przegladarka = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--disable-dev-shm-usage', '--no-first-run', '--disable-background-networking', '--disable-component-update'],
  });
  return przegladarka;
}
export async function zamknijPrzegladarke(): Promise<void> { await przegladarka?.close(); przegladarka = null; }

const pamiecDns = new Map<string, Promise<boolean>>();
function hostDozwolony(host: string): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, '');
  if (isIP(h)) return Promise.resolve(ipDozwolone(h));
  if (!pamiecDns.has(h)) {
    pamiecDns.set(h, dns.lookup(h, { all: true }).then((a) => a.length > 0 && a.every((x) => ipDozwolone(x.address))).catch(() => false));
    setTimeout(() => pamiecDns.delete(h), 60_000);
  }
  return pamiecDns.get(h)!;
}

export async function przebiegPrzegladarki(url: string, czasMs = 30_000): Promise<WynikPrzegladarki> {
  const wynik: WynikPrzegladarki = { zadania: [], ciasteczka: [], bajty: 0, liczbaZadan: 0 };
  const b = await uruchomPrzegladarke();
  const ctx = await b.newContext({
    userAgent: USER_AGENT, locale: 'pl-PL', bypassCSP: true, serviceWorkers: 'block',
    viewport: { width: 1366, height: 900 }, javaScriptEnabled: true,
  });
  const zegar = setTimeout(() => ctx.close().catch(() => {}), czasMs + 5_000);
  try {
    const page = await ctx.newPage();
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      const portOk = !u.port || u.port === '80' || u.port === '443';
      if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !portOk || !(await hostDozwolony(u.hostname))) return route.abort('blockedbyclient');
      return route.continue();
    });
    page.on('request', (r) => { wynik.liczbaZadan++; wynik.zadania.push({ url: r.url(), typ: r.resourceType() }); });
    page.on('requestfinished', async (r) => { try { const s = await r.sizes(); wynik.bajty += s.responseBodySize + s.responseHeadersSize; } catch { /* pomijamy */ } });

    await page.goto(url, { waitUntil: 'load', timeout: czasMs });
    // Chwila na skrypty uruchamiane po załadowaniu (menedżery tagów, piksele). Niczego nie klikamy: to stan „przed zgodą”.
    await page.waitForTimeout(4_000);
    wynik.ciasteczka = (await ctx.cookies()).map((c) => ({ nazwa: c.name, domena: c.domain }));

    const axe = await page.evaluate(async ([zrodlo, locale]) => {
      // eslint-disable-next-line no-new-func
      new Function(zrodlo)();
      const a = (window as unknown as { axe: any }).axe;
      a.configure({ locale: JSON.parse(locale) });
      const r = await a.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
      return {
        naruszenia: r.violations.map((v: any) => ({ id: v.id, impact: v.impact, opis: v.description, pomoc: v.help, wezly: v.nodes.length })),
        zaliczone: r.passes.map((p: any) => p.id),
      };
    }, [AXE, AXE_PL] as const);
    wynik.axe = axe;
  } catch (e) {
    wynik.blad = (e as Error).message.split('\n')[0];
  } finally {
    clearTimeout(zegar);
    await ctx.close().catch(() => {});
  }
  return wynik;
}
