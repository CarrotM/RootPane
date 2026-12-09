(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const target = row('bigdata_1g.csv');
  if (!target) return 'file not found: ' + document.body.innerText.slice(0, 120);
  md(target);
  await wait(150);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', code: 'F4', keyCode: 115, bubbles: true, cancelable: true }));
  const t0 = performance.now();
  let ov = null;
  for (let i = 0; i < 400; i++) {
    await wait(25);
    ov = document.querySelector('.overlay');
    if (ov && ov.querySelector('.cm-content')) break;
  }
  const loadMs = Math.round(performance.now() - t0);
  const cm = ov?.querySelector('.cm-content');
  const firstLine = cm ? cm.textContent.slice(0, 40) : null;
  // next page
  const nextBtn = [...document.querySelectorAll('.overlay button')].find((b) => b.textContent.includes('следующая'));
  const t1 = performance.now();
  nextBtn?.click();
  await wait(1200);
  const pageMs = Math.round(performance.now() - t1);
  const status = ov?.querySelector('.editor-status')?.textContent?.slice(0, 160);
  return JSON.stringify({ loadMs, firstLine, pageMs, status });
})()
