(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    const list = document.querySelector('.pane:not(.inactive) .list-body');
    list.focus();
    const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('customers.csv'));
    md(row);
    await wait(300);
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
    await wait(1600);
    (document.querySelector('.overlay .viewer-text') || document.querySelector('.overlay') || window).dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(600);
    const inputs = [...document.querySelectorAll('.overlay input, .overlay textarea')].map((i) => ({
      tag: i.tagName, cls: i.className, ph: i.placeholder, type: i.type
    }));
    // selection rendering
    const pre = document.querySelector('.viewer-code, .viewer pre, .overlay pre');
    const sel = pre ? getComputedStyle(pre).userSelect : null;
    // ctrl+c with a manual range
    const node = pre?.firstChild || pre;
    let copied = null;
    if (node && node.nodeType === 3) {
      const r = document.createRange();
      r.setStart(node, 0); r.setEnd(node, Math.min(12, node.length));
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      copied = s.toString();
      pre.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', keyCode: 67, ctrlKey: true, bubbles: true, cancelable: true }));
    }
    await wait(400);
    return JSON.stringify({ overlay: !!document.querySelector('.overlay'), inputs, userSelect: sel, selectionText: copied, pre: pre ? pre.className : null });
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
