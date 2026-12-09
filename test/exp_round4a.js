(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    // 1) hover icons must not shift text
    const row = document.querySelector('.file-row');
    const nm = row.querySelector('.nm');
    const size = row.querySelector('.fsize');
    const before = { nm: nm.getBoundingClientRect().left, size: size.getBoundingClientRect().left };
    row.querySelector('.row-actions').style.visibility = 'visible';
    row.querySelector('.row-actions').style.opacity = '1';
    await wait(150);
    const after = { nm: nm.getBoundingClientRect().left, size: size.getBoundingClientRect().left };
    out.noShift = before.nm === after.nm && before.size === after.size;
    out.actionsWidth = Math.round(row.querySelector('.row-actions').getBoundingClientRect().width);

    // 2/3) viewer: single search field + Ctrl+C copies the selection
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const target = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('customers.csv'));
    md(target); await wait(250);
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
    await wait(1800);
    const ov = document.querySelector('.overlay');
    ov.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(500);
    out.textInputs = [...ov.querySelectorAll('input')].filter((i) => (i.type || 'text') === 'text').map((i) => i.placeholder);

    let copied = null;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const orig = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async (t) => { copied = t; return orig(t); };
    }
    const cell = ov.querySelector('.csv-table td') || ov.querySelector('.viewer-text');
    const node = cell?.firstChild;
    if (node && node.nodeType === 3) {
      const r = document.createRange();
      r.setStart(node, 0); r.setEnd(node, Math.min(15, node.length));
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      ov.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', keyCode: 67, ctrlKey: true, bubbles: true, cancelable: true }));
      await wait(400);
      out.copiedText = copied;
      out.selectionText = s.toString();
    }
    // cell selection style
    out.selVar = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim();
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
