// Znane podatności WordPressa, wtyczek i motywów: Wordfence Intelligence (Scanner Feed v3).
// Licencja: link do rekordu przy każdej podatności + nota o prawach Defiant (i MITRE dla CVE).
// Worker pobiera bazę raz na dobę w osobnym procesie (duży JSON) i zapisuje kompaktowy indeks w Postgresie.
import { fork } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { baza as pool } from './baza.ts';
import { porownaj } from './cms.ts';

/** [od, odWłącznie, do, doWłącznie, tytuł, link] */
export type Zakres = [string, boolean, string, boolean, string, string];
export interface Indeks { czas: string; wpisy: Record<string, Zakres[]>; prawa: string[] }
export interface Podatnosc { tytul: string; url: string }

let indeks: Indeks | undefined;
let wczytano = 0;

export const ZRODLO_PODATNOSCI = 'Dane o podatnościach: Wordfence Intelligence (wordfence.com/threat-intel).';

export async function migrujPodatnosci(): Promise<void> {
  await pool.query('CREATE TABLE IF NOT EXISTS podatnosci_indeks (id int PRIMARY KEY, czas timestamptz NOT NULL, dane jsonb NOT NULL)');
}

/** Wczytuje indeks z bazy (co najwyżej raz na godzinę). */
async function wczytaj(): Promise<void> {
  if (Date.now() - wczytano < 3600_000) return;
  wczytano = Date.now();
  try {
    const r = await pool.query<{ dane: Indeks }>('SELECT dane FROM podatnosci_indeks WHERE id = 1');
    if (r.rows[0]) indeks = r.rows[0].dane;
  } catch { /* bez indeksu: sprawdzenie podatności po prostu się nie pojawi */ }
}

export async function prawaPodatnosci(): Promise<string[]> { await wczytaj(); return indeks?.prawa ?? []; }

export function wZakresie(w: string, z: Zakres): boolean {
  const [od, odW, doo, doW] = z;
  const dolny = od === '*' || (odW ? porownaj(w, od) >= 0 : porownaj(w, od) > 0);
  const gorny = doo === '*' || (doW ? porownaj(w, doo) <= 0 : porownaj(w, doo) < 0);
  return dolny && gorny;
}

/** typ: core | plugin | theme. Zwraca undefined, gdy nie mamy bazy (wtedy nic nie twierdzimy). */
export async function znajdzPodatnosci(typ: 'core' | 'plugin' | 'theme', slug: string, wersja: string): Promise<Podatnosc[] | undefined> {
  await wczytaj();
  if (!indeks) return undefined;
  const wynik = new Map<string, Podatnosc>();
  for (const z of indeks.wpisy[`${typ}:${slug}`] ?? []) if (wZakresie(wersja, z)) wynik.set(z[5] || z[4], { tytul: z[4], url: z[5] });
  return [...wynik.values()];
}

export function mamyIndeks(): boolean { return !!indeks; }

/** Worker: odśwież teraz, jeśli indeks starszy niż doba, potem raz na dobę. */
export function startPodatnosci(): void {
  if (!process.env.WORDFENCE_API_KEY) { console.log('podatnosci: brak WORDFENCE_API_KEY, pomijam'); return; }
  const sprawdz = async () => {
    try {
      const r = await pool.query<{ czas: Date }>('SELECT czas FROM podatnosci_indeks WHERE id = 1');
      if (r.rows[0] && Date.now() - r.rows[0].czas.getTime() < 23 * 3600_000) return;
      await odswiez();
    } catch (e) { console.error('podatnosci:', (e as Error).message); }
  };
  sprawdz();
  setInterval(sprawdz, 3600_000).unref();
}

async function odswiez(): Promise<void> {
  const plik = '/tmp/wordfence-indeks.json';
  const skrypt = fileURLToPath(new URL('../podatnosci-pobierz.ts', import.meta.url));
  await new Promise<void>((ok, nie) => {
    const p = fork(skrypt, [plik], { execArgv: ['--max-old-space-size=900'], stdio: 'inherit' });
    p.on('exit', (kod) => (kod === 0 ? ok() : nie(new Error(`pobieranie zakończone kodem ${kod}`))));
  });
  const dane = await readFile(plik, 'utf8');
  await pool.query('INSERT INTO podatnosci_indeks (id, czas, dane) VALUES (1, now(), $1::jsonb) ON CONFLICT (id) DO UPDATE SET czas = now(), dane = EXCLUDED.dane', [dane]);
  await rm(plik, { force: true });
  wczytano = 0;
  console.log(`podatnosci: indeks odświeżony (${Math.round(dane.length / 1024)} KB)`);
}
