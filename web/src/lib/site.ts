// Jedno źródło prawdy o serwisie i administratorze (regulamin, polityka, stopka, dane strukturalne).
export const site = {
  nazwa: 'WebMeter',
  url: 'https://webmeter.pl',
  administrator: 'Jarosław Kata',
  email: 'kontakt@webmeter.pl',
  turnstileSiteKey: '0x4AAAAAAGdOPR6kvOVJOZ8B',
  regulaminWersja: '2026-12-04',
  // Strony są w Google od 2026-12-03 (dzień 0 pomiaru SEO, docs/SEO.md). true = noindex na całym serwisie.
  noindex: false,
} as const;
