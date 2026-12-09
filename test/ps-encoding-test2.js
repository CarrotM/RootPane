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
  ps.on('error', (e) => { console.log(label, 'SPAWN ERR', e.message); cb(); });
  if (init) ps.stdin.write(init + '\r\n');
  setTimeout(() => ps.stdin.write('Write-Output "HELLO-ASCII"; Write-Output $PWD.Path\r\n'), 600);
  setTimeout(() => {
    const buf = Buffer.concat(chunks);
    console.log(label, 'hex=', buf.slice(0, 20).toString('hex'), '| utf8=', JSON.stringify(buf.toString('utf8').slice(0, 80)));
    try { ps.kill(); } catch (_) {}
    cb();
  }, 2400);
}

const A = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8';
const B = '$w = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object System.Text.UTF8Encoding($false))); $w.AutoFlush = $true; [Console]::SetOut($w)';

run('A(OutputEncoding)', A, () => {
  run('B(SetOut)', B, () => {
    run('C(default)', '', () => process.exit(0));
  });
});
