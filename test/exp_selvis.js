(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('customers.csv'));
    md(row); await wait(250);
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
    await wait(1800);
    const cell = document.querySelector('.csv-table td:nth-child(3)');
    if (cell && cell.firstChild) {
      const r = document.createRange();
      r.setStart(cell.firstChild, 0); r.setEnd(cell.firstChild, Math.min(18, cell.firstChild.length));
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      await wait(300);
    }
    return 'OK ' + (window.getSelection()?.toString() || '');
  } catch (e) { return 'ERR ' + e.message; }
})()
