(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const key = (k, code, keyCode) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, bubbles: true, cancelable: true }));
  const out = {};
  const open = async (n) => { const r = row(n); if (!r) return 'missing ' + n; md(r); await wait(200); key('F3', 'F3', 114); await wait(2500); return null; };
  out.stl = await open('cube.stl');
  if (!out.stl) {
    out.model = { canvas: !!document.querySelector('.model-view canvas'), hud: document.querySelector('.model-hud')?.textContent?.slice(0, 80) };
    key('Escape', 'Escape', 27); await wait(500);
  }
  out.xlsx = await open('orders.xlsx');
  if (!out.xlsx) {
    out.sheet = { table: !!document.querySelector('.office-sheets table'), rows: document.querySelectorAll('.office-sheets tr').length, tabs: [...document.querySelectorAll('.office-sheets .csv-bar button')].map((b) => b.textContent) };
    key('Escape', 'Escape', 27); await wait(400);
  }
  return JSON.stringify(out);
})()
