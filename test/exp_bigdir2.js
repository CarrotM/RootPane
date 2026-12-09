(async () => {
  const t0 = performance.now();
  let foot = '';
  for (let i = 0; i < 200; i++) {
    foot = document.querySelector('.pane-foot')?.textContent || document.body.textContent.match(/\d+\s+объект[а-я]*/)?.[0] || '';
    if (/100\s?001|100001/.test(document.body.innerText)) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const ms = Math.round(performance.now() - t0);
  // measure keyboard scroll responsiveness
  const t1 = performance.now();
  for (let i = 0; i < 20; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 300));
  const rows = document.querySelectorAll('.file-row').length;
  return JSON.stringify({ ms, rows, keyMs: Math.round(performance.now() - t1), has100k: /100\s?001/.test(document.body.innerText) });
})()
