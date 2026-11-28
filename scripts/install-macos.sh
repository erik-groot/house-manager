#!/usr/bin/env bash
# Installeert Thuis als achtergronddienst op een Mac (mini) en maakt hem via Tailscale
# bereikbaar op https://<mac-naam>.<tailnet>.ts.net:<poort>.
#
# Gebruik (in de map van de repo):
#   ./scripts/install-macos.sh            # poort 8443 via Tailscale (standaard)
#   HTTPS_PORT=443 ./scripts/install-macos.sh
#
# Opnieuw draaien is veilig: het script werkt alles bij en herstart de dienst.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="nl.thuis.house-manager"
PORT="${PORT:-4321}"
HTTPS_PORT="${HTTPS_PORT:-8443}"
DATA_DIR="${DATA_DIR:-$APP_DIR/data}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/thuis.log"

say() { printf "\n\033[1;32m▸ %s\033[0m\n" "$*"; }
warn() { printf "\n\033[1;33m! %s\033[0m\n" "$*"; }

# ── Node ──────────────────────────────────────────────────────
NODE_BIN="$(command -v node || true)"
if [[ -z "$NODE_BIN" ]]; then
  warn "Node.js niet gevonden. Installeer het met: brew install node"
  exit 1
fi
NODE_MAJOR="$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')"
if (( NODE_MAJOR < 20 )); then
  warn "Node $NODE_MAJOR is te oud; minimaal 20 nodig (brew upgrade node)."
  exit 1
fi
say "Node $("$NODE_BIN" -v) gevonden op $NODE_BIN"

# ── Bouwen ────────────────────────────────────────────────────
cd "$APP_DIR"
say "Afhankelijkheden installeren..."
npm ci --no-audit --no-fund
say "Frontend bouwen..."
npm run build

mkdir -p "$DATA_DIR" "$(dirname "$PLIST")" "$(dirname "$LOG")"

# ── launchd-dienst ────────────────────────────────────────────
say "Achtergronddienst instellen ($LABEL)..."
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>WorkingDirectory</key><string>$APP_DIR</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$APP_DIR/node_modules/tsx/dist/cli.mjs</string>
    <string>server/index.ts</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key><string>production</string>
    <key>PORT</key><string>$PORT</string>
    <key>HOST</key><string>127.0.0.1</string>
    <key>DATA_DIR</key><string>$DATA_DIR</string>
    <key>TZ</key><string>Europe/Amsterdam</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

# Even wachten tot hij draait
for _ in {1..20}; do
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  say "Thuis draait lokaal op http://127.0.0.1:$PORT"
else
  warn "De dienst reageert (nog) niet. Kijk in $LOG"
  exit 1
fi

# ── Tailscale ─────────────────────────────────────────────────
TS="$(command -v tailscale || true)"
[[ -z "$TS" && -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]] && TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale

if [[ -z "$TS" ]]; then
  warn "Tailscale-CLI niet gevonden. Zet Thuis zelf open met:
    tailscale serve --bg --https=$HTTPS_PORT http://127.0.0.1:$PORT"
else
  say "Tailscale serve instellen op poort ${HTTPS_PORT}..."
  if "$TS" serve --bg --https="$HTTPS_PORT" "http://127.0.0.1:$PORT"; then
    DNS="$("$TS" status --json 2>/dev/null | "$NODE_BIN" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).Self.DNSName.replace(/\.$/,""))}catch{console.log("")}})')"
    URL="https://${DNS:-<jouw-mac>.ts.net}$([[ "$HTTPS_PORT" == "443" ]] || echo ":$HTTPS_PORT")"
    say "Klaar! Open op je iPhone (met Tailscale aan):"
    printf "\n    \033[1m%s\033[0m\n\n" "$URL"
    echo "  1. Open de link in Safari"
    echo "  2. Deel ↑ › Zet op beginscherm"
    echo "  3. Open Thuis vanaf je beginscherm › Instellingen › Meldingen aanzetten"
  else
    warn "tailscale serve lukte niet. Staan MagicDNS en HTTPS-certificaten aan in de Tailscale-admin?
    https://login.tailscale.com/admin/dns"
  fi
fi

echo
echo "Logboek:   tail -f $LOG"
echo "Gegevens:  $DATA_DIR (dagelijkse back-ups in $DATA_DIR/backups)"
echo "Bijwerken: ./scripts/update-macos.sh"
