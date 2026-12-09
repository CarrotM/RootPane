(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  try {
    out.reconnectType = typeof window.api.net.reconnect;
    const r = await window.api.net.reconnect({ letter: 'Z:' }).then((x) => 'resolved').catch((e) => 'rejected: ' + e.message);
    out.reconnectCall = r;
  } catch (e) { out.reconnectCall = 'throw: ' + e.message; }
  // empty-area context menu
  const list = document.querySelector('.list-body');
  list?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 400, clientY: 400 }));
  await wait(400);
  out.emptyMenu = [...document.querySelectorAll('.ctx-item')].map((i) => i.textContent.trim()).filter((t) => /терминал/i.test(t));
  return JSON.stringify(out);
})()
