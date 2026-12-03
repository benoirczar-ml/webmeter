Zaślepka na etap 0 (test serwera i HTTPS). `noindex`. Zastępowana przez `web/dist` po etapie 1.
Wysyłka: `rsync -az --delete infra/zaslepka/ webmeter:/srv/webmeter/web/dist/ --exclude README.md`
