(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const findRow = (text) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(text));
  const click = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  let row = findRow('.env');
  if (!row) { key('h', 'KeyH', 72, { ctrlKey: true }); await wait(900); row = findRow('.env'); }
  if (!row) return 'still no .env row';
  click(row);
  await wait(200);
  key('F3', 'F3', 114);
  await wait(2000);
  const ov = document.querySelector('.overlay');
  if (!ov) return 'no overlay';
  const cm = ov.querySelector('.cm-content');
  return JSON.stringify({
    head: ov.querySelector('.doc-name')?.textContent,
    cm: !!cm,
    spans: cm ? cm.querySelectorAll('span').length : 0,
    text: cm ? cm.textContent.slice(0, 60) : ov.querySelector('.viewer-body')?.textContent?.slice(0, 80)
  });
})()
