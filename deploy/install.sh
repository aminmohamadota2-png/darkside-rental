#!/usr/bin/env bash
# Pasang Darkside Rental. Selamat diulang. Tidak mengubah website lain atau Nginx.
set -euo pipefail
APP=/opt/darkside-rental
PORT=3120
[ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root (sudo)."; exit 1; }
cd "$APP"

diag() {
  echo; echo "=== PROXY BIKE WASH (hantar bahagian ini kepada Claude) ==="
  ss -ltnp | grep -E ':(80|443|8443) ' || true
  F=$(grep -rlsE 'booking\.84-247|sslip\.io' /etc/nginx /etc/caddy /etc/apache2 2>/dev/null | sort -u || true)
  for f in $F; do echo "--- $f"; grep -nE 'listen|server_name|ssl_certificate|proxy_pass|reverse_proxy|root |sslip' "$f" || true; done
  [ -n "$F" ] || echo "Tiada fail proxy sslip.io dijumpai."
  if command -v docker >/dev/null; then echo "--- docker"; docker ps --format '{{.Names}} | {{.Image}} | {{.Ports}}' || true; fi
  systemctl list-units --type=service --state=running --no-legend 2>/dev/null | awk '{print $1}' | grep -iE 'nginx|caddy|apache|traefik|dsrg|booking' || true
}
trap diag EXIT

find_node() {
NODE=""
for n in /opt/node22/bin/node "$(command -v node || true)"; do
  if [ -n "$n" ] && [ -x "$n" ] && "$n" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then NODE="$(readlink -f "$n")"; break; fi
done
}
find_node
if [ -z "$NODE" ]; then
  # Dipasang berasingan dalam /opt/node22, Node website lain tidak berubah.
  echo "Memasang Node.js 22 dalam /opt/node22 ..."
  case "$(uname -m)" in aarch64|arm64) A=arm64;; *) A=x64;; esac
  T=$(mktemp -d); U=https://nodejs.org/dist/latest-v22.x
  curl -fsSL "$U/SHASUMS256.txt" -o "$T/sums"
  F=$(grep -o "node-v22[^ ]*-linux-$A.tar.xz" "$T/sums" | head -1)
  curl -fsSL "$U/$F" -o "$T/$F"
  (cd "$T" && grep " $F\$" sums | sha256sum -c -)
  tar -xJf "$T/$F" -C /opt
  ln -sfn "/opt/${F%.tar.xz}" /opt/node22
  rm -rf "$T"
  find_node
fi
[ -n "$NODE" ] || { echo "Node.js gagal dipasang. Hantar mesej ini kepada Claude."; exit 1; }

if [ ! -f .env ]; then
  if ss -ltn | grep -q ":$PORT "; then echo "Port $PORT sudah dipakai. Hantar mesej ini kepada Claude."; exit 1; fi
  cp .env.example .env
  echo "ADMIN_PATH=/urus-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')" >> .env
fi
id dsrental >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin dsrental
mkdir -p data
chown -R dsrental:dsrental data; chmod 700 data
chown root:dsrental .env; chmod 640 .env
sed "s#__NODE__#$NODE#" deploy/darkside-rental.service > /etc/systemd/system/darkside-rental.service
systemctl daemon-reload
systemctl enable darkside-rental >/dev/null 2>&1
systemctl restart darkside-rental
if command -v crontab >/dev/null; then
  LINE="0 3 * * * cd $APP && $NODE --disable-warning=ExperimentalWarning scripts/backup.js >> $APP/data/backup.log 2>&1"
  { crontab -u dsrental -l 2>/dev/null | grep -v scripts/backup.js || true; echo "$LINE"; } | crontab -u dsrental -
fi
sleep 2
echo; echo "=== WEBSITE ==="
curl -fsS "http://127.0.0.1:$PORT/health" || { echo "Belum hidup:"; journalctl -u darkside-rental -n 20 --no-pager; exit 1; }
