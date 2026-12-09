'use strict';
// Проверяем POSIX-ветку localshell на реальном bash (git-bash), подменив платформу.
const platform = require('../electron/platform');
platform.localShell = () => ({ bin: process.env.BASH_BIN || 'C:/Program Files/Git/bin/bash.exe', args: [], flavor: 'posix', name: 'bash' });
const local = require('../electron/localshell');

(async () => {
  const r = local.start({ cwd: process.cwd() });
  let buf = '';
  local.sessions.get(r.id).onData = (d) => { buf += d; };
  await new Promise((res) => setTimeout(res, 700));
  local.write(r.id, 'pwd' + String.fromCharCode(10) + 'echo "__RP_CWD__$PWD"' + String.fromCharCode(10));
  await new Promise((res) => setTimeout(res, 900));
  const marker = /__RP_CWD__(.+)/.exec(buf);
  local.close(r.id);
  const ok = !!(marker && marker[1].trim().length);
  console.log(JSON.stringify({ flavor: r.flavor, shellName: r.shellName, markerSeen: ok, cwd: marker ? marker[1].trim() : null, sample: buf.replace(/\r/g, '').slice(0, 160) }));
  process.exit(ok ? 0 : 1);
})();
