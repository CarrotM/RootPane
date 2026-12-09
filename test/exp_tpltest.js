(async () => {
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const btn = [...document.querySelectorAll('.fkey')].find((b) => b.textContent.includes('PowerShell'));
    btn.click();
    await wait(4200);
    const ta = document.querySelector('.xterm-helper-textarea');
    ta.focus();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
    await wait(700);
    const pop = document.querySelector('.tpl-pop');
    out.opened = !!pop;
    out.items = [...document.querySelectorAll('.tpl-item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
    const name = document.querySelector('.tpl-name');
    const cmd = document.querySelector('.tpl-cmd');
    if (name && cmd) {
      out.colors = { name: getComputedStyle(name).color, cmd: getComputedStyle(cmd).color };
      out.truncated = cmd.scrollWidth >= cmd.clientWidth;
      out.ellipsis = getComputedStyle(cmd).textOverflow;
    }
    // search by title
    const search = pop.querySelector('input');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(search, 'вставк'); search.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(300);
    out.filteredByTitle = [...document.querySelectorAll('.tpl-item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
    setter.call(search, 'AUTO-RUN'); search.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(300);
    out.filteredByCommand = [...document.querySelectorAll('.tpl-item')].map((i) => i.textContent.replace(/\s+/g, ' ').trim());
    // autosend: click the filtered auto template
    document.querySelector('.tpl-item').click();
    await wait(1800);
    out.autoRan = (document.querySelector('.xterm-rows')?.textContent || '').includes('AUTO-RUN-OK');
    // insert-only template
    ta.focus();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', keyCode: 112, bubbles: true, cancelable: true }));
    await wait(600);
    const items = [...document.querySelectorAll('.tpl-item')];
    items.find((i) => i.textContent.includes('Только вставка')).click();
    await wait(800);
    out.inserted = (document.querySelector('.xterm-rows')?.textContent || '').slice(-80);
    return JSON.stringify(out);
  } catch (e) { return 'ERR ' + (e && e.message ? e.message : String(e)); }
})()
