// Strony mają (do startu) meta noindex; robots.txt nie blokuje, bo zablokowany robot nie zobaczyłby noindex.
export const GET = () => new Response('User-agent: *\nAllow: /\nDisallow: /raport\nDisallow: /api/\n\nSitemap: https://webmeter.pl/sitemap.xml\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
