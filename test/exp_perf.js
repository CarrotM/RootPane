(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const panes = [...document.querySelectorAll('.pane')];
  const btn = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').startsWith('Обновить'));
  const before = document.body.innerText.includes('100 001');
  const t0 = performance.now();
  btn.click();
  let ms = -1;
  for (let i = 0; i < 400; i++) {
    await wait(25);
    if (document.body.innerText.includes('100 001')) { ms = Math.round(performance.now() - t0); break; }
  }
  // keyboard responsiveness afterwards
  const t1 = performance.now();
  for (let i = 0; i < 30; i++) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  }
  await wait(250);
  return JSON.stringify({ refreshMs: ms, keyMs: Math.round(performance.now() - t1), rows: document.querySelectorAll('.file-row').length, panes: panes.length });
})()
