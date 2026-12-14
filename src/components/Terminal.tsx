import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import { Icon } from '../lib/icons';
import { api } from '../api';
import { applySuggestion, suggest, Suggestion } from '../lib/suggest';
import { TemplatesMenu, ScopedTemplate, TemplatesHandle } from './TemplatesMenu';
import { QuickCommands } from './QuickCommands';
import { normalizePosix, resolveRemote } from '../lib/uri';
import { matchSpec } from '../lib/keys';
import { Connection } from '../types';

type Props = {
  sessionId: string;
  connection: Connection;
  title: string;
  theme: 'dark' | 'light';
  fontSize: number;
  fontFamily: string;
  cursorBlink: boolean;
  homePath?: string;
  templates?: ScopedTemplate[];
  onManageTemplates?: () => void;
  quickOpen?: boolean;
  onToggleQuick?: () => void;
  onCwd?: (p: string) => void;
  onEditTemplate?: (t: ScopedTemplate) => void;
  groupColors?: Record<string, string>;
  quickWidth?: number;
  onQuickResize?: (w: number) => void;
  onClose: () => void;
  onReconnect?: () => void;
};

export function SshTerminal({ sessionId, connection, title, theme, fontSize, fontFamily, cursorBlink, homePath, templates: templatesProp, onManageTemplates, quickOpen = false, onToggleQuick, onCwd, onEditTemplate, groupColors = {}, quickWidth, onQuickResize, onClose, onReconnect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lineRef = useRef('');
  const sugRef = useRef<Suggestion[]>([]);
  const selRef = useRef(0);
  const navRef = useRef(false);
  const tplRef = useRef<TemplatesHandle | null>(null);
  const cwdRef = useRef(homePath || '~');
  const dirsRef = useRef<string[]>([]);
  const sugTimer = useRef<any>(null);
  const homeRef = useRef(homePath || '');
  const dirCacheRef = useRef<Map<string, { at: number; names: string[] }>>(new Map());
  const dirLoadingRef = useRef<Map<string, Promise<string[]>>>(new Map());

  const [sugg, setSugg] = useState<Suggestion[]>([]);
  const [sel, setSel] = useState(0);
  const [cwd, setCwd] = useState(homePath || '~');
  const [dirs, setDirs] = useState<string[]>([]);
  const [connected, setConnected] = useState(true);
  const histKey = 'fzssh.hist.' + connection.id;

  const history = useMemo<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(histKey) || '[]'); } catch { return []; }
  }, [histKey]);

  const templates: ScopedTemplate[] = templatesProp || (connection.templates || []).map((t) => ({ ...t, scope: 'profile' as const }));
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const connectionRef = useRef(connection);
  connectionRef.current = connection;

  const pushHist = (cmd: string) => {
    if (!cmd.trim()) return;
    try {
      const cur = JSON.parse(localStorage.getItem(histKey) || '[]');
      const next = [cmd, ...cur.filter((c: string) => c !== cmd)].slice(0, 300);
      localStorage.setItem(histKey, JSON.stringify(next));
    } catch (_) {}
  };

  const cacheKey = 'fzssh.dirs.' + connection.id;
  const saveCache = () => {
    try {
      const obj: any = {};
      let n = 0;
      for (const [k, v] of dirCacheRef.current) { if (Date.now() - v.at < 15 * 60 * 1000 && n < 80) { obj[k] = v; n++; } }
      localStorage.setItem(cacheKey, JSON.stringify(obj));
    } catch (_) {}
  };
  const dirAbs = (cwd: string, dirPart: string): string => {
    if (dirPart.startsWith('/')) return normalizePosix(dirPart);
    const base = cwd === '~' ? homeRef.current : cwd;
    if (!base) return '';
    const joined = (base === '/' ? '' : base.replace(/\/+$/, '')) + '/' + dirPart;
    return normalizePosix(joined);
  };
  const storeDirs = (dir: string, names: string[]) => {
    dirCacheRef.current.set(dir, { at: Date.now(), names });
    saveCache();
  };
  const refreshDirs = (path: string) => {
    const dir = path === '~' ? homeRef.current : dirAbs(path, '');
    if (!dir) return;
    const cached = dirCacheRef.current.get(dir);
    if (cached) {
      dirsRef.current = cached.names;
      setDirs(cached.names);
      if (Date.now() - cached.at < 45 * 1000) return;
    }
    if (dirLoadingRef.current.has(dir)) return;
    const p = api.ssh
      .complete({ sessionId, connection, cwd: dir, prefix: '' })
      .then((items: any[]) => {
        const ds = (items || []).map((it: any) => it.name + (it.isDir ? '/' : ''));
        storeDirs(dir, ds);
        const cur = cwdRef.current === '~' ? homeRef.current : dirAbs(cwdRef.current, '');
        if (cur === dir) { dirsRef.current = ds; setDirs(ds); }
        return ds;
      })
      .catch(() => [] as string[]);
    dirLoadingRef.current.set(dir, p);
    p.finally(() => dirLoadingRef.current.delete(dir));
  };

  useEffect(() => { if (homePath) homeRef.current = homePath; setCwd(homePath || '~'); cwdRef.current = homePath || '~'; }, [homePath]);
  useEffect(() => { onCwd?.(cwd); }, [cwd]);
  useEffect(() => { cwdRef.current = cwd; if (cwd) refreshDirs(cwd); }, [cwd]);
  useEffect(() => {
    let alive = true;
    // загружаем сохранённый кэш каталогов
    try {
      const raw = JSON.parse(localStorage.getItem(cacheKey) || '{}');
      for (const k of Object.keys(raw)) if (raw[k] && raw[k].names && Date.now() - raw[k].at < 15 * 60 * 1000) dirCacheRef.current.set(k, raw[k]);
    } catch (_) {}
    const t = setTimeout(async () => {
      try {
        const h = await api.ssh.home(sessionId);
        if (!alive) return;
        if (h && h !== '/') {
          homeRef.current = h;
          if (cwdRef.current === '~') { cwdRef.current = h; setCwd(h); }
        }
        const dir = homeRef.current || h;
        if (!dir) return;
        const cached = dirCacheRef.current.get(dir);
        if (cached) { dirsRef.current = cached.names; setDirs(cached.names); }
        const items: any[] = await api.ssh.complete({ sessionId, connection, cwd: dir, prefix: '' });
        if (!alive || !Array.isArray(items)) return;
        const ds = items.map((it) => it.name + (it.isDir ? '/' : ''));
        storeDirs(dir, ds);
        const cur = cwdRef.current === '~' ? homeRef.current : dirAbs(cwdRef.current, '');
        if (cur === dir) { dirsRef.current = ds; setDirs(ds); }
      } catch (_) {}
    }, 120);
    return () => { alive = false; clearTimeout(t); };
  }, [sessionId]);
  useEffect(() => { dirsRef.current = dirs; }, [dirs]);

  useEffect(() => {
    if (!hostRef.current) return;
    const term = new XTerm({
      allowProposedApi: true,
      cursorBlink,
      cursorStyle: 'bar',
      fontSize,
      fontFamily,
      lineHeight: 1.28,
      letterSpacing: 0,
      scrollback: 5000,
      convertEol: false,
      smoothScrollDuration: 0,
      theme: theme === 'dark' ? DARK : LIGHT
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    try { term.loadAddon(new WebLinksAddon((_e, uri) => api.app.openExternal(uri))); } catch (_) {}
    term.open(hostRef.current);
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => { try { webgl.dispose(); } catch (_) {} });
      term.loadAddon(webgl);
    } catch (_) {}
    fit.fit();
    term.focus();
    termRef.current = term;
    fitRef.current = fit;

    const send = (d: string) => { api.ssh.shellWriteFast(sessionId, d); };

    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      const swallow = () => { ev.preventDefault(); ev.stopPropagation(); };
      const items = sugRef.current;

      // Ctrl+K — очистка экрана терминала
      if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && (ev.key || '').toLowerCase() === 'k') {
        swallow();
        // Ctrl+L даёт шеллу очистить экран и перерисовать приглашение
        send('\x0c');
        term.focus();
        return false;
      }
      // хоткей быстрой команды работает только при фокусе в терминале
      const hk = templatesRef.current.find((t) => t && t.hotkey && matchSpec(ev, t.hotkey));
      if (hk) {
        swallow();
        runTemplate(hk.command);
        return false;
      }

      const altScreen = term.buffer.active.type === 'alternate';
      // в nano/mc/vim не вмешиваемся в клавиатуру
      if (altScreen) return true;
      // Tab is path completion, never focus navigation and never a suggestion picker
      if (ev.key === 'Tab') {
        if (ev.shiftKey) return true; // Shift+Tab keeps switching panes
        swallow();
        void completePath();
        return false;
      }
      // F1 opens the quick-command palette with search
      if (ev.key === 'F1') {
        swallow();
        const scr = hostRef.current?.querySelector('.xterm-screen') as HTMLElement | null;
        const r = (scr || hostRef.current)?.getBoundingClientRect();
        const t = termRef.current;
        if (r && t && t.cols && t.rows) {
          const cw = r.width / t.cols;
          const ch = r.height / t.rows;
          const x = r.left + t.buffer.active.cursorX * cw;
          const y = r.top + (t.buffer.active.cursorY - t.buffer.active.viewportY + 1) * ch;
          tplRef.current?.openAt(x, y);
        } else tplRef.current?.open();
        return false;
      }
      if (items.length) {
        if (ev.key === 'ArrowDown') {
          const n = (selRef.current + 1) % items.length;
          selRef.current = n; setSel(n); navRef.current = true;
          swallow();
          return false;
        }
        if (ev.key === 'ArrowUp') {
          const n = (selRef.current - 1 + items.length) % items.length;
          selRef.current = n; setSel(n); navRef.current = true;
          swallow();
          return false;
        }
        if (ev.key === 'Escape') { closeSug(); navRef.current = false; swallow(); return false; }
        if (ev.key === 'Enter') {
          // Enter must always run what is typed; suggestions are accepted with Tab or after arrow navigation
          if (navRef.current) { accept(items[selRef.current]); navRef.current = false; swallow(); return false; }
          closeSug();
          return true;
        }
      }
      if (ev.ctrlKey && (ev.code === 'KeyV' || ev.key.toLowerCase() === 'v')) {
        swallow();
        api.app.paste().then((t: string) => { if (t) term.paste(t); }).catch(() => {});
        return false;
      }
      if (ev.ctrlKey && !ev.altKey && ev.key.toLowerCase() === 'c') {
        const s = term.getSelection();
        if (s) {
          api.app.copy(s);
          term.clearSelection();
          return false;
        }
        // no selection -> let xterm send ^C (cancel the current line)
      }
      return true;
    });


    // замена текущей строки бэкспейсами: работает и там, где нет Ctrl+U
    const replaceLine = (next: string) => {
      const cur = lineRef.current;
      send(''.repeat(cur.length) + next);
      lineRef.current = next;
    };

    const completePath = async (): Promise<boolean> => {
      const line = lineRef.current;
      const m = line.match(/(\S*)$/);
      const token = m ? m[1] : '';
      const empty = token.length === 0;
      if (empty && !/\s$/.test(line)) return false;
      try {
        const cut0 = token.lastIndexOf('/');
        const dirPart0 = cut0 >= 0 ? token.slice(0, cut0 + 1) : '';
        const base0 = (cut0 >= 0 ? token.slice(cut0 + 1) : token).toLowerCase();
        const targetDir = dirAbs(cwdRef.current, dirPart0);
        const cachedDir = targetDir ? dirCacheRef.current.get(targetDir) : undefined;
        const srcNames = cachedDir ? cachedDir.names : (cut0 < 0 ? dirsRef.current : []);
        // локальный кэш каталога — без сетевого запроса
        let items: any[] = srcNames
          .filter((d) => d.toLowerCase().startsWith(base0))
          .map((d) => ({ name: d.replace(/\/$/, ''), path: dirPart0 + d, isDir: d.endsWith('/') }));
        if (!items.length) {
          try {
            items = await api.ssh.complete({ sessionId, connection, cwd: cwdRef.current, prefix: token });
          } catch (_) { items = []; }
          if (!items.length && srcNames.length) {
            items = srcNames
              .filter((d) => d.toLowerCase().startsWith(base0))
              .map((d) => ({ name: d.replace(/\/$/, ''), path: dirPart0 + d, isDir: d.endsWith('/') }));
          }
        }
        if (!items.length) return false;
        if (empty) {
          setSugg(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
          setSel(0);
          navRef.current = true;
          return true;
        }
        if (items.length === 1) {
          const it = items[0];
          const next = line.slice(0, line.length - token.length) + it.path + (it.isDir ? '/' : ' ');
          send('\x15' + next);
          lineRef.current = next;
          closeSug();
          return true;
        }

        // bash-like: insert the longest common prefix and keep the list open
        const paths = items.map((it) => it.path + (it.isDir ? '/' : ''));
        let cp = paths[0] || '';
        for (const p of paths) { let i = 0; while (i < cp.length && i < p.length && cp[i] === p[i]) i++; cp = cp.slice(0, i); }
        if (cp.length > token.length) {
          const newLine = line.slice(0, line.length - token.length) + cp;
          send('\u0015' + newLine);
          lineRef.current = newLine;
        }
        setSugg(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
        setSel(0);
        navRef.current = true;
        return true;

      } catch (_) {
        return false;
      }
    };

    const openSug = () => {
      const line = lineRef.current;
      const items = suggest(line, {
        history: (() => { try { return JSON.parse(localStorage.getItem(histKey) || '[]'); } catch { return []; } })(),
        templates: [],
        dirs
      });
      if (!items.length) return;
      setSugg(items); selRef.current = 0; setSel(0);
    };
    const closeSug = () => { setSugg([]); };
    const accept = (item?: Suggestion) => {
      if (!item) { closeSug(); return; }
      const line = lineRef.current;
      const endsWithSpace = /\s$/.test(line);
      const next = applySuggestion(line, item.text, endsWithSpace);
      send('\x15' + next);
      lineRef.current = next;
      closeSug();
    };
    (term as any).__openSug = openSug;
    (term as any).__closeSug = closeSug;

    term.onData((data) => {
      send(data);
      const line = lineRef.current;
      if (data === '\r' || data === '\n') {
        pushHist(line);
        const m = line.trim().match(/^cd(?:\s+(.+))?$/);
        if (m) setCwd((c) => resolveRemote(c === '~' ? (homeRef.current || '/') : c, m[1] || '~', homeRef.current || homePath));
        lineRef.current = '';
        setSugg([]);
        return;
      }
      if (data === '\x7f') { lineRef.current = line.slice(0, -1); }
      else if (data === '\x03' || data === '\x15') { lineRef.current = ''; setSugg([]); return; }
      else if (data === '\t') { return; }
      else if (data.startsWith('\x1b')) { return; }
      else if (!/[\x00-\x1f]/.test(data)) lineRef.current = line + data;
      if (sugTimer.current) clearTimeout(sugTimer.current);
      if (!term.buffer.active || term.buffer.active.type !== 'alternate') {
        if (lineRef.current.length >= 1 && lineRef.current.length <= 200) {
          const line = lineRef.current;
          if (sugTimer.current) clearTimeout(sugTimer.current);
          sugTimer.current = setTimeout(() => {
            if (lineRef.current !== line) return;
            const items = suggest(line, { history, templates: templatesRef.current, dirs: dirsRef.current });
            setSugg((prev) => {
              if (prev.length === items.length && prev.every((x, i) => x.text === items[i].text && x.type === items[i].type)) return prev;
              return items;
            });
            if (items.length) { selRef.current = 0; setSel(0); } else closeSug();
          }, 60);
        } else closeSug();
      }
    });

    const onAction = (ev: any) => {
      const d = ev && ev.detail;
      if (!d || d.id !== sessionId) return;
      if (d.action === 'copy') { const sel = term.getSelection(); if (sel) api.app.copy(sel); term.focus(); }
      else if (d.action === 'paste') { api.app.paste().then((t: string) => { if (t) term.paste(t); term.focus(); }).catch(() => {}); }
      else if (d.action === 'selectAll') { term.selectAll(); term.focus(); }
      else if (d.action === 'clear') { send('\x0c'); term.focus(); }
      else if (d.action === 'root') { send('sudo su -\r'); term.focus(); }
    };
    window.addEventListener('rp-term-action', onAction as any);

    const offData = api.events.termData((p: any) => {
      if (p.id === sessionId) {
        term.write(p.data);
        if (term.buffer.active && term.buffer.active.type === 'alternate' && sugRef.current.length) { setSugg([]); }
      }
    });
    const offClosed = api.events.termClosed((p: any) => {
      if (p.id === sessionId) {
        setConnected(false);
        term.write('\r\n\x1b[38;5;203m[соединение закрыто]\x1b[0m\r\n');
      }
    });

    const ro = new ResizeObserver(() => {
      try {
        fit.fit();
        api.ssh.shellResize(sessionId, term.cols, term.rows);
      } catch (_) {}
    });
    ro.observe(hostRef.current);

    return () => {
      if (sugTimer.current) clearTimeout(sugTimer.current);
      window.removeEventListener('rp-term-action', onAction as any);
      ro.disconnect();
      offData();
      offClosed();
      term.dispose();
      termRef.current = null;
      api.ssh.shellClose(sessionId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.fontSize = fontSize;
      termRef.current.options.fontFamily = fontFamily;
      termRef.current.options.theme = theme === 'dark' ? DARK : LIGHT;
      setTimeout(() => fitRef.current?.fit(), 30);
    }
  }, [fontSize, fontFamily, theme]);

  useEffect(() => { sugRef.current = sugg; selRef.current = sel; }, [sugg, sel]);

  const subst = (cmd: string) => cmd.replace(/\{\{path\}\}/g, cwdRef.current === '~' ? (homeRef.current || homePath || '.') : cwdRef.current);

  const runTemplate = (cmd: string) => {
    const text = subst(cmd);
    api.ssh.shellWrite(sessionId, text + String.fromCharCode(13));
    if (termRef.current) termRef.current.focus();
  };

  const insertTemplate = (cmd: string) => {
    const text = subst(cmd);
    api.ssh.shellWrite(sessionId, text);
    lineRef.current += text;
    if (termRef.current) termRef.current.focus();
  };

  return (
    <div className="term-wrap">
      <div className="term-toolbar">
        <Icon name="terminal" size={13} />
        <span className="mono" style={{ color: 'var(--text-soft)' }}>{connection.user}@{connection.host}</span>
        <span className="sep" />
        <span className="mono" title="Текущий каталог">{cwd}</span>
        <span className="grow" style={{ flex: 1 }} />
        <span className="sep" />
        <TemplatesMenu
          ref={tplRef}
          templates={templates}
          cwd={cwd}
          onManage={onManageTemplates}
          onPick={(t, send) => (send ? runTemplate(t.command) : insertTemplate(t.command))}
          onCloseFocus={() => termRef.current?.focus()}
        />
        <button className={'icon-btn sm' + (quickOpen ? ' active' : '')} title={quickOpen ? 'Скрыть быстрые команды' : 'Быстрые команды'} onClick={() => onToggleQuick?.()}>
          <Icon name="sparkles" size={13} />
        </button>
        <button className="tpl-chip" title="Подсказки по Tab" onClick={() => { const t = termRef.current as any; t?.__openSug?.(); }}>
          <Icon name="info" size={11} />Tab
        </button>
      </div>
      <div className="term-main">
        {!connected && (
        <div className="term-reconnect">
          <span>Соединение потеряно</span>
          <button className="btn sm primary" onClick={() => onReconnect?.()}>Переподключиться</button>
        </div>
      )}
      <div className="term-xterm" ref={hostRef} onClick={() => termRef.current?.focus()} />
        <QuickCommands
          templates={templates}
          open={!!quickOpen}
          onHide={() => onToggleQuick?.()}
          onManage={onManageTemplates}
          onPick={(t, sendNow) => (sendNow ? runTemplate(t.command) : insertTemplate(t.command))}
          onEdit={onEditTemplate}
          onRunSudo={(t) => { api.ssh.shellWriteFast(sessionId, 'sudo ' + t.command + '\r'); termRef.current?.focus(); }}
          groupColors={groupColors}
          width={quickWidth}
          onResize={onQuickResize}
        />
      </div>
      {sugg.length > 0 && (
        <div className="sugg-pop">
          {sugg.map((s, i) => (
            <div key={s.text + i} className={'sugg-item' + (i === sel ? ' sel' : '')} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); }}>
              <span className="si">
                <Icon name={s.type === 'tpl' ? 'sparkles' : s.type === 'hist' ? 'clock' : s.type === 'path' ? 'folder' : s.type === 'cmd' ? 'terminal' : 'chevron-right'} size={12} />
              </span>
              <span>{s.text}</span>
              {s.hint && <span className="hint">{s.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function shq(s: string) { return `'${String(s).replace(/'/g, `'\\''`)}'`; }

const DARK = {
  background: '#0a0d12',
  foreground: '#dfe5ee',
  cursor: '#5b9dff',
  cursorAccent: '#0a0d12',
  selectionBackground: 'rgba(91,157,255,0.28)',
  black: '#1b1f29',
  red: '#ff7b7b',
  green: '#4ee0a8',
  yellow: '#f5c76b',
  blue: '#6fa8ff',
  magenta: '#c9a2ff',
  cyan: '#66e3d0',
  white: '#e8ecf4',
  brightBlack: '#6b7484',
  brightRed: '#ff9c9c',
  brightGreen: '#7ceec1',
  brightYellow: '#ffd98f',
  brightBlue: '#9cc4ff',
  brightMagenta: '#ddc0ff',
  brightCyan: '#96f0e3',
  brightWhite: '#ffffff'
};

const LIGHT = {
  background: '#ffffff',
  foreground: '#101828',
  cursor: '#2f7ef0',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(47,126,240,0.22)',
  black: '#344054',
  red: '#d64545',
  green: '#0f9d68',
  yellow: '#a86a12',
  blue: '#1f6fe0',
  magenta: '#7c3aed',
  cyan: '#0e7490',
  white: '#f2f4f7',
  brightBlack: '#667085',
  brightRed: '#b42318',
  brightGreen: '#087443',
  brightYellow: '#854d0e',
  brightBlue: '#1a56b8',
  brightMagenta: '#5b21b6',
  brightCyan: '#155e75',
  brightWhite: '#0b1220'
};
