(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sb = document.querySelector('.sidebar');
  const rz = document.querySelector('.sidebar-resizer');
  const before = Math.round(sb.getBoundingClientRect().width);
  const r = rz.getBoundingClientRect();
  rz.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + 2, clientY: r.y + 100, pointerId: 1, isPrimary: true }));
  await wait(60);
  window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.x + 130, clientY: r.y + 100, pointerId: 1 }));
  await wait(80);
  window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.x + 130, clientY: r.y + 100, pointerId: 1 }));
  await wait(400);
  return JSON.stringify({ before, after: Math.round(sb.getBoundingClientRect().width) });
})()
