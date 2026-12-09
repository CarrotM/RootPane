'use strict';
/**
 * Проверки платформенного слоя без запуска GUI: ветки win/mac/linux считаются
 * по переданному имени платформы, поэтому тест идёт и на Windows-раннере.
 */
const assert = require('assert');
const path = require('path');
const p = require('../electron/platform');

let passed = 0;
function t(name, fn) {
  fn();
  passed++;
  console.log('ok  ' + name);
}

t('localShell: Windows -> powershell', () => {
  const s = p.localShell('win32');
  assert.strictEqual(s.bin, 'powershell.exe');
  assert.strictEqual(s.flavor, 'powershell');
  assert.strictEqual(s.name, 'PowerShell');
  assert.deepStrictEqual(s.args, ['-NoLogo', '-NoProfile', '-Command', '-']);
});

t('localShell: Linux -> posix $SHELL', () => {
  const s = p.localShell('linux');
  assert.strictEqual(s.flavor, 'posix');
  assert.deepStrictEqual(s.args, []); // без -i: шелл читает команды со stdin
  assert.ok(['bash', 'zsh', 'sh', 'fish'].includes(s.name) || s.name.length > 0);
});

t('localShell: macOS -> posix', () => {
  const s = p.localShell('darwin');
  assert.strictEqual(s.flavor, 'posix');
});

t('sevenZipCandidates: Windows first is bundled exe', () => {
  const c = p.sevenZipCandidates('win32', 'C:/res');
  assert.ok(c[0].replace(/\\/g, '/').endsWith('res/7zip/7z.exe'));
  assert.ok(c.some((x) => x.includes('Program Files')));
});

t('sevenZipCandidates: macOS has brew paths and 7zz', () => {
  const c = p.sevenZipCandidates('darwin', '/Applications/RootPane.app/Contents/Resources');
  assert.ok(c.includes('/opt/homebrew/bin/7zz'));
  assert.ok(c.includes('/usr/local/bin/7z'));
  assert.ok(c.includes('7zz'));
});

t('sevenZipCandidates: Linux has /usr/bin and p7zip names', () => {
  const c = p.sevenZipCandidates('linux', '/opt/rootpane/resources');
  assert.ok(c.includes('/usr/bin/7z'));
  assert.ok(c.includes('7z'));
});

t('capabilities: netDrive only on Windows', () => {
  assert.strictEqual(p.capabilities('win32').netDrive, true);
  assert.strictEqual(p.capabilities('darwin').netDrive, false);
  assert.strictEqual(p.capabilities('linux').netDrive, false);
});

t('capabilities: chown on posix only', () => {
  assert.strictEqual(p.capabilities('win32').chownLocal, false);
  assert.strictEqual(p.capabilities('darwin').chownLocal, true);
  assert.strictEqual(p.capabilities('linux').chownLocal, true);
});

t('capabilities: platformName readable', () => {
  assert.strictEqual(p.capabilities('win32').platformName, 'Windows');
  assert.strictEqual(p.capabilities('darwin').platformName, 'macOS');
  assert.strictEqual(p.capabilities('linux').platformName, 'Linux');
});

t('drives: posix root present, no duplicates', () => {
  for (const plat of ['linux', 'darwin']) {
    const d = p.drives(plat);
    assert.ok(d.length >= 1);
    assert.strictEqual(d[0].path, '/');
    const seen = new Set(d.map((x) => x.path));
    assert.strictEqual(seen.size, d.length, 'duplicate mount points for ' + plat);
    for (const v of d) assert.ok(typeof v.total === 'number' && typeof v.free === 'number');
  }
});

t('drives: Windows returns only existing letters with backslash roots', () => {
  const d = p.drives('win32');
  for (const v of d) {
    assert.ok(/^[A-Z]:\\$/.test(v.path), 'bad windows root ' + v.path);
    assert.strictEqual(v.path[0], v.letter);
  }
});

t('sevenZip: returns null or an existing/name candidate, never throws', () => {
  const bin = p.sevenZip();
  assert.ok(bin === null || typeof bin === 'string');
});

console.log('\nplatform-unit: ' + passed + ' checks passed');
