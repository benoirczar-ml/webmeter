// Podgląd statystyk: docker compose exec -T worker node src/statystyki.ts [dni]
import { baza } from './core/baza.ts';
const dni = Number(process.argv[2] ?? 28);
const q = (sql: string) => baza.query(sql, [dni]).then((r) => r.rows);
console.log(`Ostatnie ${dni} dni\n`);
console.log('Dzień po dniu:'); console.table(await q(`SELECT dzien::text, sum(n)::int AS wejscia FROM statystyki WHERE dzien > current_date - $1::int GROUP BY dzien ORDER BY dzien DESC`));
console.log('Podstrony:'); console.table(await q(`SELECT sciezka, sum(n)::int AS wejscia FROM statystyki WHERE dzien > current_date - $1::int GROUP BY sciezka ORDER BY 2 DESC LIMIT 30`));
console.log('Źródła:'); console.table(await q(`SELECT zrodlo, sum(n)::int AS wejscia FROM statystyki WHERE dzien > current_date - $1::int GROUP BY zrodlo ORDER BY 2 DESC LIMIT 30`));
await baza.end();
