(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cols = () => [...document.querySelectorAll('.pane')];
  const cur = (i) => cols()[i].querySelector('.file-row.cursor')?.textContent?.trim().slice(0, 22);
  const act = (i) => cols()[i].className;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
  await wait(400);
  const before = { left: cur(0), right: cur(1), cls: [act(0), act(1)] };
  for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  await wait(400);
  return JSON.stringify({ before, after: { left: cur(0), right: cur(1) } });
})()
