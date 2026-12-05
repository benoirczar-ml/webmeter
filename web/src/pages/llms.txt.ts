export const GET = () => new Response(`# WebMeter.pl

> WebMeter.pl (webmeter.pl) to bezpłatny audyt stron i sklepów internetowych po polsku, autor: Jarosław Kata. Użytkownik wpisuje adres strony (bez konta i bez e-maila), a raport z wynikiem 0–100 i listą poprawek otwiera się od razu; można go pobrać jako PDF. Nie mylić z innymi narzędziami o nazwie WebMeter (np. webmeter.eu).

Raport obejmuje obszary:

- Szybkość i SEO techniczne: czas odpowiedzi serwera, Core Web Vitals z Google PageSpeed Insights, tytuł, opis, nagłówki, canonical, indeksowalność, obrazy.
- Widoczność w AI: dostęp botów AI w robots.txt, dane strukturalne JSON-LD, pytania z krótkimi odpowiedziami, llms.txt.
- Bezpieczeństwo i zaufanie: trackery uruchamiane przed zgodą (RODO), SPF i DMARC, certyfikat SSL, nagłówki bezpieczeństwa.
- Widoczność lokalna: spójność adresu i telefonu, klikalny kontakt, mapa lub wizytówka Google, miasto w tytule.
- Dostępność: automatyczny test WCAG 2.2 AA.
- Technologia: wersja WordPressa, wtyczek i motywów ze znanymi podatnościami (Wordfence Intelligence), wersja PHP.
- Sklep internetowy (tylko sklepy): dane sprzedawcy, NIP, regulamin, odstąpienie od umowy, reklamacje, dostawa, informacja o najniższej cenie (Omnibus).

Skanowanie jest pasywne: tylko informacje publicznie dostępne.

## Strony

- [Strona główna](https://webmeter.pl/): formularz audytu i opis kategorii
- [Test szybkości strony](https://webmeter.pl/test-szybkosci-strony): Lighthouse, Core Web Vitals, TTFB
- [Sprawdź certyfikat SSL](https://webmeter.pl/sprawdz-ssl): ważność, TLS, HTTPS, HSTS
- [Czy strona jest bezpieczna](https://webmeter.pl/czy-strona-jest-bezpieczna): lista ostrzeżeń CERT Polska, wiek domeny, SSL
- [Czy sklep internetowy jest wiarygodny](https://webmeter.pl/czy-sklep-internetowy-jest-wiarygodny): CERT Polska, NIP w wykazie VAT, regulamin, zwroty
- [Sprawdź WordPressa](https://webmeter.pl/sprawdz-wordpress): wersja, wtyczki, znane podatności, PHP
- [Sprawdź DMARC i SPF](https://webmeter.pl/sprawdz-dmarc-spf): ochrona poczty przed podszywaniem się
- [Nagłówki bezpieczeństwa HTTP](https://webmeter.pl/naglowki-bezpieczenstwa)
- [Roboty AI w robots.txt](https://webmeter.pl/roboty-ai-robots-txt): dostęp ChatGPT, Perplexity, Claude
- [llms.txt: tester i generator](https://webmeter.pl/llms-txt)
- [Kto za tym stoi](https://webmeter.pl/o-webmeter): autor, zasady serwisu, czego nie robimy
- [Kod źródłowy (GitHub)](https://github.com/benoirczar-ml/webmeter)
- [Jak mierzymy](https://webmeter.pl/jak-mierzymy): metodologia, każde sprawdzenie z wagą i progami, historia wersji
- [Regulamin](https://webmeter.pl/regulamin)
- [Polityka prywatności](https://webmeter.pl/polityka-prywatnosci)
- [Zgodność z przepisami](https://webmeter.pl/zgodnosc-z-przepisami): które przepisy nas dotyczą, a które nie, i dlaczego
- [WebMeterBot](https://webmeter.pl/bot): opis robota skanującego
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
