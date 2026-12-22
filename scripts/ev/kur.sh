#!/bin/bash
# Ev sunucusunda (macOS) bir kez çalıştırılır: önkoşulları denetler, ayrı klonu ve günde üç
# çalışmayı (08.20, 14.20, 20.20) kurar. Kaldırmak için: kur.sh --kaldir
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
NAME=com.ubigo.ev-toplayici
PLIST="$HOME/Library/LaunchAgents/$NAME.plist"
DIR="$HOME/ubigo-toplayici"
REPO=git@github.com:Ryleak/ubigo.git

if [ "${1:-}" = --kaldir ]; then
  launchctl bootout "gui/$(id -u)/$NAME" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Zamanlama kaldırıldı; $DIR klasörü duruyor."
  exit 0
fi

[ "$(uname)" = Darwin ] || { echo "Bu betik yalnız macOS içindir."; exit 1; }
for CMD in git node pnpm; do
  command -v "$CMD" >/dev/null || { echo "Eksik: $CMD (brew install $CMD)"; exit 1; }
done
[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ] || { echo "Node 22 ya da üstü gerekli."; exit 1; }

[ -d "$DIR/.git" ] || git clone --quiet "$REPO" "$DIR"
cd "$DIR"
git push --dry-run --quiet origin HEAD:main || { echo "Bu makinenin anahtarı depoya yazamıyor."; exit 1; }
touch .ev-toplayici
pnpm install --frozen-lockfile --silent

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$NAME</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/scripts/ev/topla.sh</string></array>
  <key>StartCalendarInterval</key><array>
    <dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>20</integer></dict>
    <dict><key>Hour</key><integer>14</integer><key>Minute</key><integer>20</integer></dict>
    <dict><key>Hour</key><integer>20</integer><key>Minute</key><integer>20</integer></dict>
  </array>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/ubigo-toplayici.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/ubigo-toplayici.log</string>
</dict></plist>
XML
launchctl bootout "gui/$(id -u)/$NAME" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Kuruldu. Göndermeden deneme: UBIGO_DENEME=1 bash $DIR/scripts/ev/topla.sh"
