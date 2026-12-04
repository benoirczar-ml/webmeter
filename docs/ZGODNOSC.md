# Zgodność z przepisami: rejestr i procedury

Stan na 2026-12-03. Publiczne streszczenie: `/zgodnosc-z-przepisami` (web/src/pages/zgodnosc-z-przepisami.astro).
Zasada: **każda zmiana w tym, jakie dane zbieramy, po co, gdzie i jak długo, wymaga w tym samym commicie aktualizacji:
polityki prywatności, tej strony, `/zgodnosc-z-przepisami` i daty `regulaminWersja` w web/src/lib/site.ts.**

Nie jest to porada prawna. Stanowisko spisane na podstawie tekstów ustaw (ISAP/ELI) z 2026-12-03.

## 1. Rejestr czynności przetwarzania (art. 30 ust. 1 RODO)

Administrator: Jarosław Kata (osoba fizyczna), kontakt@webmeter.pl. IOD: brak (art. 37 nie wymaga).
Wyjątek z art. 30 ust. 5 nie ma zastosowania: przetwarzanie jest stałe, nie sporadyczne.

| # | Czynność | Cel | Podstawa | Osoby | Dane | Odbiorcy | Poza EOG | Usunięcie | Gdzie w kodzie |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Zlecenie audytu | wykonanie audytu, wysłanie linku | 6.1.b | zlecający | token raportu, wersja regulaminu, czasy (zlecenie, pierwsze otwarcie); e-mail i czas wysyłki tylko, gdy podany (dobrowolny od 2026-12-04) | OVH (serwer), Brevo (mail) | nie | 30 dni (`sprzataj`) | tabela `zlecenia`, api.ts `/api/skan`, wysylka.ts |
| 2 | Zgoda marketingowa | przypomnienia, informacje o funkcjach i usługach | 6.1.a + art. 398 PKE | osoby, które zaznaczyły zgodę | e-mail, treść zgody, IP, data, token wypisu | OVH, Brevo | nie | do wycofania (`/api/wypisz` kasuje wiersz) | tabela `zgody` |
| 3 | Limity nadużyć | ochrona usługi | 6.1.f | zlecający, użytkownicy narzędzi | skrót IP (sól losowana codziennie, tylko w pamięci) | — | nie | zlecenia: 2 dni (`ip_skrot = NULL`); narzędzia: 1 h w pamięci | api.ts `skrotIp` |
| 4 | Turnstile | ochrona formularzy | 6.1.f | osoby wypełniające formularz | IP, sygnały przeglądarki (po stronie Cloudflare) | Cloudflare (procesor) | tak, USA: DPF + SCC | wg Cloudflare | ScanForm.astro, turnstile.ts, api.ts `turnstileOk` |
| 5 | Wyniki badanych domen | audyt na zlecenie, porównania w czasie | 6.1.f | właściciele domen (jeśli osoby fizyczne) | domena, wyniki techniczne, fragmenty publicznej treści (title, opis, H1, nagłówki), zamaskowane loginy WP; dla sklepów tylko statusy (NIP poprawny/błędny/brak, jest/brak dokumentów), bez numerów i adresów | — | nie | 12 miesięcy (`sprzataj`), wcześniej na żądanie (`/usun`, wykluczenie) | tabela `skany` |
| 5a | Narzędzie „Czy sklep jest wiarygodny” | informacja dla kupujących | 6.1.f | sprzedawcy (także osoby fizyczne prowadzące działalność) | NIP ze strony sklepu → nazwa i status VAT z wykazu MF | — (MF jest źródłem, nie odbiorcą) | nie | nie zapisujemy; cache w pamięci API 24 h | narzedzia.ts `wykazVat` |
| 6 | Korespondencja | odpowiedź, obsługa spraw | 6.1.f | piszący | e-mail, treść | OVH (skrzynka) | nie | do 12 mies. od zakończenia sprawy (ręcznie, przegląd kwartalny) | skrzynka kontakt@ |
| 7 | Dzienniki serwera | bezpieczeństwo serwera | 6.1.f | osoby łączące się z SSH | IP, czas | — | nie | 4 tygodnie (logrotate + journald `MaxRetentionSec=4week`) | infra/utwardzenie.sh |

**Kopie zapasowe:** codzienny `pg_dump` (infra/kopia-bazy.sh, timer 03:41 UTC) w /var/backups/webmeter, 7 dni; lustro na laptopie administratora (`~/backups/webmeter`, rsync --delete, katalog 700, dysk administratora). Kopie zawierają dane z tabel powyżej, więc usunięte dane znikają z kopii najpóźniej po 7 dniach.

**Statystyki:** tabela `statystyki` (dzień, ścieżka, domena źródła, liczba), zasilana `navigator.sendBeacon` z web/src/scripts/licznik.ts → `/api/s`. Bez IP/UA/identyfikatorów i bez zapisu w przeglądarce, więc nie dane osobowe i poza art. 399 PKE. GPC/DNT = brak wysyłki. Retencja 25 mies. Roboty odfiltrowane po UA (UA nie jest zapisywany).

Brak dziennika odwiedzin (Caddy bez `log`, Fastify `disableRequestLogging`). Logi kontenerów: max 3×10 MB (`x-logi` w docker-compose.yml), bez IP odwiedzających (sprawdzone 2026-12-03).

**Środki bezpieczeństwa (art. 32):** HTTPS + HSTS, CSP, baza tylko w sieci wewnętrznej Dockera, firewall (UFW + reguły DOCKER-USER dla skanera), SSH tylko kluczem, fail2ban, automatyczne aktualizacje, sekrety tylko w `.env`, limity zasobów kontenerów, wersje i podatności zależności aktualizowane.

**Powierzenie (art. 28):** OVH (umowa hostingu z DPA), Brevo (DPA w warunkach usługi), Cloudflare (Self-Serve DPA, Turnstile jako procesor). Przy zmianie dostawcy: sprawdzić DPA przed wdrożeniem.

## 2. Procedury

### Wniosek osoby (dostęp, usunięcie, sprzeciw), termin: 1 miesiąc
1. Ustal, czego dotyczy wniosek; jeśli jest wątpliwość co do tożsamości, odpowiedz na adres, którego dotyczy wniosek.
2. Dane po e-mailu:
   `docker compose exec -T db psql -U webmeter -c "SELECT * FROM zlecenia WHERE email = 'X'; SELECT * FROM zgody WHERE email = 'X';"`
3. Usunięcie: `DELETE FROM zlecenia WHERE email = 'X'; DELETE FROM zgody WHERE email = 'X';`
4. Odpowiedz, co było i co usunięto. Zapisz datę obsługi w skrzynce (folder „RODO”).

### Wyłączenie domeny z badań (prośba właściciela, art. 21)
1. Potwierdź, że pisze właściciel (mail z adresu w domenie, rekord TXT albo inny dowód).
2. `INSERT INTO wykluczenia (domena, uwaga) VALUES ('domena.pl', 'prośba z dnia …') ON CONFLICT DO NOTHING;`
   `DELETE FROM skany WHERE domena IN ('domena.pl', 'www.domena.pl');`
3. Wykluczenie obejmuje subdomeny (`wykluczona()` sprawdza domeny nadrzędne). Odpowiedz właścicielowi.

### Wycofanie zgody bez linku
`DELETE FROM zgody WHERE email = 'X';` i potwierdzenie mailem.

### Naruszenie ochrony danych (art. 33–34)
1. Natychmiast: odciąć źródło (rotacja kluczy w `.env`, blokada, wyłączenie usługi), zabezpieczyć logi.
2. Ocenić: jakie dane, ilu osób, czy jest ryzyko dla ich praw lub wolności.
3. Ryzyko istnieje: zgłoszenie do Prezesa UODO **w 72 godziny** od wykrycia (formularz na stronie UODO / biznes.gov.pl).
4. Wysokie ryzyko: zawiadomić osoby bez zbędnej zwłoki (mail).
5. Każdy incydent, także niezgłaszany, wpisać do sekcji 4 poniżej (art. 33 ust. 5).

## 3. Stanowisko co do przepisów, które nas nie dotyczą

- **UŚUDE art. 5 (adres usługodawcy):** obowiązek dotyczy usługodawcy, który prowadzi, choćby ubocznie, działalność zarobkową lub zawodową (art. 2 pkt 6). Serwis jest bezpłatny i bez przychodu. **Ryzyko:** można twierdzić, że serwis jako wizytówka ma charakter „uboczny zawodowy”. **Przed pierwszym przychodem** (płatne usługi, „Naprawię to”, afiliacje): opublikować adres (wystarczy adres do doręczeń / biura wirtualnego przy działalności gospodarczej), zaktualizować regulamin i tę stronę.
- **Prawa konsumenta (umowy cyfrowe):** art. 3 ust. 1 pkt 11 — dane przetwarzane wyłącznie w celu wykonania umowy; zgoda marketingowa nie jest warunkiem. **Uwaga:** nie wolno uzależniać raportu od zgody marketingowej; wtedy wyjątek przestaje działać.
- **Cookies (PKE art. 399):** brak zapisu w przeglądarce na naszej domenie (sprawdzone 2026-12-03: `document.cookie` i local/sessionStorage puste). Turnstile: art. 399 ust. 3 pkt 2. **Każda nowa biblioteka, analityka, czcionka z CDN albo osadzenie zmienia to stanowisko.** Najpierw tutaj, potem kod.
- **DSA:** nie świadczymy usług pośrednich (brak hostingu treści użytkowników).
- **PAD/EAA:** usługa spoza katalogu, mikroprzedsiębiorca; dostępność i tak utrzymujemy (WCAG 2.2 AA, własny audyt).
- **AI Act:** brak systemów AI w ocenie. Jeśli kiedyś dojdzie generowanie treści raportu przez AI: obowiązki przejrzystości (oznaczenie).
- **IOD, DPIA:** brak przesłanek (art. 37, art. 35 i lista UODO).

## 4. Dziennik incydentów i wniosków

| Data | Rodzaj | Opis | Działania | Zgłoszono UODO |
|---|---|---|---|---|
| — | — | brak | — | — |

## 5. Historia zmian
- 2026-12-03: przegląd całości. Zmiany: zgody do osobnej tabeli `zgody` (wcześniej usunięcie historii domeny kasowało kaskadowo zgody innych osób); wypisanie jednym kliknięciem (`/wypisz`) i stopka w mailach; sól skrótu IP losowana codziennie, w pamięci (wcześniej stała sól z `.env`, przez co obietnica „po dobie nie da się powiązać” nie była prawdziwa); skrót IP kasowany po 2 dniach; retencja wyników 12 miesięcy (wcześniej bez limitu); wszystkie zlecenia 30 dni; tabela `wykluczenia` + blokada w API; retencja journald 4 tygodnie; checkbox „akceptuję regulamin” bez „akceptuję politykę prywatności”; konkretna treść zgody marketingowej; polityka zgodna z art. 13 i 14 (dane badanych stron, IOD, transfery, art. 22, art. 399); regulamin z art. 8 ust. 3 (wymagania techniczne, treści bezprawne, zawarcie i rozwiązanie umowy) i art. 3 ust. 1 pkt 11 u.p.k.; strona `/bot` z pełną listą zasobów, IP i trybem wyłączenia; strona `/zgodnosc-z-przepisami`.
- 2026-12-03: kategoria Sklep (metodologia 0.3.0): bot pobiera dodatkowo do 3 podstron z dokumentami i do 4 stron produktów (tylko sklepy); NIP i adresy nie trafiają do raportu, tylko statusy. Zaktualizowane /bot i polityka.
- 2026-12-03: narzędzie /czy-sklep-internetowy-jest-wiarygodny z wykazem VAT (API MF: 100 zapytań/dobę, nasz limit 90, cache 24 h w pamięci). Polityka uzupełniona.
- 2026-12-03: kopie zapasowe bazy (serwer 7 dni + lustro na laptopie), test odtworzenia OK; monitoring dostępności (GitHub Actions co 15 min). Polityka: dopisany okres kopii.
- 2026-12-03: anonimowy licznik wejść (zbiorcze liczby bez danych osobowych, z poszanowaniem GPC/DNT). Polityka, /o-webmeter i /zgodnosc-z-przepisami uzupełnione.
- 2026-12-04: e-mail przy audycie dobrowolny (raport otwiera się w przeglądarce, PDF przez drukowanie po stronie użytkownika, bez przetwarzania na serwerze). Mniej danych; zaktualizowane polityka, regulamin (wersja 2026-12-04), /zgodnosc i strona główna.
