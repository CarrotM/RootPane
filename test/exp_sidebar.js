(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sb = document.querySelector('.sidebar');
  const rz = document.querySelector('.sidebar-resizer');
  if (!sb || !rz) return JSON.stringify({ sidebar: !!sb, resizer: !!rz });
  const before = sb.getBoundingClientRect().width;
  const r = rz.getBoundingClientRect();
  rz.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: r.x + 2, clientY: r.y + 100 }));
  await wait(60);
  window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.x + 120, clientY: r.y + 100 }));
  await wait(60);
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: r.x + 120, clientY: r.y + 100 }));
  await wait(300);
  return JSON.stringify({ before: Math.round(before), after: Math.round(sb.getBoundingClientRect().width) });
})()
