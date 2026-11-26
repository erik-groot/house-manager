#!/usr/bin/env bash
# Haalt de nieuwste versie op, bouwt opnieuw en herstart de dienst.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="nl.thuis.house-manager"
cd "$APP_DIR"
git pull --ff-only
npm ci --no-audit --no-fund
npm run build
launchctl kickstart -k "gui/$(id -u)/$LABEL"
echo "✓ Thuis bijgewerkt en herstart."
