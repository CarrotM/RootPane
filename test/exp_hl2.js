(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const findRow = (text) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.trim().startsWith(text) || r.textContent.includes(text));
  const click = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const out = {};
  key('h', 'KeyH', 72, { ctrlKey: true });
  await wait(800);
  const open = async (name) => {
    const row = findRow(name);
    if (!row) return { err: 'row not found' };
    click(row);
    await wait(200);
    key('F3', 'F3', 114);
    await wait(2000);
    const ov = document.querySelector('.overlay');
    if (!ov) return { err: 'no overlay' };
    const cm = ov.querySelector('.cm-content');
    const spans = cm ? cm.querySelectorAll('span') : [];
    const res = {
      cm: !!cm,
      spans: spans.length,
      sample: cm ? cm.textContent.slice(0, 50) : ov.querySelector('.viewer-body')?.textContent?.slice(0, 50),
      pre: !!ov.querySelector('pre')
    };
    key('Escape', 'Escape', 27);
    await wait(700);
    return res;
  };
  out.env = await open('.env');
  out.sql = await open('test_query.sql');
  return JSON.stringify(out);
})()
