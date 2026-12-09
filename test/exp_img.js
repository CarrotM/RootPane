(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('banner.webp'));
  if (!row) return 'no banner row';
  row.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, which: 114, bubbles: true, cancelable: true }));
  await wait(1800);
  const img = document.querySelector('.viewer img');
  const err = document.querySelector('.viewer .viewer-error, .viewer .empty');
  return JSON.stringify({
    hasImg: !!img,
    src: img ? String(img.getAttribute('src')).slice(0, 40) : null,
    naturalW: img ? img.naturalWidth : 0,
    err: err ? err.textContent.slice(0, 120) : null,
    mode: document.querySelector('.viewer') ? 'viewer-open' : 'no-viewer'
  });
})()
