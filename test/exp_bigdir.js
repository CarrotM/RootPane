(async () => {
  const t0 = performance.now();
  let rows = 0;
  for (let i = 0; i < 120; i++) {
    rows = document.querySelectorAll('.file-row').length;
    const foot = [...document.querySelectorAll('.pane-foot, .status')].map((e) => e.textContent).join(' ');
    if (/100\s?000|100000/.test(foot)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const foot = [...document.querySelectorAll('.pane-foot, .status')].map((e) => e.textContent).join(' | ');
  return JSON.stringify({ ms: Math.round(performance.now() - t0), rows, foot: foot.slice(0, 200) });
})()
