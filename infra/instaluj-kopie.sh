#!/bin/sh
# Instaluje na serwerze codzienną kopię bazy (systemd timer, 03:41). Uruchom raz: sudo sh infra/instaluj-kopie.sh
set -eu
USR=${SUDO_USER:-ubuntu}
install -d -m 700 -o "$USR" -g "$USR" /var/backups/webmeter
install -m 755 /srv/webmeter/infra/kopia-bazy.sh /usr/local/sbin/webmeter-kopia
cat > /etc/systemd/system/webmeter-kopia.service <<EOF
[Unit]
Description=Kopia bazy WebMeter
After=docker.service
[Service]
Type=oneshot
User=$USR
ExecStart=/usr/local/sbin/webmeter-kopia
EOF
cat > /etc/systemd/system/webmeter-kopia.timer <<EOF
[Unit]
Description=Codzienna kopia bazy WebMeter
[Timer]
OnCalendar=*-*-* 03:41:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now webmeter-kopia.timer
echo "Gotowe. Test: sudo systemctl start webmeter-kopia && ls -la /var/backups/webmeter"
