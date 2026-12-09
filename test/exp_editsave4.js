(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const conn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'));
    out.conn = !!conn;
    if (!conn) return JSON.stringify(out);
    const edit = [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить'));
    out.edit = !!edit;
    if (!edit) return JSON.stringify(out);
    edit.click();
    await wait(900);
    const modal = document.querySelector('.modal');
    out.modal = !!modal;
    if (!modal) return JSON.stringify(out);
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...modal.querySelectorAll('input')];
    out.count = inputs.length;
    const name = inputs.find((i) => (i.placeholder || '').includes('Production'));
    if (name) { setter.call(name, 'testlocal-EDITED'); name.dispatchEvent(new Event('input', { bubbles: true })); }
    const sudo = inputs.find((i) => (i.placeholder || '').includes('хранится'));
    if (sudo -S -p '') { setter.call(sudo, 'sudo-secret'); sudo.dispatchEvent(new Event('input', { bubbles: true })); }
    await wait(300);
    out.values = { name: name && name.value, sudo: sudo && sudo.value };
    const save = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
    out.save = !!save;
    if (save) save.click();
    await wait(1600);
    out.closed = !document.querySelector('.modal');
    out.names = [...document.querySelectorAll('.side-item')].map((i) => i.textContent.trim()).filter((t) => /testlocal/.test(t));
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR: ' + (e && e.message ? e.message : String(e));
  }
})()
