#!/bin/bash
# Ev sunucusunda (macOS) çalışır: GitHub'ın bulut sunucularını geri çeviren kaynakları ev ağından,
# aynı açık kimlikle (UbigoBot) okur ve ana dala yazar. Gerekçe: docs/adr/0009.
# Yalnız bu işe ayrılmış klonda çalıştırılır; UBIGO_DENEME=1 ise hiçbir şey göndermez.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/../.."

[ -f .ev-toplayici ] || { echo "Bu klon ev toplayıcısına ayrılmamış (.ev-toplayici yok)."; exit 1; }

# Aynı anda iki çalışma birbirinin verisini ezmesin; çökmeden kalan kilit 3 saatte düşer.
LOCK=.ev-toplayici.lock
find . -maxdepth 1 -name "$LOCK" -mmin +180 -exec rmdir {} \;
mkdir "$LOCK" 2>/dev/null || { echo "Önceki çalışma sürüyor."; exit 0; }
trap 'rmdir "$LOCK"' EXIT

echo "== $(date '+%Y-%m-%d %H:%M')"
# Yarıda kalan önceki çalışmanın veri artıkları atılır; kod değişikliğine dokunulmaz.
git restore --staged --worktree -- data pipeline/review
git clean -fdq -- data pipeline/review
git pull --ff-only --quiet origin main
pnpm install --frozen-lockfile --silent

# Biri durursa öteki yine çalışır; ikisi meta.json'a yazdığı için peş peşe.
FAILED=0
pnpm -s pipeline:events --sources=home || { FAILED=1; git restore -- data/ankara; }
git add data pipeline/review
pnpm -s pipeline:cinema --sources=home || { FAILED=1; git restore -- data/ankara; }
git add data pipeline/review
pnpm -s data:validate

if git diff --cached --quiet; then
  echo "Değişiklik yok."
elif [ "${UBIGO_DENEME:-0}" = 1 ]; then
  git diff --cached --stat
  echo "Deneme: gönderilmedi."
else
  git -c user.name=ubigo-data-bot -c user.email=ubigo-data-bot@users.noreply.github.com \
    commit --quiet -m "[data] Ankara etkinlik ve seans güncellemesi (ev ağı)"
  # GitHub akışı aynı anda yazdıysa veri çakışabilir: bu tur bırakılır, sonraki tur güncelden başlar.
  if git pull --rebase --quiet origin main && pnpm -s data:validate && git push --quiet origin HEAD:main; then
    echo "Gönderildi."
  else
    git rebase --abort 2>/dev/null || true
    git reset --quiet --keep "@{upstream}"
    echo "Ana dalla çakıştı; sonraki turda yeniden denenecek."
    FAILED=1
  fi
fi
exit "$FAILED"
