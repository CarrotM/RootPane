const fs = require('fs');
const path = 'L:/Проекты/FZ_SSH/build/chunk_test.txt';

// build a ~20 MB file with known numbered lines
if (!fs.existsSync(path) || fs.statSync(path).size < 1000000) {
  const fd0 = fs.openSync(path, 'w');
  let buf = '';
  for (let i = 0; i < 700000; i++) {
    buf += 'line-' + String(i).padStart(7, '0') + ' ' + 'x'.repeat(12) + '\n';
    if (buf.length > 1 << 20) { fs.writeSync(fd0, buf); buf = ''; }
  }
  if (buf) fs.writeSync(fd0, buf);
  fs.closeSync(fd0);
}

(async () => {
  const vfs = require('../electron/vfs');
  const uri = path;
  const st1 = fs.statSync(path);
  let off = 0;
  let page = await vfs.readChunkText('L:/Проекты/FZ_SSH/build/chunk_test.txt', off, 256 * 1024, 'utf-8', true);
  const first = page.text.split('\n')[0];
  const lastLine = page.text.trimEnd().split('\n').pop();
  const edited = 'X' + page.text;
  const res = await vfs.writeChunk(uri, page.offset, page.usedBytes, edited, 'utf-8');
  const st2 = fs.statSync(path);
  const head = fs.readFileSync(path).slice(0, 40).toString('utf8');
  const fd = fs.openSync(path, 'r');
  const tailBuf = Buffer.alloc(40);
  fs.readSync(fd, tailBuf, 0, 40, st2.size - 40);
  fs.closeSync(fd);
  console.log(JSON.stringify({
    sizeBefore: st1.size, sizeAfter: st2.size, delta: st2.size - st1.size,
    pageOffset: page.offset, usedBytes: page.usedBytes, pageLines: page.text.split('\n').length,
    first, lastLine, head: head.slice(0, 24), tail: tailBuf.toString('utf8'), res
  }, null, 1));
})();
