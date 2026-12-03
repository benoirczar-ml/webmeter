#!/usr/bin/env bash
# Utwardzenie świeżego VPS (Ubuntu 26.04 LTS) pod WebMeter.
# Uruchom RAZ jako root:
#   sudo bash utwardzenie.sh <uzytkownik> "<klucz publiczny SSH>"
# WAŻNE: nie zamykaj bieżącej sesji SSH, dopóki w drugim oknie nie zalogujesz się
# jako <uzytkownik> kluczem. Skrypt wyłącza logowanie hasłem i na roota.
set -euo pipefail

USR="${1:-}"; KEY="${2:-}"
[ "$(id -u)" -eq 0 ] || { echo "Uruchom jako root (sudo)."; exit 1; }
[[ "$USR" =~ ^[a-z_][a-z0-9_-]*$ ]] || { echo "Użycie: $0 <uzytkownik> \"<klucz SSH>\""; exit 2; }
[[ "$KEY" =~ ^(ssh-ed25519|ssh-rsa|ecdsa-sha2-|sk-) ]] || { echo "Podaj publiczny klucz SSH (ssh-ed25519 ...)."; exit 2; }

echo "== 1. Aktualizacja systemu"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -y -q full-upgrade
apt-get -y -q install ufw fail2ban unattended-upgrades ca-certificates curl git rsync htop

echo "== 2. Użytkownik $USR z kluczem SSH"
id "$USR" &>/dev/null || adduser --disabled-password --gecos "" "$USR"
usermod -aG sudo "$USR"
install -d -m 700 -o "$USR" -g "$USR" "/home/$USR/.ssh"
AK="/home/$USR/.ssh/authorized_keys"
touch "$AK"; grep -qxF "$KEY" "$AK" || echo "$KEY" >> "$AK"
chown "$USR:$USR" "$AK"; chmod 600 "$AK"
# sudo bez hasła tylko dla tego użytkownika (SSH wyłącznie kluczem; hasło konta zostaje do konsoli KVM w panelu)
echo "$USR ALL=(ALL) NOPASSWD:ALL" > "/etc/sudoers.d/90-$USR"; chmod 440 "/etc/sudoers.d/90-$USR"

echo "== 3. SSH: tylko klucze, bez roota"
cat > /etc/ssh/sshd_config.d/10-webmeter.conf <<EOC
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers $USR
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
EOC
sshd -t   # przerywa skrypt, jeśli konfiguracja jest błędna
# Bezpiecznik: jeśli w ciągu 15 min nie potwierdzisz, że logowanie kluczem działa,
# zmiany SSH i firewalla zostaną cofnięte. Potwierdzenie: sudo systemctl stop webmeter-rollback.timer
systemctl stop webmeter-rollback.timer 2>/dev/null || true
systemd-run --unit=webmeter-rollback --on-active=15min --timer-property=AccuracySec=1s \
  /bin/sh -c 'rm -f /etc/ssh/sshd_config.d/10-webmeter.conf; ufw --force disable; systemctl restart ssh'
systemctl restart ssh

echo "== 4. Firewall (UFW): 22, 80, 443"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "== 5. Fail2ban dla SSH"
cat > /etc/fail2ban/jail.d/sshd.local <<'EOC'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOC
systemctl enable --now fail2ban
systemctl restart fail2ban

echo "== 6. Automatyczne poprawki bezpieczeństwa"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOC'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOC

echo "== 7. Swap 2 GB (bufor na skoki pamięci Chromium)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
cat > /etc/sysctl.d/90-webmeter.conf <<'EOC'
vm.swappiness = 10
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
EOC
sysctl --system >/dev/null

echo "== 8. Docker (pakiety z repozytorium Ubuntu)"
apt-get -y -q install docker.io docker-compose-v2
install -d /etc/docker
cat > /etc/docker/daemon.json <<'EOC'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true,
  "no-new-privileges": true
}
EOC
systemctl enable docker
systemctl restart docker
usermod -aG docker "$USR"   # uwaga: grupa docker = de facto root

echo "== 8b. Retencja dziennika systemowego: 4 tygodnie (docs/ZGODNOSC.md)"
mkdir -p /etc/systemd/journald.conf.d
printf "[Journal]\nMaxRetentionSec=4week\n" > /etc/systemd/journald.conf.d/retencja.conf
systemctl restart systemd-journald

echo "== 9. Katalog aplikacji"
install -d -o "$USR" -g "$USR" /srv/webmeter

echo
echo "Gotowe. TERAZ, w NOWYM oknie, sprawdź logowanie kluczem:  ssh $USR@<IP serwera>"
echo "Gdy działa, wyłącz bezpiecznik:  sudo systemctl stop webmeter-rollback.timer"
echo "Bez tego za 15 min zmiany SSH i firewalla zostaną cofnięte (status: systemctl list-timers webmeter-rollback.timer)"
