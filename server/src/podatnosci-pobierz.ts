// Proces potomny: pobiera Scanner Feed Wordfence (v3) i zapisuje kompaktowy indeks do pliku z argv[2].
// Osobny proces, bo pełny JSON jest duży; po zakończeniu pamięć wraca do systemu.
import { writeFile, rename } from 'node:fs/promises';
import type { Indeks, Zakres } from './core/podatnosci.ts';

interface Wersje { from_version: string; from_inclusive: boolean; to_version: string; to_inclusive: boolean }
interface Rekord {
  title: string; informational?: boolean; references?: string[];
  software: { type: string; slug: string; affected_versions: Record<string, Wersje> }[];
  copyrights?: Record<string, { notice?: string } | string> | null;
}

const plik = process.argv[2];
const klucz = process.env.WORDFENCE_API_KEY;
if (!plik || !klucz) process.exit(2);

const r = await fetch('https://www.wordfence.com/api/intelligence/v3/vulnerabilities/scanner', {
  headers: { authorization: `Bearer ${klucz}`, 'user-agent': 'WebMeterBot/1.0 (+https://webmeter.pl/bot)' },
  signal: AbortSignal.timeout(300_000),
});
if (!r.ok) { console.error(`podatnosci: HTTP ${r.status}`); process.exit(1); }
const feed = (await r.json()) as Record<string, Rekord>;

const wpisy: Record<string, Zakres[]> = {};
const prawa = new Set<string>();
for (const v of Object.values(feed)) {
  if (v.informational) continue;
  const link = v.references?.find((u) => u.includes('wordfence.com')) ?? v.references?.[0] ?? '';
  for (const s of v.software ?? []) {
    if (!['core', 'plugin', 'theme'].includes(s.type)) continue;
    const klucz = `${s.type}:${s.slug}`;
    for (const z of Object.values(s.affected_versions ?? {})) {
      (wpisy[klucz] ??= []).push([z.from_version, z.from_inclusive, z.to_version, z.to_inclusive, v.title, link]);
    }
  }
  for (const c of Object.values(v.copyrights ?? {})) if (typeof c === 'object' && c?.notice) prawa.add(c.notice);
}

const indeks: Indeks = { czas: new Date().toISOString(), wpisy, prawa: [...prawa].sort() };
await writeFile(plik + '.tmp', JSON.stringify(indeks));
await rename(plik + '.tmp', plik);
console.log(`podatnosci: ${Object.keys(feed).length} rekordów, ${Object.keys(wpisy).length} programów`);
