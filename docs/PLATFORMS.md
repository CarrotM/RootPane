# Платформы: Windows, macOS, Linux

RootPane собирается из одного кода для трёх систем. Всё, что зависит от ОС, изолировано в
`electron/platform.js`; UI получает возможности через `api.app.info().supports`.

## Матрица поддержки

| Возможность | Windows | macOS | Linux |
|---|---|---|---|
| Установщик | `RootPane-Setup-x.y.z.exe` (NSIS, one-click) | `RootPane-x.y.z-arm64.dmg`, `-x64.dmg` + zip | `RootPane-x.y.z-x86_64.AppImage`, `.deb` (x64/arm64) |
| Локальный терминал | PowerShell (с linux-шимами) | `$SHELL` (zsh/bash) | `$SHELL` (bash/zsh) |
| Архивы 7-Zip | встроенный `resources/7zip/7z.exe` | системный `7zz`/`7z` (brew) | системный `7z`/`7zz` (p7zip) |
| SFTP/SSH, ключи `~/.ssh/config` | да | да | да |
| Права chmod/chown | только на SFTP | SFTP + локально | SFTP + локально |
| Сетевые диски (`net use`) | да | нет (Finder: smb://, afp://) | нет (mount.cifs, sshfs, gvfs) |
| Trash (корзина) | да | да | да (через `shell.trashItem`) |
| Syncthing | да | да | да |
| Предпросмотр Office/3D | да | да | да |
| Тема, вкладки, F1-палитра, Ctrl+1…9 | да | да | да |

## Требования

- **Windows 10 1809+ / Windows 11**, x64.
- **macOS 12 (Monterey)+**, сборки под Intel и Apple Silicon (отдельные артефакты).
- **Linux**: glibc-дистрибутивы с GTK3 — Ubuntu 22.04+, Debian 12+, Fedora 38+, openSUSE 15.5+.
  Для `.deb` зависимости прописаны в `electron-builder.yml`; AppImage зависимостей не требует.

## Особенности и ограничения

### macOS
- Приложение не подписано сертификатом Apple: первый запуск — ПКМ → «Открыть», либо
  `xattr -dr com.apple.quarantine /Applications/RootPane.app`.
- Доступ к «Рабочему столу», «Документам», «Загрузкам» и съёмным томам запрашивается системой
  при первом обращении (TCC). Отказ = папка будет пустой, пока доступ не выдадут в
  «Системные настройки → Конфиденциальность и безопасность → Файлы и папки».
- Терминал использует `$SHELL` (по умолчанию zsh). Профиль не читается, `PROMPT_COMMAND`
  выставляет только маркер каталога.
- 7-Zip: `brew install sevenzip` (даёт `7zz`). Без него архивы недоступны, приложение
  покажет подсказку об установке.

### Linux
- AppImage: `chmod +x RootPane-*.AppImage && ./RootPane-*.AppImage`.
- `.deb`: `sudo apt install ./RootPane-*.deb`.
- 7-Zip: `p7zip-full` (Debian/Ubuntu) или `p7zip` (Fedora). Проверка: `which 7z`.
- Wayland: приложение идёт через XWayland; для нативного поведения запускайте с
  `--ozone-platform-hint=auto`, если compositor это поддерживает.
- Терминал: `$SHELL` с `-i`; для `fish` подсказки пути работают, но маркер каталога
  печатается через `PROMPT_COMMAND` (в fish он игнорируется — cwd обновляется по `cd`).
- Песочницы (Flatpak/Snap) не поддерживаются официально: доступ к произвольным путям
  и `ssh-agent` требуют дополнительных разрешений.

### Windows
- PowerShell обязателен (входит в систему). Linux-команды (`ls`, `cat`, `head`, `tail`,
  `cp`, `mv`, `rm`, `grep`, `touch`, `which`) эмулируются алиасами внутри сессии.
- Сетевые диски — только буквы дисков (`net use`), UNC-пути открываются как обычно.

## Общие ограничения (все платформы)

- Локальный терминал работает без PTY: интерактивные TUI (vim, htop, mc) не поддерживаются,
  потоки stdin/stdout идут через pipe. Для полноценного TUI используйте SSH-терминал.
- Симлинки на Windows читаются, но создание ограничено правами.
- 15-гигабайтные файлы: просмотр постранично, редактирование — страницами; полная загрузка
  в память не выполняется.

## Сборка

Локально (нужна своя ОС — кросс-сборка dmg/deb не поддерживается):

```bash
npm ci
npm run build
npm run dist:win     # Windows
npm run dist:mac     # macOS (x64 + arm64)
npm run dist:linux   # Linux (AppImage + deb, x64 + arm64)
```

CI собирает всё сразу: `.github/workflows/build.yml` (матрица windows/ubuntu/macos).
Тег `v*` дополнительно публикует артефакты в GitHub Release.

## Политика версий

- Один код — три платформы: изменения платформенных веток идут только через
  `electron/platform.js`; любой PR обязан проходить сборку всех трёх ОС в CI.
- Версии артефактов синхронны (`version` в `package.json`); суффикс `-arm64`/`-x64`
  отличает архитектуры macOS/Linux.
- Обратная совместимость конфигурации: `~/.config/RootPane/config.json`
  (`%APPDATA%\RootPane`, `~/Library/Application Support/RootPane`) читается всеми версиями;
  новые поля добавляются с дефолтами, старые не удаляются.
- Минимальные версии ОС фиксированы в этой таблице; при их повышении — major-версия.

## macOS: подпись и доступ к локальной сети

Сборка без Developer ID подписывается ad-hoc хуком `scripts/after-sign.js` (electron-builder
вызывает его после упаковки). Это нужно, чтобы CFBundleIdentifier в подписи совпадал с
`dev.rootpane.app`: иначе macOS не создаёт запись разрешения «Локальная сеть», и SSH/SFTP
к адресам вида `192.168.x.x` падают с `EHOSTUNREACH`.

Чистая переустановка:

```bash
npm run dist:mac
bash scripts/install-mac.sh release/mac-arm64/RootPane.app
```

Скрипт закрывает приложение, удаляет старую копию, копирует бандл в /Applications,
снимает quarantine, подписывает с нужным идентификатором, сбрасывает TCC и запускает.

Если ad-hoc подписи недостаточно (macOS 15+ иногда требует стабильную подпись),
создайте самоподписанный сертификат:

1. Keychain Access → Certificate Assistant → Create a Certificate…
2. Name: `RootPane Dev`, Identity Type: **Self Signed Root**, Certificate Type: **Code Signing**.
3. Сертификат → Trust → Always Trust.
4. Переустановка с ним:

```bash
ROOTPANE_SIGN_ID="RootPane Dev" bash scripts/install-mac.sh release/mac-arm64/RootPane.app
```

Для распространения нужен Developer ID Application (Apple Developer Program);
тогда `CSC_LINK`/`CSC_NAME` и хук ad-hoc не применяется.
