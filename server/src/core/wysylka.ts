import { baza } from './baza.ts';
import { wyslijRaport, wyslijBlad } from './mail.ts';

/**
 * Wysyła maile do zleceń skanu, które jeszcze ich nie dostały. Każde zlecenie jest „zajmowane”
 * atomowo (UPDATE … WHERE wyslano IS NULL), więc API i worker nie wyślą tego samego dwa razy.
 */
export async function wyslijOczekujace(skanId: string): Promise<void> {
  const s = (await baza.query(`SELECT domena, status, wynik, blad FROM skany WHERE id = $1`, [skanId])).rows[0];
  if (!s || (s.status !== 'gotowy' && s.status !== 'blad')) return;
  const { rows } = await baza.query(
    `UPDATE zlecenia SET wyslano = now() WHERE skan_id = $1 AND wyslano IS NULL AND email IS NOT NULL RETURNING id, email, token, (SELECT g.token FROM zgody g WHERE g.email = zlecenia.email) AS wypisz`, [skanId]);
  for (const z of rows) {
    try {
      if (s.status === 'gotowy') await wyslijRaport(z.email, s.domena, s.wynik, z.token, z.wypisz);
      else await wyslijBlad(z.email, s.domena, s.blad ?? 'nieznany błąd', z.wypisz);
    } catch (e) {
      console.error('wysyłka nieudana', z.id, (e as Error).message);
      await baza.query(`UPDATE zlecenia SET wyslano = NULL WHERE id = $1`, [z.id]);
    }
  }
}
