#!/usr/bin/env bash
# Чистая переустановка RootPane на macOS: убирает старую копию и TCC-запись,
# ставит приложение в /Applications и подписывает его корректным идентификатором.
#
# Использование:
#   bash scripts/install-mac.sh                        # release/mac-arm64/RootPane.app
#   bash scripts/install-mac.sh release/mac-x64/RootPane.app
#   bash scripts/install-mac.sh release/RootPane-1.1.5-arm64.dmg
#   ROOTPANE_SIGN_ID="RootPane Dev" bash scripts/install-mac.sh   # самоподписанный сертификат
set -euo pipefail

BUNDLE_ID="dev.rootpane.app"
APP_NAME="RootPane"
SRC="${1:-release/mac-arm64/RootPane.app}"
TMP_MNT=""

say() { printf '\033[36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[!]\033[0m %s\n' "$*"; }
die() { printf '\033[31m[x]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "скрипт только для macOS"

# --- если передали dmg, смонтировать и взять .app оттуда
if [[ "$SRC" == *.dmg ]]; then
  [ -f "$SRC" ] || die "не найден $SRC"
  say "Монтирую $SRC"
  TMP_MNT="$(mktemp -d /tmp/rootpane-mnt.XXXXXX)"
  hdiutil attach "$SRC" -nobrowse -quiet -mountpoint "$TMP_MNT"
  SRC="$TMP_MNT/$APP_NAME.app"
fi

[ -d "$SRC" ] || die "не найден бандл $SRC (соберите: npm run dist:mac)"

cleanup() {
  if [ -n "$TMP_MNT" ]; then
    hdiutil detach "$TMP_MNT" -quiet 2>/dev/null || true
    rmdir "$TMP_MNT" 2>/dev/null || true
  fi
}
trap cleanup EXIT

say "Закрываю запущенный RootPane"
osascript -e "quit app \"$APP_NAME\"" 2>/dev/null || true
sleep 1
pkill -x "$APP_NAME" 2>/dev/null || true

say "Удаляю старую копию"
rm -rf "/Applications/$APP_NAME.app"

say "Копирую новый бандл в /Applications"
ditto "$SRC" "/Applications/$APP_NAME.app"
xattr -dr com.apple.quarantine "/Applications/$APP_NAME.app" 2>/dev/null || true

say "Подписываю бандл ($BUNDLE_ID)"
SIGN_ID="${ROOTPANE_SIGN_ID:--}"
if ! codesign --force --deep --sign "$SIGN_ID" --identifier "$BUNDLE_ID" "/Applications/$APP_NAME.app"; then
  warn "подпись не удалась (SIGN_ID=$SIGN_ID). Приложение может не получить доступ к локальной сети."
fi

say "Проверка подписи"
codesign --verify --deep --strict "/Applications/$APP_NAME.app" && echo "  подпись валидна"
codesign -dv --verbose=2 "/Applications/$APP_NAME.app" 2>&1 | grep -E "Identifier=|Signature=" | sed 's/^/  /'

say "Сбрасываю разрешение «Локальная сеть»"
tccutil reset LocalNetwork "$BUNDLE_ID" 2>/dev/null || true

say "Запускаю приложение"
open "/Applications/$APP_NAME.app"

cat <<EOF

Дальше:
  1. Сразу попробуйте SSH/SFTP к локальному серверу.
  2. Если macOS спросит про доступ к локальной сети — нажмите «Разрешить».
  3. Проверить: Системные настройки → Конфиденциальность и безопасность → Локальная сеть.
  4. Если запроса нет и подключение опять падает с EHOSTUNREACH — создайте
     самоподписанный сертификат (docs/PLATFORMS.md) и повторите:
       ROOTPANE_SIGN_ID="RootPane Dev" bash scripts/install-mac.sh
EOF
