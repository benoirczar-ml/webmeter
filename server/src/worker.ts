import { PgBoss } from 'pg-boss';
import { baza, migruj, sprzataj } from './core/baza.ts';
import { migrujPodatnosci, startPodatnosci } from './core/podatnosci.ts';
import { raportSeo } from './raport-seo.ts';
import { skanuj } from './skan.ts';
import { zamknijPrzegladarke } from './core/przegladarka.ts';
import { wyslijOczekujace } from './core/wysylka.ts';

const ROWNOLEGLE = Number(process.env.CONCURRENCY ?? 1);
const boss = new PgBoss({ connectionString: process.env.DATABASE_URL });
boss.on('error', (e) => console.error('pg-boss', e.message));

await migruj();
await migrujPodatnosci();
startPodatnosci();
await boss.start();
for (const q of ['skan', 'sprzatanie', 'raport-seo']) await boss.createQueue(q).catch(() => {});

await boss.work<{ skanId: string }>('skan', { batchSize: 1, localConcurrency: ROWNOLEGLE }, async ([job]) => {
  const { skanId } = job.data;
  const s = (await baza.query(`UPDATE skany SET status = 'trwa', etap = 'start' WHERE id = $1 AND status IN ('kolejka','trwa') RETURNING domena`, [skanId])).rows[0];
  if (!s) return;
  const t0 = Date.now();
  try {
    const raport = await skanuj(s.domena, (etap) => { baza.query(`UPDATE skany SET etap = $2 WHERE id = $1 AND status = 'trwa'`, [skanId, etap]).catch(() => {}); });
    await baza.query(`UPDATE skany SET status = 'gotowy', etap = NULL, wynik = $2, raport = $3, wersja = $4, zakonczono = now() WHERE id = $1`,
      [skanId, raport.wynik, JSON.stringify(raport), raport.wersja]);
    console.log(`skan ${s.domena}: ${raport.wynik ?? '—'}/100 w ${Date.now() - t0} ms`);
  } catch (e) {
    await baza.query(`UPDATE skany SET status = 'blad', etap = NULL, blad = $2, zakonczono = now() WHERE id = $1`, [skanId, (e as Error).message.slice(0, 300)]);
    console.error(`skan ${s.domena} nieudany:`, (e as Error).message);
  }
  await wyslijOczekujace(skanId);
});

await boss.schedule('sprzatanie', '17 3 * * *');
// Raport SEO co poniedziałek rano (czas polski), mailem do administratora (src/raport-seo.ts).
await boss.work('raport-seo', async () => { await raportSeo(true); console.log('raport SEO wysłany'); });
await boss.schedule('raport-seo', '13 7 * * 1', null, { tz: 'Europe/Warsaw' });
await boss.work('sprzatanie', async () => { console.log(`sprzątanie: usunięto ${await sprzataj()} starych zleceń`); });
console.log(`worker gotowy, skany równolegle: ${ROWNOLEGLE}`);

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await boss.stop(); await zamknijPrzegladarke(); await baza.end(); process.exit(0); });
