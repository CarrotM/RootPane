(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('test.php'));
  if (!row) return 'no row';
  row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 320 }));
  await wait(400);
  const items = [...document.querySelectorAll('.ctx-item')].map((i) => i.textContent.trim());
  return JSON.stringify({ hasTerminalHere: items.some((t) => t.includes('терминал в этой папке')), items: items.slice(0, 12) });
})()
