const { spawn } = require('child_process');
const path = 'L:\\Проекты\\FZ_SSH\\.demo';

function run(label, init, cb) {
  const ps = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-Command', '-'], {
    cwd: path,
    env: { ...process.env, TERM: 'xterm-256color' },
    windowsHide: true
  });
  const chunks = [];
  ps.stdout.on('data', (d) => chunks.push(d));
  ps.stderr.on('data', (d) => chunks.push(d));
  ps.on('error', (e) => { console.log(label, 'SPAWN ERR', e.message); cb(); });
  if (init) ps.stdin.write(init + '\r\n');
  // send a command that contains non-ASCII typed text, to test input decoding
  setTimeout(() => ps.stdin.write('Write-Output "typed: привет"; Write-Output $PWD.Path\r\n'), 700);
  setTimeout(() => {
    const buf = Buffer.concat(chunks);
    console.log(label, '| utf8=', JSON.stringify(buf.toString('utf8').slice(0, 120)));
    try { ps.kill(); } catch (_) {}
    cb();
  }, 2500);
}

const A = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8';
const B = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Console]::InputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8';

run('A(out only)', A, () => {
  run('B(in+out)', B, () => process.exit(0));
});
