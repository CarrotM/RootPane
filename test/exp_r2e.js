(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const side = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
  if (!side) return 'no connection in sidebar';
  side.click();
  await wait(3000);
  const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('chmod_me.txt'));
  if (!row) return 'file not visible: ' + document.body.innerText.slice(0, 150);
  row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
  await wait(500);
  const items = [...document.querySelectorAll('.ctx-item')].map((i) => i.textContent.trim());
  const chmod = [...document.querySelectorAll('.ctx-item')].find((i) => i.textContent.includes('chmod'));
  const out = { menu: items.filter((t) => /chmod|chown|терминал/i.test(t)) };
  if (!chmod) return JSON.stringify(out);
  chmod.click();
  await wait(500);
  const input = document.querySelector('.overlay input.input, .modal input.input');
  const modal = document.querySelector('.modal, .overlay');
  out.dialog = modal?.textContent?.slice(0, 80);
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, '600');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(200);
    const apply = [...modal.querySelectorAll('button')].find((b) => /Применить/.test(b.textContent));
    apply?.click();
    await wait(2500);
    out.applied = true;
  }
  return JSON.stringify(out);
})()
