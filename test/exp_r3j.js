(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  md(row('big_test.csv')); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
  await wait(2500);
  const out = {};
  const tableInput = [...document.querySelectorAll('.csv-bar input')].find((i) => /Поиск/.test(i.placeholder || ''));
  out.hasFilter = !!tableInput;
  if (tableInput) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(tableInput, 'item 9990');
    tableInput.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(600);
    out.rowsPlain = document.querySelectorAll('.overlay .csv-table tbody tr').length;
  }
  return JSON.stringify(out);
})()
