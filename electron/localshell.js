'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const fsp = fs.promises;
const path = require('path');
const platform = require('./platform');

const sessions = new Map();
const completeCache = new Map();
let seq = 0;

const LINUX_SHIM = String.raw`
Remove-Item Alias:ls,cat,cp,mv,rm,md,rmdir,type -Force -ErrorAction SilentlyContinue
function global:__rp_mark { Write-Output ("__RP_CWD__" + (Get-Location).Path) }
function global:head {
  $n = 10; $paths = @(); $a = @($args)
  for ($i = 0; $i -lt $a.Count; $i++) {
    if ($a[$i] -eq '-n' -and $i + 1 -lt $a.Count) { $n = [int]$a[$i + 1]; $i++ }
    elseif ($a[$i] -match '^-n(\d+)$') { $n = [int]$Matches[1] }
    else { $paths += $a[$i] }
  }
  if ($paths.Count -gt 0) { foreach ($p in $paths) { Get-Content -LiteralPath $p -Encoding UTF8 -TotalCount $n } }
  else { $input | Select-Object -First $n }
}
function global:tail {
  $n = 10; $paths = @(); $a = @($args)
  for ($i = 0; $i -lt $a.Count; $i++) {
    if ($a[$i] -eq '-n' -and $i + 1 -lt $a.Count) { $n = [int]$a[$i + 1]; $i++ }
    elseif ($a[$i] -match '^-n(\d+)$') { $n = [int]$Matches[1] }
    else { $paths += $a[$i] }
  }
  if ($paths.Count -gt 0) { foreach ($p in $paths) { Get-Content -LiteralPath $p -Encoding UTF8 -Tail $n } }
  else { $input | Select-Object -Last $n }
}
function global:ls {
  $force = $false; $long = $false; $paths = @()
  foreach ($x in $args) {
    if ($x -eq '-la' -or $x -eq '-al' -or $x -eq '-ls') { $long = $true; $force = $true }
    elseif ($x -eq '-l') { $long = $true }
    elseif ($x -eq '-a') { $force = $true }
    else { $paths += $x }
  }
  if ($paths.Count -eq 0) { $paths = @('.') }
  foreach ($p in $paths) {
    if ($long) { Get-ChildItem -LiteralPath $p -Force:$force | Format-Table Mode, LastWriteTime, Length, Name -AutoSize | Out-String -Width 200 }
    else { Get-ChildItem -LiteralPath $p -Force:$force | ForEach-Object { $_.Name } }
  }
}
function global:ll { ls -la @args }
function global:cp { if ($args.Count -lt 2) { Write-Error 'cp: нужно указать источник и назначение'; return }; Copy-Item -LiteralPath $args[0] -Destination $args[1] -Recurse -Force }
function global:mv { if ($args.Count -lt 2) { Write-Error 'mv: нужно указать источник и назначение'; return }; Move-Item -LiteralPath $args[0] -Destination $args[1] -Force }
function global:rm { if ($args.Count -lt 1) { Write-Error 'rm: нужно указать путь'; return }; foreach ($p in $args) { if ($p -notmatch '^-') { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue } } }
function global:cat { if ($args.Count -eq 0) { $input } else { Get-Content -LiteralPath $args -Encoding UTF8 } }
function global:touch { foreach ($p in $args) { if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType File -Path $p | Out-Null } else { (Get-Item -LiteralPath $p).LastWriteTime = Get-Date } } }
function global:grep { $pattern = $args[0]; $paths = @($args[1..($args.Count - 1)]); if (-not $pattern) { Write-Error 'grep: нужен шаблон'; return }; if ($paths.Count -eq 0) { $input | Select-String -Pattern $pattern } else { Select-String -Pattern $pattern -Path $paths } }
function global:which { Get-Command $args -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source }
`;

function start({ cwd }) {
  const id = 'local_' + ++seq;
  const shell = platform.localShell();
  const workDir = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
  const child = spawn(shell.bin, shell.args, {
    cwd: workDir,
    windowsHide: true,
    env: { ...process.env, TERM: 'xterm-256color', ...(shell.flavor === 'posix' ? { PS1: '' } : {}) }
  });
  const ses = { id, child, buf: '', flavor: shell.flavor };
  sessions.set(id, ses);
  let outBuf = '';
  let outTimer = null;
  const flushOut = () => {
    outTimer = null;
    if (!outBuf) return;
    const chunk = outBuf;
    outBuf = '';
    if (ses.onData) ses.onData(chunk);
  };
  const send = (text) => {
    outBuf += String(text || '');
    if (!outTimer) outTimer = setTimeout(flushOut, 8);
  };
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  // bash без tty пишет две служебные строки — в терминале они только мешают
  const stripStartupNoise = (t) => String(t).split(String.fromCharCode(10)).filter((l) => !/^bash: (cannot set terminal process group|no job control)/.test(l)).join(String.fromCharCode(10));
  child.stdout.on('data', (d) => send(stripStartupNoise(d)));
  child.stderr.on('data', (d) => send(stripStartupNoise(d)));
  child.on('exit', () => {
    if (outTimer) { clearTimeout(outTimer); flushOut(); }
    sessions.delete(id);
    if (ses.onClose) ses.onClose();
  });
  child.on('error', (e) => send('\r\n[' + shell.name + '] ' + e.message + '\r\n'));

  if (shell.flavor === 'powershell') {
    const init = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$OutputEncoding = [System.Text.Encoding]::UTF8',
      LINUX_SHIM,
      'Write-Output "RootPane PowerShell ready. Linux-style commands: ls -la, cd, cp, mv, rm, head -n, tail -n, cat, grep"'
    ].join('\r\n');
    child.stdin.write(init + '\r\n');
  } else {
    const init = [
      // zsh не знает shopt — иначе в терминал летит ошибка и строка ломается
      "if [ -n \"$ZSH_VERSION\" ]; then alias ll='ls -la'; else shopt -s expand_aliases 2>/dev/null || true; alias ll='ls -la'; fi",
      "printf 'RootPane %s ready. cwd: %s\\n' \"$0\" \"$PWD\""
    ].join('\n');
    child.stdin.write(init + '\n');
  }
  return { id, cwd: workDir, flavor: shell.flavor, shellName: shell.name };
}

function write(id, data) {
  const s = sessions.get(id);
  if (!s) throw new Error('локальная сессия не активна');
  s.child.stdin.write(String(data));
  return true;
}

/** Прервать текущую команду: SIGINT всем потомкам шелла (сам шелл остаётся жив). */
function interrupt(id) {
  const ses = sessions.get(id);
  if (!ses || !ses.child || !ses.child.pid) return false;
  if (process.platform === 'win32') return false; // пайп не даёт сигнал, а убивать дерево нельзя
  const pid = ses.child.pid;
  try {
    const { execFileSync } = require('child_process');
    const out = execFileSync('ps', ['-Ao', 'pid=,ppid='], { encoding: 'utf8' });
    const kids = new Map();
    for (const line of out.split(String.fromCharCode(10))) {
      const m = line.trim().match(/^(\d+)\s+(\d+)$/);
      if (!m) continue;
      const child = Number(m[1]);
      const parent = Number(m[2]);
      if (!kids.has(parent)) kids.set(parent, []);
      kids.get(parent).push(child);
    }
    const targets = [];
    const walk = (root) => { for (const c of kids.get(root) || []) { targets.push(c); walk(c); } };
    walk(pid);
    for (const t of targets) { try { process.kill(t, 'SIGINT'); } catch (_) {} }
    return targets.length > 0;
  } catch (_) { return false; }
}

function close(id) {
  const s = sessions.get(id);
  if (s) { try { s.child.stdin.end(); s.child.kill(); } catch (_) {} sessions.delete(id); }
  return true;
}

function closeAll() {
  for (const id of [...sessions.keys()]) close(id);
}


/** One-shot command in a given directory (used by the command line and "open terminal here"). */
function run({ cwd, command, timeout = 120000 }) {
  const shell = platform.localShell();
  const target = cwd && fs.existsSync(cwd) ? cwd : undefined;
  return new Promise((resolve) => {
    let child;
    if (shell.flavor === 'powershell') {
      const b64 = Buffer.from(String(command || ''), 'utf8').toString('base64');
      const script = `$ErrorActionPreference='Continue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $c=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')); Invoke-Expression $c`;
      child = spawn(shell.bin, ['-NoLogo', '-NoProfile', '-Command', script], { cwd: target, windowsHide: true, env: { ...process.env } });
    } else {
      child = spawn(shell.bin, ['-lc', String(command || '')], { cwd: target, env: { ...process.env } });
    }
    let out = '', err = '';
    const timer = setTimeout(() => { try { child.kill(); } catch (_) {} }, timeout);
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code == null ? -1 : code, stdout: out, stderr: err }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stdout: out, stderr: String(e.message || e) }); });
  });
}

/** Bash-style path completion inside a local directory. */
async function complete({ cwd, prefix }) {
  const raw = String(prefix || '');
  const cacheKey = String(cwd || '') + '|' + raw;
  const hit = completeCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 1200) return hit.items;
  const cut = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf(String.fromCharCode(92)));
  let dirPart = cut >= 0 ? raw.slice(0, cut + 1) : '';
  if (dirPart === '~/' || dirPart === '~') dirPart = os.homedir() + '/';
  const base = cut >= 0 ? raw.slice(cut + 1) : raw;
  const baseDir = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
  const abs = path.isAbsolute(dirPart) ? dirPart : path.join(baseDir, dirPart || '.');
  let names = [];
  try { names = await fsp.readdir(abs, { withFileTypes: true }); } catch (_) { return []; }
  const low = base.toLowerCase();
  const out = [];
  for (const d of names) {
    if (!d.name.toLowerCase().startsWith(low)) continue;
    const isDir = d.isDirectory();
    out.push({ name: d.name, path: dirPart + d.name, isDir });
    if (out.length >= 200) break;
  }
  out.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
  if (completeCache.size > 50) completeCache.clear();
  completeCache.set(cacheKey, { at: Date.now(), items: out });
  return out;
}

module.exports = { start, write, interrupt, close, closeAll, sessions, run, complete };
