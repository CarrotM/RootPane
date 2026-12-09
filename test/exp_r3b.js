(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};
  const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  side.click();
  await wait(3000);
  out.sftpRows = document.querySelectorAll('.file-row').length;
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(2600);
  out.dock = !!document.querySelector('.dock');
  out.tabs = [...document.querySelectorAll('.dock-tab')].map((t) => t.textContent.trim());
  out.termRows = document.querySelector('.xterm-rows')?.textContent?.slice(-120);
  // second Ctrl+O should hide, third should reuse the session (no duplicate)
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(400);
  key('o', 'KeyO', 79, { ctrlKey: true });
  await wait(800);
  out.tabsAfter = [...document.querySelectorAll('.dock-tab')].map((t) => t.textContent.trim());
  return JSON.stringify(out);
})()
