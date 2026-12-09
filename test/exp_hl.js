(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const findRow = (text) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(text));
  const out = {};
  // show hidden files
  key('h', 'KeyH', 72, { ctrlKey: true });
  await wait(900);
  out.hiddenVisible = !!findRow('.env');
  const open = async (name) => {
    const row = findRow(name);
    if (!row) return { err: 'row not found' };
    row.click();
    await wait(150);
    key('F3', 'F3', 114);
    await wait(1800);
    const ov = document.querySelector('.overlay');
    const spans = ov ? ov.querySelectorAll('.cm-content span, .cm-line span') : [];
    const classes = new Set();
    spans.forEach((s) => s.className.split(' ').forEach((c) => { if (c.startsWith('ͼ') || c.startsWith('tok') || c.includes('cm-')) classes.add(c); }));
    const res = { spans: spans.length, classes: [...classes].slice(0, 6), text: ov ? ov.querySelector('.cm-content')?.textContent?.slice(0, 60) : null };
    key('Escape', 'Escape', 27);
    await wait(600);
    return res;
  };
  out.env = await open('.env');
  out.sql = await open('test_query.sql');
  return JSON.stringify(out);
})()
