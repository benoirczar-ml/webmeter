#!/bin/sh
# Codzienna kopia bazy WebMeter (pg_dump w formacie custom). Instalacja: infra/instaluj-kopie.sh.
# Retencja 7 dni: kopie zawierają dane osobowe (e-maile), więc nie trzymamy ich dłużej, niż mówi polityka
# prywatności (docs/ZGODNOSC.md). Kopia poza serwerem: laptop ściąga ten katalog przez rsync --delete.
set -eu
KATALOG=/var/backups/webmeter
PLIK="$KATALOG/db-$(date +%F).dump"
cd /srv/webmeter
umask 077
docker compose exec -T db pg_dump -U webmeter -Fc webmeter > "$PLIK.tmp"
# Kopia musi dać się odczytać, inaczej nie nadpisujemy poprzednich.
docker compose exec -T db pg_restore --list < "$PLIK.tmp" > /dev/null
mv "$PLIK.tmp" "$PLIK"
find "$KATALOG" -name 'db-*.dump' -mtime +6 -delete
echo "kopia: $PLIK ($(du -h "$PLIK" | cut -f1))"
