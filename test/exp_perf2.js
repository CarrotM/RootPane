(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const has = () => /100\s?001/.test(document.body.innerText);
  const btn = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').startsWith('Обновить'));
  const t0 = performance.now();
  btn.click();
  let ms = -1;
  for (let i = 0; i < 600; i++) {
    await wait(20);
    if (has()) { ms = Math.round(performance.now() - t0); break; }
  }
  const t1 = performance.now();
  for (let i = 0; i < 30; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  await wait(250);
  const cur = document.querySelector('.file-row.cursor')?.textContent?.slice(0, 30);
  return JSON.stringify({ refreshMs: ms, keyMs: Math.round(performance.now() - t1), cursor: cur });
})()
