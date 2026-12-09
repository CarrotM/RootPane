(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const out = {};
  const r = row('big_test.csv');
  md(r); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
  await wait(2500);
  const sc = document.querySelector('.overlay .csv-scroll, .overlay .viewer-text');
  out.mode = document.querySelector('.overlay .csv-table') ? 'table' : (document.querySelector('.overlay .viewer-text') ? 'bigtext' : 'other');
  if (sc) {
    const before = sc.scrollTop;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', code: 'PageDown', keyCode: 34, bubbles: true, cancelable: true }));
    await wait(300);
    out.scroll = { before, after: sc.scrollTop };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
    await wait(200);
    out.arrow = sc.scrollTop;
  }
  // Ctrl+F in the table filters rows
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
  await wait(400);
  const inp = document.querySelector('.find-bar input');
  if (inp) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, 'item 9999$');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(500);
    out.regexRows = document.querySelectorAll('.overlay .csv-table tbody tr').length;
    out.findInfo = document.querySelector('.find-bar')?.textContent?.slice(0, 40);
  }
  return JSON.stringify(out);
})()
