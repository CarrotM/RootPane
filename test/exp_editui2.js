(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const items = [...document.querySelectorAll('.side-item')];
    const conn = items.find((i) => [...i.querySelectorAll('button')].some((b) => (b.getAttribute('title') || '').includes('Изменить профиль')));
    if (!conn) return JSON.stringify({ error: 'no connection item' });
    out.connName = conn.textContent.trim();
    const edit = [...conn.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '').includes('Изменить'));
    edit.click();
    await wait(900);
    const modal = document.querySelector('.modal');
    if (!modal) return JSON.stringify({ error: 'no modal' });
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...modal.querySelectorAll('input')];
    const nameInput = inputs.find((i) => (i.placeholder || '').includes('Production'));
    const sudoInput = inputs.find((i) => (i.placeholder || '').includes('хранится'));
    const groupSelect = [...modal.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent === '— без группы —'));
    if (nameInput) { setter.call(nameInput, 'profile-saved'); nameInput.dispatchEvent(new Event('input', { bubbles: true })); }
    if (sudoInput) { setter.call(sudoInput, 'sudo-123'); sudoInput.dispatchEvent(new Event('input', { bubbles: true })); }
    if (groupSelect && groupSelect.options.length > 1) {
      groupSelect.value = groupSelect.options[1].value;
      groupSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await wait(300);
    out.typed = { name: nameInput && nameInput.value, sudo: sudoInput && sudoInput.value, group: groupSelect && groupSelect.value };
    const saveBtn = [...modal.querySelectorAll('button')].find((b) => /Сохранить/.test(b.textContent));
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
