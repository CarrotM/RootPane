(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const panes = () => [...document.querySelectorAll('.pane')];
  const cur = (i) => panes()[i].querySelector('.file-row.cursor')?.textContent?.trim().slice(0, 18);
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const dbl = (el) => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};

  // 1) Tab -> arrows must move the right pane
  key('Tab', 'Tab', 9);
  await wait(300);
  const r0 = cur(1), l0 = cur(0);
  key('ArrowDown', 'ArrowDown', 40); key('ArrowDown', 'ArrowDown', 40);
  await wait(300);
  out.tabArrows = { leftBefore: l0, leftAfter: cur(0), rightBefore: r0, rightAfter: cur(1) };

  // 2) Russian layout: Ctrl+Т (Cyrillic) with code KeyT must open a new tab
  const tabsBefore = panes()[1].querySelectorAll('.tab').length;
  key('т', 'KeyT', 84, { ctrlKey: true });
  await wait(800);
  out.ruLayout = { tabsBefore, tabsAfter: panes()[1].querySelectorAll('.tab').length };

  // 3) Ctrl+O toggles the terminal dock
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(900);
  const open1 = !!document.querySelector('.term-dock');
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(700);
  out.ctrlO = { opened: open1, closedAfterSecond: !document.querySelector('.term-dock') };

  // 4) entering a folder puts the cursor on '..'
  const folder = [...panes()[1].querySelectorAll('.file-row')].find((r) => r.textContent.includes('public'));
  if (folder) {
    md(folder); dbl(folder);
    await wait(1200);
    out.cursorOnParent = cur(1);
  }
  return JSON.stringify(out);
})()
