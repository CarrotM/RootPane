(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const row = (t) => [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes(t));
  const key = (k, code, keyCode, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, keyCode, which: keyCode, bubbles: true, cancelable: true, ...extra }));
  const out = {};
  const open = async (name) => {
    const r = row(name); if (!r) return 'missing ' + name;
    md(r); await wait(150); key('F3', 'F3', 114);
    for (let i = 0; i < 120; i++) { await wait(40); if (document.querySelector('.overlay .cm-content, .overlay .csv-table, .overlay .viewer-text')) break; }
    return null;
  };
  // .env highlight
  let miss = await open('.env');
  if (!miss) {
    const ov = document.querySelector('.overlay');
    const spans = ov.querySelectorAll('.cm-content span');
    out.env = { spans: spans.length, colors: new Set([...spans].map((s) => getComputedStyle(s).color)).size };
    key('Escape', 'Escape', 27); await wait(400);
  } else out.env = miss;
  // .dat with JSON inside
  miss = await open('data.dat');
  if (!miss) {
    const ov = document.querySelector('.overlay');
    out.dat = { cm: !!ov.querySelector('.cm-content'), prettyBtn: [...ov.querySelectorAll('button')].some((b) => /Форматированный|Исходный/.test(b.textContent)), text: ov.textContent.slice(0, 60) };
    key('Escape', 'Escape', 27); await wait(400);
  } else out.dat = miss;
  // Ctrl+F on a code file
  miss = await open('test_query.sql');
  if (!miss) {
    key('f', 'KeyF', 70, { ctrlKey: true });
    await wait(400);
    out.findBar = !!document.querySelector('.find-bar');
    const inp = document.querySelector('.find-bar input');
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'SELECT');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(500);
      out.findMarks = document.querySelectorAll('.overlay .cm-selectionMatch, .overlay .cm-searchMatch').length;
      key('Escape', 'Escape', 27); await wait(200);
    }
    key('Escape', 'Escape', 27); await wait(300);
  } else out.findBar = miss;
  return JSON.stringify(out);
})()
