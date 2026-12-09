(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const dbl = (el) => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const t0 = performance.now();
  const up = row('..');
  if (!up) return 'no parent row';
  md(up);
  // parent listing loads
  for (let i = 0; i < 200 && !row('bigdir'); i++) await wait(25);
  const tParent = Math.round(performance.now() - t0);
  const target = row('bigdir');
  if (!target) return 'bigdir not found in parent';
  const t1 = performance.now();
  dbl(target);
  let ms = -1;
  for (let i = 0; i < 800; i++) {
    await wait(20);
    if (/100\s?001/.test(document.body.innerText)) { ms = Math.round(performance.now() - t1); break; }
  }
  const t2 = performance.now();
  for (let i = 0; i < 40; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  for (let i = 0; i < 20; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', code: 'PageDown', keyCode: 34, bubbles: true, cancelable: true }));
  await wait(300);
  return JSON.stringify({ parentMs: tParent, openMs: ms, keyMs: Math.round(performance.now() - t2), cursor: document.querySelector('.file-row.cursor')?.textContent?.slice(0, 20) });
})()
