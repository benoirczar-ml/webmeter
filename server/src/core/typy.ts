export type Stan = 'ok' | 'uwaga' | 'blad' | 'nd';
export type Kategoria = 'szybkosc_seo' | 'ai' | 'bezpieczenstwo' | 'lokalne' | 'dostepnosc' | 'sklep';

export const NAZWY_KATEGORII: Record<Kategoria, string> = {
  szybkosc_seo: 'Szybkość i SEO',
  ai: 'AI SEO',
  bezpieczenstwo: 'Bezpieczeństwo',
  lokalne: 'Widoczność lokalna',
  dostepnosc: 'Dostępność',
  sklep: 'Sklep internetowy',
};

/** Jedno sprawdzenie w raporcie. `dowod` mówi, co zobaczyliśmy; `naprawa`, co zrobić. */
export interface Sprawdzenie {
  id: string;
  kategoria: Kategoria;
  tytul: string;
  stan: Stan;
  waga: number;
  dowod?: string;
  naprawa?: string;
  /** Nagłówek przed `naprawa`; domyślnie „Jak naprawić”. Np. „Co robić” w poradach dla odwiedzających. */
  etykieta?: string;
  /** Linki do źródeł (np. rekordy podatności). Tylko https. */
  linki?: { tekst: string; url: string }[];
}

export interface Odpowiedz {
  url: string;
  status: number;
  naglowki: Record<string, string>;
  cialo: string;
  bajty: number;
  obcieto: boolean;
  msDoNaglowkow: number;
  przekierowania: string[];
}

export interface Certyfikat {
  wazny: boolean;
  blad?: string;
  wystawca?: string;
  wygasa?: string;
  dniDoKonca?: number;
  protokol?: string;
  nazwy?: string[];
}

import type { WynikPrzegladarki } from './przegladarka.ts';
import type { WynikPsi } from './psi.ts';
import type { DaneCms } from './cms.ts';
import type { DaneSklepu } from './sklep.ts';

export interface Kontekst {
  domena: string;
  start: string;
  strona?: Odpowiedz;
  bladStrony?: string;
  httpPrzekierowujeNaHttps?: boolean;
  certyfikat?: Certyfikat;
  dns: { mx: string[]; txt: string[]; dmarc: string[]; caa: string[] };
  robots?: Odpowiedz;
  llms?: Odpowiedz;
  sitemap?: { url: string; znaleziona: boolean };
  przegladarka?: WynikPrzegladarki;
  psi?: WynikPsi;
  cms?: DaneCms;
  sklep?: DaneSklepu;
}

/** Moduł: czysta funkcja na zebranym kontekście (i opcjonalnie wynikach przeglądarki). */
export type Modul = (k: Kontekst, $: import('cheerio').CheerioAPI | null) => Sprawdzenie[];
