#!/usr/bin/env bash
# Kontener skanera (sieć 172.31.200.0/24) ma dostęp tylko do publicznego internetu:
# bez sieci prywatnych, metadanych chmury i samego hosta. Uruchamiane przez webmeter-firewall.service po starcie Dockera.
set -euo pipefail
SKANER=172.31.200.0/24
HOST_IP=$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')
iptables -N WEBMETER-SKANER 2>/dev/null || iptables -F WEBMETER-SKANER
# Wyjątek: własna strona (publiczny IP hosta, po DNAT Dockera trafia do kontenera Caddy) na 80/443.
iptables -A WEBMETER-SKANER -m conntrack --ctorigdst "$HOST_IP" -p tcp -m multiport --dports 80,443 -j RETURN
for siec in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4; do
  iptables -A WEBMETER-SKANER -d "$siec" -j DROP
done
iptables -A WEBMETER-SKANER -j RETURN
iptables -C DOCKER-USER -s "$SKANER" -m conntrack --ctstate NEW -j WEBMETER-SKANER 2>/dev/null || iptables -I DOCKER-USER -s "$SKANER" -m conntrack --ctstate NEW -j WEBMETER-SKANER
# Do hosta skaner łączy się tylko na 80/443 (żeby dało się zbadać też webmeter.pl); SSH i reszta zablokowane.
iptables -N WEBMETER-SKANER-HOST 2>/dev/null || iptables -F WEBMETER-SKANER-HOST
iptables -A WEBMETER-SKANER-HOST -p tcp -m multiport --dports 80,443 -j RETURN
iptables -A WEBMETER-SKANER-HOST -p udp --dport 443 -j RETURN
iptables -A WEBMETER-SKANER-HOST -j DROP
iptables -D INPUT -s "$SKANER" -m conntrack --ctstate NEW -j DROP 2>/dev/null || true
iptables -C INPUT -s "$SKANER" -m conntrack --ctstate NEW -j WEBMETER-SKANER-HOST 2>/dev/null || iptables -I INPUT -s "$SKANER" -m conntrack --ctstate NEW -j WEBMETER-SKANER-HOST
echo "firewall skanera: OK"
