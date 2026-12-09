const { app } = require('electron');
app.on('ready', () => {
  try {
    const pty = require('node-pty');
    const p = pty.spawn(process.platform === 'win32' ? 'cmd.exe' : '/bin/sh', [], { cols: 80, rows: 24 });
    let got = '';
    p.onData((d) => { got += d; });
    setTimeout(() => { console.log('PTY_OK', JSON.stringify(got.slice(0, 40))); p.kill(); app.exit(0); }, 800);
  } catch (e) { console.log('PTY_ERR', e.message); app.exit(1); }
});
