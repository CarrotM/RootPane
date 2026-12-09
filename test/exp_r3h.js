(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};
  md(row('big_test.csv')); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
  await wait(2500);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(400);
  const reBtn = [...document.querySelectorAll('.find-bar button')].find((b) => b.textContent.includes('.*'));
  reBtn?.click();
  await wait(200);
  const inp = document.querySelector('.find-bar input');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(inp, '^item 99\d\d$');
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(600);
  out.regexRows = document.querySelectorAll('.overlay .csv-table tbody tr').length;
  out.info = document.querySelector('.find-bar')?.textContent?.slice(-16);
  return JSON.stringify(out);
})()
