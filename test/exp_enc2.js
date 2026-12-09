(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const key = (k, code, keyCode) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode: k === 'F4' ? 115 : 114, bubbles: true, cancelable: true }));
  const t = row('cp1251.txt'); if (!t) return 'missing';
  md(t); await wait(150); key('F4', 'F4');
  await wait(1800);
  const eo = document.querySelector('.overlay');
  const sels = [...(eo?.querySelectorAll('select') || [])];
  const out = { selects: sels.length, values: sels.map((s) => s.value) };
  if (sels[1]) {
    sels[1].value = 'utf-8';
    sels[1].dispatchEvent(new Event('change', { bubbles: true }));
    await wait(400);
  }
  const saveBtn = [...(eo?.querySelectorAll('button') || [])].find((b) => /Сохранить/.test(b.textContent));
  saveBtn?.click();
  await wait(1500);
  out.status = eo?.querySelector('.editor-status, .overlay-head')?.textContent?.slice(0, 80);
  return JSON.stringify(out);
})()
