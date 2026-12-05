// Generuje obrazki do udostępnień (og:image 1200×630) dla każdej publicznej strony.
// Uruchom po zmianie tytułów: node scripts/og.mjs (wymaga google-chrome i ImageMagick). Wynik: public/og/*.png (w repo).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const STRONY = [
  ['strona-glowna', 'Bezpłatny audyt strony', 'Szybkość, SEO, widoczność w AI, bezpieczeństwo, dostępność i sklep. Wynik w minutę.', 'Wynik w minutę, bez rejestracji'],
  ['narzedzia', 'Darmowe narzędzia', 'Szybkie sprawdzenia stron, bez rejestracji i bez maila.', 'Bez rejestracji i bez maila'],
  ['test-szybkosci-strony', 'Test szybkości strony', 'Lighthouse na telefonie, Core Web Vitals i czas odpowiedzi serwera.', 'Lighthouse i Core Web Vitals'],
  ['sprawdz-ssl', 'Sprawdź certyfikat SSL', 'Ważność, wystawca, TLS, wymuszone HTTPS i HSTS.', 'Ważność, TLS, HTTPS i HSTS'],
  ['czy-strona-jest-bezpieczna', 'Czy strona jest bezpieczna?', 'Lista ostrzeżeń CERT Polska, wiek domeny i szyfrowane połączenie.', 'CERT Polska, wiek domeny, SSL'],
  ['czy-sklep-internetowy-jest-wiarygodny', 'Czy sklep jest wiarygodny?', 'CERT Polska, NIP w wykazie VAT, regulamin, zwroty i kontakt.', 'CERT Polska, NIP, regulamin, zwroty'],
  ['sprawdz-wordpress', 'Sprawdź WordPressa', 'Wersja, wtyczki, znane podatności i PHP.', 'Wersja, wtyczki i podatności'],
  ['sprawdz-dmarc-spf', 'Sprawdź DMARC i SPF', 'Czy ktoś może wysłać maila, podszywając się pod Twoją domenę.', 'Ochrona poczty przed podszywaniem'],
  ['naglowki-bezpieczenstwa', 'Nagłówki bezpieczeństwa', 'HSTS, CSP, X-Frame-Options, Referrer-Policy.', 'HSTS, CSP, X-Frame-Options'],
  ['roboty-ai-robots-txt', 'Roboty AI w robots.txt', 'Czy ChatGPT, Perplexity i Claude mogą cytować Twoją stronę.', 'Czy ChatGPT widzi Twoją stronę'],
  ['llms-txt', 'llms.txt: tester i generator', 'Sprawdź plik i wygeneruj szkic z mapy strony.', 'Sprawdź plik i wygeneruj szkic'],
  ['jak-mierzymy', 'Jak mierzymy', 'Każde sprawdzenie z wagą, progami i źródłem danych.', 'Każde sprawdzenie z wagą i progiem'],
  ['o-webmeter', 'Kto za tym stoi', 'Bez reklam, bez śledzenia, z jawną metodologią.', 'Bez reklam i bez śledzenia'],
  ['zgodnosc-z-przepisami', 'Zgodność z przepisami', 'Które przepisy nas dotyczą, a które nie, i dlaczego.', 'Które przepisy nas dotyczą'],
];

const web = resolve(import.meta.dirname, '..');
const fonty = join(web, 'node_modules/@fontsource-variable');
const out = join(web, 'public/og');
mkdirSync(out, { recursive: true });
const tmp = join(tmpdir(), 'webmeter-og');
mkdirSync(tmp, { recursive: true });
// Polska typografia: jednoliterowe spójniki i przyimki nie zostają na końcu wiersza.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/ ([aiouwzAIOUWZ]) /g, ' $1\u00a0');
const ff = (rodzina, plik, waga, zakres) => `@font-face{font-family:${rodzina};src:url(file://${fonty}/${plik}) format('woff2');font-weight:${waga}${zakres ? `;unicode-range:${zakres}` : ''}}`;

const tylko = process.argv[2];
for (const [slug, tytul, podtytul, krotkiWlasny] of STRONY) {
  if (tylko && slug !== tylko) continue;
  const krotki = krotkiWlasny ?? (podtytul.length <= 44 ? podtytul : null);
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><style>
${ff('SG', 'space-grotesk/files/space-grotesk-latin-wght-normal.woff2', '300 700')}
${ff('SG', 'space-grotesk/files/space-grotesk-latin-ext-wght-normal.woff2', '300 700', 'U+0100-02BA')}
${ff('IN', 'inter/files/inter-latin-wght-normal.woff2', '100 900')}
${ff('IN', 'inter/files/inter-latin-ext-wght-normal.woff2', '100 900', 'U+0100-02BA')}
*{margin:0;box-sizing:border-box}
/* Wszystko w środkowym kwadracie 630×630: Facebook w komentarzach i na telefonie przycina podgląd do kwadratu ze środka. */
body{width:1200px;height:630px;background:#0B0F14;color:#E8EDF2;font-family:IN;display:flex;align-items:center;justify-content:center;overflow:hidden;
  background-image:radial-gradient(circle at 50% 42%, #10221A 0, #0B0F14 62%)}
.srodek{width:600px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:24px}
.znak{width:170px;height:170px}
h1{font:700 74px/1.05 SG;letter-spacing:-.03em;color:#fff}
p{font:500 28px/1.3 IN;color:#A7B1BD}
.stopka{font:700 30px SG;color:#3DDC97;letter-spacing:-.01em}
</style></head><body>
<div class="srodek">
<svg class="znak" viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" fill="none" stroke="#1C242E" stroke-width="2.6"/><path d="M14 3a11 11 0 1 1 -10.46 7.6" fill="none" stroke="#3DDC97" stroke-width="2.6" stroke-linecap="round"/></svg>
<h1>${esc(tytul)}</h1>
<p>${esc(krotki ?? '')}</p>
<div class="stopka">webmeter.pl</div>
</div>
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
