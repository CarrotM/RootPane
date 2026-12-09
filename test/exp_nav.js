(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const panes = () => [...document.querySelectorAll('.pane')];
  const rowsOf = (i) => [...panes()[i].querySelectorAll('.file-row')];
  const rowIn = (i, t) => rowsOf(i).find((r) => r.textContent.includes(t));
  const cursorIn = (i) => panes()[i].querySelector('.file-row.cursor')?.textContent?.trim().slice(0, 40);
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};

  // --- A: cursor restore when returning to the parent folder ---
  md(panes()[1]);                       // focus right pane
  await wait(150);
  const pub = rowIn(1, 'public');
  md(pub); await wait(150);
  key('Enter', 'Enter', 13);            // enter public
  await wait(1200);
  out.insidePublic = !!rowIn(1, 'banner.webp');
  md(panes()[1]); key('Backspace', 'Backspace', 8);   // go back up
  await wait(1400);
  out.cursorAfterBack = cursorIn(1);

  // --- B: tabs keep their own cursor ---
  md(panes()[0]);
  await wait(150);
  const before = cursorIn(0);
  key('t', 'KeyT', 84, { ctrlKey: true });  // new tab
  await wait(1200);
  for (let i = 0; i < 5; i++) key('ArrowDown', 'ArrowDown', 40);
  await wait(400);
  const secondTab = cursorIn(0);
  md(rowsOf(0)[0]);
  key('w', 'KeyW', 87, { ctrlKey: true });  // close tab
  await wait(900);
  out.before = before;
  out.secondTab = secondTab;
  out.afterClose = cursorIn(0);
  return JSON.stringify(out);
})()
