'use strict';
/**
 * electron-builder afterSign hook.
 *
 * Без сертификата Developer ID electron-builder пропускает подпись, и в бандле
 * остаётся чужая/битая подпись Electron (`Identifier=Electron`). macOS тогда не
 * создаёт запись разрешения «Локальная сеть», и SSH/SFTP падают с EHOSTUNREACH.
 *
 * Здесь мы подписываем бандл ad-hoc уже после упаковки — с корректным
 * CFBundleIdentifier из Info.plist. Если задан CSC_LINK/CSC_NAME, electron-builder
 * подписал сборку сам, и хук ничего не делает.
 */
const { execFileSync } = require('child_process');
const path = require('path');

async function afterSign(context) {
  if (process.platform !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.CSC_NAME || process.env.CSC_IDENTITY) return;

  const appName = (context.packager && context.packager.appInfo && context.packager.appInfo.productFilename) || 'RootPane';
  const appPath = path.join(context.appOutDir, appName + '.app');

  try {
    execFileSync('xattr', ['-dr', 'com.apple.quarantine', appPath], { stdio: 'ignore' });
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
    console.log('[afterSign] ad-hoc подпись готова:', appPath);
  } catch (e) {
    console.warn('[afterSign] подписать не удалось:', e.message);
    console.warn('[afterSign] установите Developer ID или создайте самоподписанный сертификат (docs/PLATFORMS.md).');
  }
}

module.exports = afterSign;
module.exports.default = afterSign;
