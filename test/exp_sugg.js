(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
  btn.click();
  await wait(3200);
  const ta = document.querySelector('.xterm-helper-textarea');
  ta.focus();
  for (const ch of 'doc') ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
  await wait(400);
  const pop = document.querySelector('.sugg-pop');
  const items = pop ? [...pop.querySelectorAll('.sugg-item')].map((i) => i.textContent.trim()) : [];
  return JSON.stringify({ items: items.slice(0, 6), pop: !!pop });
})()
