# WebMeter

Darmowy audyt stron i sklepów internetowych: **[webmeter.pl](https://webmeter.pl)**.

Wpisujesz adres (bez konta i bez e-maila), a po około minucie dostajesz raport do pobrania jako PDF, z oceną w kilku kategoriach: szybkość, SEO, bezpieczeństwo, dostępność, technologia (WordPress, PHP, znane podatności) i wymogi prawne sklepów (regulamin, odstąpienie, reklamacje, Omnibus).

Projekt zaprojektowany, zbudowany i utrzymywany samodzielnie: od kodu, przez serwer, po zgodność z RODO.

## Co jest w środku

| Warstwa | Technologia |
|---|---|
| Strona | Astro (statyczny HTML, bez ciasteczek i bez zapisu w przeglądarce) |
| API | Node.js 24 (TypeScript bez kompilacji), Fastify 5 |
| Kolejka skanów | pg-boss na PostgreSQL 17 |
| Skaner | Chromium bez interfejsu w osobnej sieci Dockera, z firewallem blokującym sieci prywatne (ochrona przed SSRF) |
| Serwer | VPS, Docker Compose, Caddy (HTTPS, nagłówki bezpieczeństwa, CSP) |
| CI, wdrożenie i monitoring | GitHub Actions: testy, typy i build przy każdym pushu; wdrożenie przez SSH, monitoring co 15 min, IndexNow; codzienne kopie bazy |

## Wybrane rozwiązania

- **Podatności WordPressa**: wykrywanie wersji rdzenia, wtyczek i motywów oraz porównanie z bazą Wordfence Intelligence.
- **Sklepy**: wyszukiwanie regulaminu i dokumentów (najpierw w stopce), sprawdzanie NIP (suma kontrolna i wykaz VAT MF), wykrywanie cen promocyjnych bez informacji o najniższej cenie z 30 dni.
- **Prywatność**: anonimowy licznik odwiedzin (tylko zliczenia, z poszanowaniem GPC/DNT), skróty IP z solą losowaną codziennie, automatyczne usuwanie danych, rejestr czynności przetwarzania w `docs/ZGODNOSC.md`.
- **Twardy serwer**: logowanie tylko kluczem, firewall, automatyczne wycofanie zmian SSH przy błędzie, testy bezpieczeństwa sieci skanera.

## Uruchomienie lokalne

```bash
cp .env.example .env         # uzupełnij hasło bazy i klucze API
docker compose up -d         # baza, API, worker, Caddy
cd web && npm install && npm run dev   # strona: http://localhost:4321
cd server && npm test        # testy
```

## Prawa

© Jarosław Kata. Kod udostępniony do wglądu jako portfolio. Wszystkie prawa zastrzeżone: bez zgody autora nie wolno go kopiować ani uruchamiać jako usługi.
