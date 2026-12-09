(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const conn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('saved-via-ipc') || i.textContent.includes('testlocal'));
    if (!conn) return JSON.stringify({ error: 'no connection item' });
    const edit = [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить'));
    if (!edit) return JSON.stringify({ error: 'no edit button' });
    edit.click();
    await wait(900);
    const modal = document.querySelector('.modal');
    if (!modal) return JSON.stringify({ error: 'no modal' });
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...modal.querySelectorAll('input')];
    out.placeholders = inputs.map((i) => i.placeholder || i.type);
    const nameInput = inputs.find((i) => (i.placeholder || '').includes('Production'));
    const sudoInput = inputs.find((i) => (i.placeholder || '').includes('хранится'));
    if (nameInput) { setter.call(nameInput, 'ui-edited'); nameInput.dispatchEvent(new Event('input', { bubbles: true })); }
    if (sudoInput) { setter.call(sudoInput, 'sudo-123'); sudoInput.dispatchEvent(new Event('input', { bubbles: true })); }
    await wait(300);
    out.beforeSave = { name: nameInput && nameInput.value, sudo: sudoInput && sudoInput.value };
    const saveBtn = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
    out.saveFound = !!saveBtn;
    if (saveBtn) saveBtn.click();
    await wait(1500);
    out.closed = !document.querySelector('.modal');
    const cfg = await window.api.settings.get();
    const got = cfg.connections[0];
    out.stored = { name: got.name, sudoPassword: got.sudoPassword, groupId: got.groupId };
    return JSON.stringify(out);
  } catch (e) {
    return 'ERR ' + (e && e.message ? e.message : String(e));
  }
})()
