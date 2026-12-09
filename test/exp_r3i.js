(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  md(row('big_test.csv')); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
  await wait(2500);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(400);
  const btns = [...document.querySelectorAll('.find-bar button')];
  const reBtn = btns.find((b) => b.textContent.includes('.*'));
  const beforeCls = reBtn?.className;
  reBtn?.click();
  await wait(300);
  const afterCls = reBtn?.className;
  const out = { beforeCls, afterCls, rows: document.querySelectorAll('.overlay .csv-table tbody tr').length };
  return JSON.stringify(out);
})()
