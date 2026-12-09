(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const dbl = (el) => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const up = row('..');
  md(up); dbl(up);
  for (let i = 0; i < 200 && !row('bigdir'); i++) await wait(25);
  const target = row('bigdir');
  if (!target) return 'bigdir not found: ' + document.body.innerText.slice(0, 200);
  const t1 = performance.now();
  md(target); dbl(target);
  let ms = -1;
  for (let i = 0; i < 1000; i++) {
    await wait(20);
    if (/100\s?001/.test(document.body.innerText)) { ms = Math.round(performance.now() - t1); break; }
  }
  const t2 = performance.now();
  for (let i = 0; i < 40; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  for (let i = 0; i < 20; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', code: 'PageDown', keyCode: 34, bubbles: true, cancelable: true }));
  await wait(400);
  return JSON.stringify({ openMs: ms, keyMs: Math.round(performance.now() - t2), cursor: document.querySelector('.file-row.cursor')?.textContent?.slice(0, 24) });
})()
