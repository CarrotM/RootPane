(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('.env'));
  md(row); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, bubbles: true, cancelable: true }));
  await wait(1800);
  return 'ok';
})()
