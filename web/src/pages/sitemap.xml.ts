const strony = ['/', '/narzedzia', '/jak-mierzymy', '/o-webmeter', '/test-szybkosci-strony', '/sprawdz-ssl', '/czy-strona-jest-bezpieczna', '/sprawdz-wordpress', '/czy-sklep-internetowy-jest-wiarygodny', '/sprawdz-dmarc-spf', '/naglowki-bezpieczenstwa', '/roboty-ai-robots-txt', '/llms-txt', '/regulamin', '/polityka-prywatnosci', '/zgodnosc-z-przepisami', '/bot'];
// Data ostatniej istotnej zmiany treści (ręcznie, przy większych zmianach).
const ZMIANA = '2026-12-03';
export const GET = () => new Response(
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${strony.map((s) => `  <url><loc>https://webmeter.pl${s}</loc><lastmod>${ZMIANA}</lastmod></url>`).join('\n')}\n</urlset>\n`,
  { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
