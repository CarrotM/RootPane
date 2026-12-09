(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  // open edit dialog for the existing profile
  const editBtn = [...document.querySelectorAll('.side-item')].find((i) => i.textContent.includes('testlocal'))?.querySelector('button[title="Изменить профиль"]');
  if (!editBtn) return 'no edit button';
  editBtn.click();
  await wait(700);
  const modal = document.querySelector('.modal');
  out.opened = !!modal;
  const inputs = [...modal.querySelectorAll('input.input')];
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const name = inputs.find((i) => i.placeholder && /Production/.test(i.placeholder));
  if (name) { setter.call(name, 'testlocal-EDITED'); name.dispatchEvent(new Event('input', { bubbles: true })); }
  // sudo password field
  const sudo = inputs.find((i) => /хранится в профиле/.test(i.placeholder || ''));
  if (sudo -S -p '') { setter.call(sudo, 'secret-pass'); sudo.dispatchEvent(new Event('input', { bubbles: true })); }
  await wait(300);
  const saveBtn = [...modal.querySelectorAll('.modal-foot button, .modal-foot .btn')].find((b) => /Сохранить/.test(b.textContent));
  out.saveBtn = !!saveBtn;
  saveBtn?.click();
  await wait(1200);
  out.modalClosed = !document.querySelector('.modal');
  out.sidebarHasEdited = [...document.querySelectorAll('.side-item')].some((i) => i.textContent.includes('testlocal-EDITED'));
  return JSON.stringify(out);
})()
