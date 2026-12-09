(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const row = [...document.querySelectorAll('.file-row')].find((r) => r.textContent.includes('banner.webp'));
  if (!row) return 'no banner row';
  row.click();
  await wait(120);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', keyCode: 114, which: 114, bubbles: true, cancelable: true }));
  await wait(2000);
  const overlay = document.querySelector('.overlay');
  const img = document.querySelector('.viewer-image');
  return JSON.stringify({
    overlay: !!overlay,
    head: overlay ? overlay.querySelector('.doc-name')?.textContent : null,
    hasImg: !!img,
    src: img ? String(img.getAttribute('src')).slice(0, 30) : null,
    naturalW: img ? img.naturalWidth : 0,
    body: overlay ? overlay.querySelector('.viewer-body')?.textContent?.slice(0, 120) : null
  });
})()
