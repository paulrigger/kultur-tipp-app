#!/usr/bin/env bash
# Läuft alle 5 min per systemd-Timer (kultur-sync) als root.
# Holt den neuen Stand aus dem lokalen Repo ~/git/kultur.git nach ~/kultur,
# lässt die Tests laufen und startet bei Erfolg den Dienst neu. Schlagen die Tests fehl, wird zurückgerollt.
set -uo pipefail

DEPLOY=/home/pi/kultur
NODE_BIN=/home/pi/.local/node/bin
log() { echo "[$(date -Iseconds)] $*"; }
as_pi() { runuser -u pi -- env PATH="$NODE_BIN:/usr/bin:/bin" "$@"; }

BEFORE=$(as_pi git -C "$DEPLOY" rev-parse HEAD) || { log "FEHLER: kein Git-Stand in $DEPLOY"; exit 1; }
as_pi git -C "$DEPLOY" fetch -q origin main || { log "WARN: fetch fehlgeschlagen"; exit 0; }
AFTER=$(as_pi git -C "$DEPLOY" rev-parse origin/main)

# Abhängigkeiten immer prüfen, auch ohne neuen Stand (sonst bleibt ein fehlgeschlagener Install unbemerkt).
if [ ! -d "$DEPLOY/node_modules/web-push" ]; then
  as_pi sh -c "cd $DEPLOY && npm ci --omit=dev --no-audit --no-fund" >/dev/null 2>&1 \
    && log "Abhängigkeiten installiert" || log "FEHLER: npm ci fehlgeschlagen"
fi
[ "$BEFORE" = "$AFTER" ] && exit 0

as_pi git -C "$DEPLOY" reset -q --hard origin/main
if ! as_pi sh -c "cd $DEPLOY && npm ci --omit=dev --no-audit --no-fund && node --test test/*.test.mjs" >/dev/null 2>&1; then
  as_pi git -C "$DEPLOY" reset -q --hard "$BEFORE"
  log "FEHLER: Tests bei ${AFTER:0:7} rot – zurückgerollt auf ${BEFORE:0:7}"
  exit 1
fi

systemctl restart kultur.service
log "Update ${BEFORE:0:7} -> ${AFTER:0:7}, Dienst neu gestartet"
