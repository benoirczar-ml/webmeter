import pg from 'pg';

export const baza = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

/** Schemat tworzony przy starcie (idempotentnie). Zmiany schematu: kolejne bloki IF NOT EXISTS / ALTER. */
export async function migruj(): Promise<void> {
  await baza.query(`
    CREATE TABLE IF NOT EXISTS skany (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      domena text NOT NULL,
      status text NOT NULL DEFAULT 'kolejka' CHECK (status IN ('kolejka','trwa','gotowy','blad')),
      etap text,
      wynik int,
      raport jsonb,
      wersja text,
      blad text,
      utworzono timestamptz NOT NULL DEFAULT now(),
      zakonczono timestamptz
    );
    CREATE INDEX IF NOT EXISTS skany_domena ON skany (domena, utworzono DESC);

    -- Zlecenie = jedna osoba prosząca o raport. Ten sam skan może mieć wiele zleceń (cache 24 h).
    CREATE TABLE IF NOT EXISTS zlecenia (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      skan_id uuid NOT NULL REFERENCES skany(id) ON DELETE CASCADE,
      token text NOT NULL UNIQUE,
      email text,
      ip_skrot text NOT NULL,
      regulamin_wersja text NOT NULL,
      zgoda_marketing boolean NOT NULL DEFAULT false,
      zgoda_tresc text,
      zgoda_ip text,
      utworzono timestamptz NOT NULL DEFAULT now(),
      wyslano timestamptz,
      otwarto timestamptz
    );
    CREATE INDEX IF NOT EXISTS zlecenia_email ON zlecenia (email, utworzono);
    CREATE INDEX IF NOT EXISTS zlecenia_ip ON zlecenia (ip_skrot, utworzono);
    CREATE INDEX IF NOT EXISTS zlecenia_skan ON zlecenia (skan_id);

    -- Zgody marketingowe osobno: usunięcie historii domeny (kaskada skany → zlecenia) nie może ich kasować.
    CREATE TABLE IF NOT EXISTS zgody (
      email text PRIMARY KEY,
      tresc text NOT NULL,
      ip text,
      token text NOT NULL UNIQUE,
      utworzono timestamptz NOT NULL DEFAULT now()
    );
    -- Domeny, których właściciele poprosili o wyłączenie z badań (art. 21 RODO / prośba właściciela).
    CREATE TABLE IF NOT EXISTS wykluczenia (
      domena text PRIMARY KEY,
      utworzono timestamptz NOT NULL DEFAULT now(),
      uwaga text
    );
    ALTER TABLE zlecenia ALTER COLUMN ip_skrot DROP NOT NULL;
    -- Anonimowe statystyki: tylko zbiorcze liczby (dzień, podstrona, domena źródła). Bez IP, UA i identyfikatorów.
    CREATE TABLE IF NOT EXISTS statystyki (
      dzien date NOT NULL,
      sciezka text NOT NULL,
      zrodlo text NOT NULL,
      n int NOT NULL DEFAULT 0,
      PRIMARY KEY (dzien, sciezka, zrodlo)
    );
  `);
  // Jednorazowo: przenieś zgody ze starych zleceń do tabeli zgody i wyczyść je w zleceniach.
  await baza.query(`
    INSERT INTO zgody (email, tresc, ip, token, utworzono)
    SELECT DISTINCT ON (email) email, zgoda_tresc, zgoda_ip, md5(random()::text || clock_timestamp()::text || email), utworzono
      FROM zlecenia WHERE zgoda_marketing AND email IS NOT NULL ORDER BY email, utworzono DESC
    ON CONFLICT (email) DO NOTHING;
    UPDATE zlecenia SET zgoda_marketing = false, zgoda_tresc = NULL, zgoda_ip = NULL WHERE zgoda_marketing;
  `);
}

/** Przechowywanie (polityka prywatności, docs/ZGODNOSC.md):
 *  - zlecenia (e-mail + link do raportu): 30 dni,
 *  - skrót IP w zleceniu: 2 dni (sól i tak zmienia się codziennie i nie jest zapisywana),
 *  - wyniki skanów: 12 miesięcy,
 *  - zgody marketingowe: do wycofania (osobna tabela). */
export async function sprzataj(): Promise<number> {
  const a = await baza.query(`DELETE FROM zlecenia WHERE utworzono < now() - interval '30 days'`);
  await baza.query(`UPDATE zlecenia SET ip_skrot = NULL WHERE ip_skrot IS NOT NULL AND utworzono < now() - interval '2 days'`);
  const b = await baza.query(`DELETE FROM skany WHERE utworzono < now() - interval '12 months'`);
  await baza.query(`DELETE FROM statystyki WHERE dzien < now() - interval '25 months'`);
  return (a.rowCount ?? 0) + (b.rowCount ?? 0);
}

/** Czy właściciel poprosił o wyłączenie domeny (sprawdzamy też domenę nadrzędną). */
export async function wykluczona(domena: string): Promise<boolean> {
  const czesci = domena.split('.');
  const kandydaci = czesci.map((_, i) => czesci.slice(i).join('.')).filter((d) => d.includes('.'));
  const r = await baza.query(`SELECT 1 FROM wykluczenia WHERE domena = ANY($1) LIMIT 1`, [kandydaci]);
  return (r.rowCount ?? 0) > 0;
}
