#!/usr/bin/env bash
set -euo pipefail
umask 077
base=/opt/shike-beta
files=$(cd -- "$(dirname -- "$0")" && pwd)
install -d -m 0750 "$base"
install -d -o 1000 -g 1000 -m 0700 "$base/state"
install -d -m 0700 "$base/backups" "$base/caddy-data" "$base/caddy-config"
install -m 0640 "$files/compose.yml" "$files/Caddyfile" "$base/"
install -m 0750 "$files/release.sh" "$base/release.sh"
install -m 0644 "$files"/shike-beta-release.{service,timer} /etc/systemd/system/
if [[ ! -e $base/runtime.env ]]; then
  { printf 'SHIKE_PAYMENT_MODE=disabled\nAUTH_RATE_SECRET='; openssl rand -hex 32; } > "$base/runtime.env"
fi
chmod 0600 "$base/runtime.env"
systemctl daemon-reload
systemctl enable --now shike-beta-release.timer
