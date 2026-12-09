'use strict';
/**
 * Русские имена в архивах: список, навигация, чтение файла и распаковка.
 * Нужен 7-Zip (в Windows — встроенный resources/7zip). Если его нет, тест пропускается.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const archive = require('../electron/archive');

(async () => {
  if (!archive.bin() || !fs.existsSync(archive.bin()) && !/^(7z|7zz)/.test(String(archive.bin()))) {
    console.log('SKIP: 7-Zip не найден');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-arc-'));
  const src = path.join(tmp, 'src');
  fs.mkdirSync(path.join(src, 'папка'), { recursive: true });
  fs.writeFileSync(path.join(src, 'файл.txt'), 'hello ru');
  fs.writeFileSync(path.join(src, 'папка', 'вложено.txt'), 'nested');

  const zip = path.join(tmp, 'ru.zip');
  await archive.create(zip, [path.join(src, 'файл.txt'), path.join(src, 'папка')], 'zip', {});

  const list = await archive.rawList(zip);
  const names = list.map((e) => e.path);
  const okList = names.some((n) => n.includes('файл.txt')) && names.some((n) => n.includes('папка'));

  const inside = await archive.readFile(zip, 'файл.txt');
  const okRead = inside.toString('utf8') === 'hello ru';

  const out = path.join(tmp, 'out');
  fs.mkdirSync(out, { recursive: true });
  await archive.extract(zip, out, ['папка/вложено.txt'], null, null);
  const flat = fs.readdirSync(out, { recursive: true });
  const okExtract = flat.some((f) => String(f).includes('вложено.txt'));

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(JSON.stringify({ names, okList, okRead, okExtract }));
  process.exit(okList && okRead && okExtract ? 0 : 1);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
