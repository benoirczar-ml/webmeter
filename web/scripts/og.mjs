// Generuje obrazki do udostępnień (og:image 1200×630) dla każdej publicznej strony.
// Uruchom po zmianie tytułów: node scripts/og.mjs (wymaga google-chrome i ImageMagick). Wynik: public/og/*.png (w repo).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const STRONY = [
  ['strona-glowna', 'Bezpłatny audyt strony', 'Szybkość, SEO, widoczność w AI, bezpieczeństwo, dostępność i sklep. Wynik w minutę.'],
  ['narzedzia', 'Darmowe narzędzia', 'Szybkie sprawdzenia stron, bez rejestracji i bez maila.'],
  ['test-szybkosci-strony', 'Test szybkości strony', 'Lighthouse na telefonie, Core Web Vitals i czas odpowiedzi serwera.'],
  ['sprawdz-ssl', 'Sprawdź certyfikat SSL', 'Ważność, wystawca, TLS, wymuszone HTTPS i HSTS.'],
  ['czy-strona-jest-bezpieczna', 'Czy strona jest bezpieczna?', 'Lista ostrzeżeń CERT Polska, wiek domeny i szyfrowane połączenie.'],
  ['czy-sklep-internetowy-jest-wiarygodny', 'Czy sklep jest wiarygodny?', 'CERT Polska, NIP w wykazie VAT, regulamin, zwroty i kontakt.'],
  ['sprawdz-wordpress', 'Sprawdź WordPressa', 'Wersja, wtyczki, znane podatności i PHP.'],
  ['sprawdz-dmarc-spf', 'Sprawdź DMARC i SPF', 'Czy ktoś może wysłać maila, podszywając się pod Twoją domenę.'],
  ['naglowki-bezpieczenstwa', 'Nagłówki bezpieczeństwa', 'HSTS, CSP, X-Frame-Options, Referrer-Policy.'],
  ['roboty-ai-robots-txt', 'Roboty AI w robots.txt', 'Czy ChatGPT, Perplexity i Claude mogą cytować Twoją stronę.'],
  ['llms-txt', 'llms.txt: tester i generator', 'Sprawdź plik i wygeneruj szkic z mapy strony.'],
  ['jak-mierzymy', 'Jak mierzymy', 'Każde sprawdzenie z wagą, progami i źródłem danych.'],
  ['o-webmeter', 'Kto za tym stoi', 'Bez reklam, bez śledzenia, z jawną metodologią.'],
  ['zgodnosc-z-przepisami', 'Zgodność z przepisami', 'Które przepisy nas dotyczą, a które nie, i dlaczego.'],
];

const web = resolve(import.meta.dirname, '..');
const fonty = join(web, 'node_modules/@fontsource-variable');
const out = join(web, 'public/og');
mkdirSync(out, { recursive: true });
const tmp = join(tmpdir(), 'webmeter-og');
mkdirSync(tmp, { recursive: true });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ff = (rodzina, plik, waga, zakres) => `@font-face{font-family:${rodzina};src:url(file://${fonty}/${plik}) format('woff2');font-weight:${waga}${zakres ? `;unicode-range:${zakres}` : ''}}`;

for (const [slug, tytul, podtytul] of STRONY) {
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><style>
${ff('SG', 'space-grotesk/files/space-grotesk-latin-wght-normal.woff2', '300 700')}
${ff('SG', 'space-grotesk/files/space-grotesk-latin-ext-wght-normal.woff2', '300 700', 'U+0100-02BA')}
${ff('IN', 'inter/files/inter-latin-wght-normal.woff2', '100 900')}
${ff('IN', 'inter/files/inter-latin-ext-wght-normal.woff2', '100 900', 'U+0100-02BA')}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#0B0F14;color:#E8EDF2;font-family:IN;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden}
.logo{display:flex;align-items:center;gap:16px;font:700 40px SG;letter-spacing:-.02em;color:#fff}
h1{font:700 80px/1.05 SG;letter-spacing:-.03em;color:#fff;max-width:900px}
p{font:400 34px/1.35 IN;color:#A7B1BD;max-width:780px;margin-top:24px}
.stopka{font:600 26px IN;color:#3DDC97}
.luk{position:absolute;right:-230px;bottom:-230px;z-index:0}
body>div{position:relative;z-index:1}
</style></head><body>
<div class="logo"><svg width="48" height="48" viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" fill="none" stroke="#2A3441" stroke-width="3"/><path d="M14 3a11 11 0 0 1 10.5 14" fill="none" stroke="#3DDC97" stroke-width="3" stroke-linecap="round"/></svg>WebMeter</div>
<div><h1>${esc(tytul)}</h1><p>${esc(podtytul)}</p></div>
<div class="stopka">webmeter.pl</div>
<svg class="luk" width="520" height="520" viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" fill="none" stroke="#161D26" stroke-width="2.2"/><path d="M14 3a11 11 0 0 1 10.5 14" fill="none" stroke="#1E3A2E" stroke-width="2.2" stroke-linecap="round"/></svg>
</body></html>`;
  const plikHtml = join(tmp, `${slug}.html`);
  writeFileSync(plikHtml, html);
  const png = join(out, `${slug}.png`);
  execFileSync('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--virtual-time-budget=3000',
    '--window-size=1200,630', `--screenshot=${png}`, `file://${plikHtml}`], { stdio: 'ignore' });
  execFileSync('convert', [png, '-strip', '-colors', '96', `PNG8:${png}`]);
  console.log('og:', slug);
}
rmSync(tmp, { recursive: true, force: true });
