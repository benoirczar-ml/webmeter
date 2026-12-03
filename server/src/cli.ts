// Użycie: node src/cli.ts <domena> [--json]
import { normalizujDomene } from './core/adres.ts';
import { skanuj } from './skan.ts';

const arg = process.argv[2];
if (!arg) { console.error('Użycie: node src/cli.ts <domena> [--json]'); process.exit(2); }
const domena = normalizujDomene(arg);
const t0 = performance.now();
const r = await skanuj(domena, (e) => process.stderr.write(`· ${e}\n`));
await (await import('./core/przegladarka.ts')).zamknijPrzegladarke();
if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
const znak = { ok: '✓', uwaga: '!', blad: '✗', nd: '–' } as const;
console.log(`\n${r.domena}  wynik: ${r.wynik ?? '—'}/100  (${Math.round(performance.now() - t0)} ms, metodologia ${r.wersja})`);
for (const u of r.uwagi) console.log(`UWAGA: ${u}`);
for (const kat of r.kategorie) {
  console.log(`\n${kat.nazwa}: ${kat.wynik ?? 'nie dotyczy / brak danych'}`);
  const ok = kat.sprawdzenia.filter((s) => s.kategoria === 'dostepnosc' && s.stan === 'ok').length;
  if (ok) console.log(`  ✓ zaliczone reguły WCAG: ${ok}`);
  for (const s of kat.sprawdzenia.filter((x) => !(x.kategoria === 'dostepnosc' && x.stan === 'ok'))) console.log(`  ${znak[s.stan]} ${s.tytul}${s.dowod ? ` — ${s.dowod}` : ''}`);
}
