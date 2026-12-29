import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import { Icon } from '../lib/icons';
import { api } from '../api';
import { applySuggestion, ghostCompletion, suggest, GhostCompletion, Suggestion } from '../lib/suggest';
import { loadCmdStats, recordCommand } from '../lib/cmdMemory';
import { InlineHint, termCursorPoint, useCaretPopup } from './InlineHint';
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
  initialCwd?: string;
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

type TabState = { start: number; end: number; items: any[]; idx: number; quote: string; prefix: string };

function findTokenStart(line: string, pos: number): { start: number; quote: string } {
  // незакрытая кавычка перед курсором (путь с пробелами)
  let q = ''; let open = -1;
  for (let i = 0; i < pos; i++) {
    const c = line[i];
    if (q) { if (c === q) { q = ''; open = -1; } }
    else if (c === '"' || c === "'") {
      if (i === 0 || /\s/.test(line[i - 1]) || line[i - 1] === '=') { q = c; open = i; }
    }
  }
  if (q && open >= 0) return { start: open, quote: q };
  let st = pos;
  while (st > 0 && !/\s/.test(line[st - 1])) st--;
  let quote = '';
  if (st < pos && (line[st] === '"' || line[st] === "'")) quote = line[st];
  return { start: st, quote };
}

const PATH_COMMANDS = /^(?:cd|ls|ll|la|cat|less|more|tail|head|vim|vi|nano|cp|mv|rm|mkdir|rmdir|touch|ln|chmod|chown|find|du|stat|file|scp|rsync|tar|zip|unzip)\b/;

export function SshTerminal({ sessionId, connection, title, theme, fontSize, fontFamily, cursorBlink, homePath, initialCwd, templates: templatesProp, onManageTemplates, quickOpen = false, onToggleQuick, onCwd, onEditTemplate, groupColors = {}, quickWidth, onQuickResize, onClose, onReconnect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lineRef = useRef('');
  const cursorRef = useRef(0);
  const ghostInfoRef = useRef<GhostCompletion | null>(null);
  const histIdxRef = useRef(-1);
  const outputTailRef = useRef('');
  const sudoMuteUntilRef = useRef(0);
  const sudoAskOpenRef = useRef(false);
  const sendRef = useRef<(d: string) => void>(() => {});
  const sugRef = useRef<Suggestion[]>([]);
  const selRef = useRef(0);
  const navRef = useRef(false);
  const tplRef = useRef<TemplatesHandle | null>(null);
  const cwdRef = useRef(initialCwd || homePath || '~');
  const dirsRef = useRef<string[]>([]);
  const sugTimer = useRef<any>(null);
  const homeRef = useRef(homePath || '');
  const dirCacheRef = useRef<Map<string, { at: number; names: string[] }>>(new Map());
  const dirLoadingRef = useRef<Map<string, Promise<string[]>>>(new Map());
  const tabRef = useRef<TabState | null>(null);

  const [sugg, setSugg] = useState<Suggestion[]>([]);
  const [ghost, setGhost] = useState('');
  const [sudoAsk, setSudoAsk] = useState<{ x: number; y: number } | null>(null);
  const [sel, setSel] = useState(0);
  const sugPos = useCaretPopup(hostRef, termRef, sugg.length > 0);
  const [cwd, setCwd] = useState(initialCwd || homePath || '~');
  const [dirs, setDirs] = useState<string[]>([]);
  const [connected, setConnected] = useState(true);
  const histKey = 'fzssh.hist.' + connection.id;

  const readHist = (): string[] => {
    try { return JSON.parse(localStorage.getItem(histKey) || '[]'); } catch { return []; }
  };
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
    recordCommand(cmd);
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

  useEffect(() => {
    if (!homePath) return;
    homeRef.current = homePath;
    if (!cwdRef.current || cwdRef.current === '~') { cwdRef.current = homePath; setCwd(homePath); }
  }, [homePath]);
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
    (window as any).__rpTerms = (window as any).__rpTerms || {};
    (window as any).__rpTerms[sessionId] = { term, host: hostRef.current };
    (term as any).__rpState = () => ({ line: lineRef.current, cursor: cursorRef.current, ghost: ghostInfoRef.current?.hint || '' });

    const send = (d: string) => { api.ssh.shellWriteFast(sessionId, d); };
    sendRef.current = send;
    const pasteClip = () => {
      const anyApi: any = window.api;
      const doText = () => api.app.paste().then((t: string) => { if (t) term.paste(t); }).catch(() => {});
      if (anyApi?.app?.clipboardFiles) {
        anyApi.app.clipboardFiles().then((files: string[]) => {
          if (files && files.length) {
            window.dispatchEvent(new CustomEvent('rp-paste-files', { detail: {
              files, kind: 'ssh', sessionId, cwd: cwdRef.current, label: cwdRef.current,
              connection: connectionRef.current, homePath: homeRef.current
            } }));
          } else doText();
        }).catch(doText);
      } else doText();
    };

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
      // Tab: дополнение пути на сервере (как в терминале); серую подсказку принимаем для команд/аргументов.
      if (ev.key === 'Tab') {
        if (ev.shiftKey) return true; // Shift+Tab keeps switching panes
        swallow();
        const curLine = lineRef.current;
        const tail = (curLine.match(/(\S*)$/) || ['', ''])[1] || '';
        const isPathContext = /[\/~]/.test(tail) || PATH_COMMANDS.test(curLine.trim());
        if (ghostInfoRef.current && cursorRef.current === curLine.length && !isPathContext) acceptGhost();
        else { setSugg([]); void completePath(); }
        return false;
      }
      // F1 opens the quick-command palette with search
      if (ev.key === 'F1') {
        swallow();
        const pt = termCursorPoint(hostRef.current, term);
        if (pt) tplRef.current?.openAt(pt.x + pt.w, pt.y + pt.h);
        else tplRef.current?.open();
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
      // Стрелки вверх/вниз без открытого списка листают локальную историю команд:
      // строка остаётся синхронизированной, поэтому подсказки не теряют контекст.
      if (!items.length && ev.key === 'ArrowUp' && !ev.altKey) { swallow(); navHistory(-1); return false; }
      if (!items.length && ev.key === 'ArrowDown' && !ev.altKey) { swallow(); navHistory(1); return false; }
      if (ev.key === 'ArrowRight' && !ev.altKey && !ev.ctrlKey) {
        swallow();
        if (ghostInfoRef.current && cursorRef.current === lineRef.current.length) acceptGhost();
        else if (cursorRef.current < lineRef.current.length) { cursorRef.current++; send('\x1b[C'); refreshGhost(0); }
        else send('\x1b[C');
        return false;
      }
      if (ev.key === 'ArrowLeft' && !ev.altKey && !ev.ctrlKey) {
        swallow();
        if (cursorRef.current > 0) { cursorRef.current--; send('\x1b[D'); refreshGhost(0); }
        else send('\x1b[D');
        return false;
      }
      if (ev.ctrlKey && (ev.code === 'KeyV' || ev.key.toLowerCase() === 'v')) {
        swallow();
        pasteClip();
        return false;
      }
      if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && (ev.code === 'KeyC' || ev.key.toLowerCase() === 'c')) {
        const s = term.getSelection();
        if (s) {
          swallow();
          api.app.copy(s);
          term.clearSelection();
          term.focus();
          return false;
        }
        // нет выделения -> стандартное поведение Ctrl+C: прерываем строку/команду (^C) и очищаем ввод
        swallow();
        send('\x03');
        lineRef.current = ''; cursorRef.current = 0; histIdxRef.current = -1; tabRef.current = null;
        ghostInfoRef.current = null; setGhost(''); setSugg([]);
        return false;
      }
      return true;
    });

    // замена текущей строки: Ctrl+U (до начала) + Ctrl+K (до конца) — работает и при курсоре в середине
    const replaceRemoteLine = (next: string) => {
      send('\x15\x0b' + next);
      lineRef.current = next;
      cursorRef.current = next.length;
    };
    const replaceLine = (next: string) => replaceRemoteLine(next);

    const refreshGhost = (delay = 35) => {
      if (sugTimer.current) clearTimeout(sugTimer.current);
      const applyGhost = () => {
        if (term.buffer.active && term.buffer.active.type === 'alternate') {
          ghostInfoRef.current = null; setGhost(''); return;
        }
        const lineNow = lineRef.current;
        const cur = cursorRef.current;
        if (cur !== lineNow.length || lineNow.length < 1 || lineNow.length > 300) {
          ghostInfoRef.current = null; setGhost(''); return;
        }
        const g = ghostCompletion(lineNow, cur, {
          history: readHist(),
          templates: templatesRef.current,
          dirs: dirsRef.current,
          stats: loadCmdStats()
        });
        ghostInfoRef.current = g;
        const nextHint = g?.hint || '';
        setGhost((prev) => (prev === nextHint ? prev : nextHint));
      };
      if (delay <= 0) applyGhost();
      else sugTimer.current = setTimeout(applyGhost, delay);
    };

    const acceptGhost = () => {
      const g = ghostInfoRef.current;
      if (!g) return;
      replaceRemoteLine(g.next);
      ghostInfoRef.current = null;
      setGhost('');
      setSugg([]);
      if (termRef.current) termRef.current.focus();
    };

    const navHistory = (dir: -1 | 1) => {
      const h = readHist();
      if (!h.length) return;
      const prev = histIdxRef.current;
      const nextIdx = dir < 0 ? Math.min(h.length - 1, prev + 1) : Math.max(-1, prev - 1);
      histIdxRef.current = nextIdx;
      replaceRemoteLine(nextIdx === -1 ? '' : h[nextIdx]);
      setSugg([]);
      refreshGhost(0);
    };

    const formatCompletion = (it: any, quote: string, cycling: boolean): string => {
      const rawPath = String(it.path || '');
      const isDir = !!it.isDir;
      const needsQuotes = !!quote || /[\s()\[\]{}&;]/.test(rawPath);
      if (needsQuotes) {
        const q = quote || '"';
        if (q === "'") {
          const esc = rawPath.replace(/'/g, "'\\''");
          return "'" + esc + (isDir ? (rawPath.endsWith('/') ? '' : '/') : "'" + (cycling ? '' : ' '));
        }
        if (isDir) return q + rawPath + (rawPath.endsWith('/') ? '' : '/');
        return q + rawPath + q + (cycling ? '' : ' ');
      }
      return rawPath + (isDir ? '/' : (cycling ? '' : ' '));
    };

    const completePath = async (): Promise<boolean> => {
      const line = lineRef.current;
      const cur = cursorRef.current;
      const tk = findTokenStart(line, cur);
      const rawToken = line.slice(tk.start, cur);
      const prefix = rawToken.replace(/^["']/, '').replace(/["']$/, '');
      const afterSpace = cur > 0 && /\s/.test(line[cur - 1]);
      if (!prefix && !afterSpace) return false;
      const before = line.slice(0, tk.start).trim();
      const cmd = line.trim().split(/\s+/)[0] || '';
      const pathLike = /[\/~]/.test(prefix) || prefix.startsWith('.');
      // имя команды дополняем подсказками/шеллом, а не файлами из каталога
      if (!before && !pathLike) return false;
      if (before && !pathLike && !PATH_COMMANDS.test(cmd)) return false;

      // повторное нажатие Tab — перебираем кандидатов
      const tab = tabRef.current;
      if (tab && tab.items.length && cur === tab.end) {
        const idx = (tab.idx + 1) % tab.items.length;
        const it = tab.items[idx];
        const text = formatCompletion(it, tab.quote, true);
        const next = line.slice(0, tab.start) + text + line.slice(tab.end);
        replaceRemoteLine(next);
        const end = tab.start + text.length;
        cursorRef.current = end;
        tabRef.current = { ...tab, idx, end };
        ghostInfoRef.current = null; setGhost('');
        setSugg(tab.items.map((x: any) => ({ text: String(x.path || '') + (x.isDir ? '/' : ''), hint: x.isDir ? 'каталог' : 'файл', type: 'path' as const })));
        selRef.current = idx; setSel(idx); navRef.current = false;
        return true;
      }

      try {
        let callPrefix = prefix;
        const useTilde = prefix === '~' || prefix.startsWith('~/');
        const home = homeRef.current;
        if (useTilde && home) callPrefix = home + prefix.slice(1);
        let items: any[] = await api.ssh.complete({ sessionId, connection: connectionRef.current, cwd: cwdRef.current, prefix: callPrefix });
        if (!Array.isArray(items)) items = [];
        if (useTilde && home) {
          items = items.map((it: any) => {
            const p = String(it.path || '');
            const mapped = p === home ? '~' : (p.startsWith(home + '/') ? '~' + p.slice(home.length) : p);
            return { ...it, path: mapped };
          });
        }
        if (!items.length) { tabRef.current = null; setSugg([]); return false; }
        const suggestItems = items.map((it: any) => ({ text: String(it.path || '') + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'path' as const }));
        if (!prefix) {
          tabRef.current = { start: tk.start, end: cur, items, idx: -1, quote: tk.quote, prefix };
          ghostInfoRef.current = null; setGhost('');
          setSugg(suggestItems); selRef.current = 0; setSel(0); navRef.current = false;
          return true;
        }
        if (items.length === 1) {
          const text = formatCompletion(items[0], tk.quote, false);
          const next = line.slice(0, tk.start) + text + line.slice(cur);
          replaceRemoteLine(next);
          tabRef.current = null;
          ghostInfoRef.current = null; setGhost('');
          closeSug();
          refreshGhost(0);
          return true;
        }
        // несколько совпадений: вставляем общий префикс и открываем список (Tab циклит кандидатов)
        const paths = items.map((it: any) => String(it.path || ''));
        let cp = paths[0] || '';
        for (const p of paths) { let i = 0; while (i < cp.length && i < p.length && cp[i] === p[i]) i++; cp = cp.slice(0, i); }
        const effQuote = tk.quote || (/[\s()\[\]{}&;]/.test(cp) ? '"' : '');
        if (cp.length > prefix.length) {
          const next = line.slice(0, tk.start) + effQuote + cp + line.slice(cur);
          replaceRemoteLine(next);
        }
        const end = cursorRef.current;
        tabRef.current = { start: tk.start, end, items, idx: -1, quote: effQuote, prefix };
        ghostInfoRef.current = null; setGhost('');
        setSugg(suggestItems); selRef.current = 0; setSel(0); navRef.current = false;
        return true;
      } catch (_) {
        tabRef.current = null;
        return false;
      }
    };

    const openSug = () => {
      const line = lineRef.current;
      const items = suggest(line, {
        history: readHist(),
        templates: templatesRef.current,
        dirs: dirsRef.current,
        stats: loadCmdStats()
      });
      if (!items.length) return;
      setSugg(items); selRef.current = 0; setSel(0);
    };
    const closeSug = () => { setSugg([]); navRef.current = false; };
    const accept = (item?: Suggestion) => {
      if (!item) { closeSug(); return; }
      const line = lineRef.current;
      const endsWithSpace = /\s$/.test(line);
      const next = applySuggestion(line, item.text, endsWithSpace);
      replaceRemoteLine(next);
      closeSug();
      refreshGhost(0);
    };
    (term as any).__openSug = openSug;
    (term as any).__closeSug = closeSug;
    (term as any).__ghost = () => ghostInfoRef.current;
    (term as any).__acceptGhost = acceptGhost;
    (term as any).__acceptItem = accept;

    term.onData((data) => {
      send(data);
      tabRef.current = null;
      const line = lineRef.current;
      let cur = cursorRef.current;
      if (data === '\r' || data === '\n') {
        pushHist(line);
        const m = line.trim().match(/^cd(?:\s+(.+))?$/);
        if (m) setCwd((c) => resolveRemote(c === '~' ? (homeRef.current || '/') : c, m[1] || '~', homeRef.current || homePath));
        lineRef.current = ''; cursorRef.current = 0; histIdxRef.current = -1;
        ghostInfoRef.current = null; setGhost(''); setSugg([]);
        outputTailRef.current = '';
        setSudoAsk(null);
        return;
      }
      if (data === '\x7f' || data === '\b') {
        if (cur > 0) { lineRef.current = line.slice(0, cur - 1) + line.slice(cur); cursorRef.current = cur - 1; }
        histIdxRef.current = -1;
      } else if (data === '\x03') {
        lineRef.current = ''; cursorRef.current = 0; histIdxRef.current = -1;
        ghostInfoRef.current = null; setGhost(''); setSugg([]); setSudoAsk(null);
        return;
      } else if (data === '\x15') { // Ctrl+U — удалить до курсора
        lineRef.current = line.slice(cur); cursorRef.current = 0; histIdxRef.current = -1;
      } else if (data === '\x0b') { // Ctrl+K — удалить после курсора
        lineRef.current = line.slice(0, cur); histIdxRef.current = -1;
      } else if (data === '\x17') { // Ctrl+W — удалить слово слева
        let i = cur;
        while (i > 0 && /\s/.test(line[i - 1])) i--;
        while (i > 0 && !/\s/.test(line[i - 1])) i--;
        lineRef.current = line.slice(0, i) + line.slice(cur); cursorRef.current = i; histIdxRef.current = -1;
      } else if (data === '\x01') { cursorRef.current = 0; }
      else if (data === '\x05') { cursorRef.current = line.length; }
      else if (data === '\t') { return; }
      else if (data === '\x1b[3~') { // Delete
        if (cur < line.length) lineRef.current = line.slice(0, cur) + line.slice(cur + 1);
        histIdxRef.current = -1;
      } else if (data === '\x1b[D') { if (cur > 0) cursorRef.current = cur - 1; }
      else if (data === '\x1b[C') { if (cur < line.length) cursorRef.current = cur + 1; }
      else if (data === '\x1b[H' || data === '\x1bOH' || data === '\x1b[1~') { cursorRef.current = 0; }
      else if (data === '\x1b[F' || data === '\x1bOF' || data === '\x1b[4~') { cursorRef.current = line.length; }
      else if (data.startsWith('\x1b')) { return; }
      else if (!/[\x00-\x1f]/.test(data)) {
        if (/[\r\n]/.test(data)) {
          const seg = data.split(/\r?\n/);
          lineRef.current = seg[seg.length - 1];
          cursorRef.current = lineRef.current.length;
        } else {
          lineRef.current = line.slice(0, cur) + data + line.slice(cur);
          cursorRef.current = cur + data.length;
        }
        histIdxRef.current = -1;
      } else {
        return;
      }
      refreshGhost(35);
    });

    const onAction = (ev: any) => {
      const d = ev && ev.detail;
      if (!d || d.id !== sessionId) return;
      if (d.action === 'copy') { const sel = term.getSelection(); if (sel) api.app.copy(sel); term.focus(); }
      else if (d.action === 'paste') { pasteClip(); term.focus(); }
      else if (d.action === 'selectAll') { term.selectAll(); term.focus(); }
      else if (d.action === 'clear') { send('\x0c'); term.focus(); }
      else if (d.action === 'root') { send('sudo su -\r'); term.focus(); }
    };
    window.addEventListener('rp-term-action', onAction as any);

    const stripAnsi = (s: string) => s
      .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
      .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, '')
      .replace(/\x1b[()][A-Za-z0-9]/g, '')
      .replace(/\r/g, '').replace(/\x07/g, '');
    const sudoPromptRe = /(?:\[sudo\][^\n]{0,160}:|password\s+for\s+[^\n:]{1,100}:|пароль\s+для\s+[^\n:]{1,100}:|(?:^|\n)\s*пароль[^\n:]{0,80}:)\s*$/i;
    const detectSudoPrompt = () => {
      if (sudoAskOpenRef.current || Date.now() <= sudoMuteUntilRef.current) return;
      const pw = connectionRef.current?.sudoPassword || connectionRef.current?.password;
      if (!pw) return;
      let tail = stripAnsi(outputTailRef.current).slice(-500);
      // Последние строки экрана xterm точнее, чем сырой поток: ANSI-перерисовка и перенос строки не мешают.
      try {
        const b = term.buffer.active;
        if (b && b.type !== 'alternate') {
          const end = b.baseY + b.cursorY;
          const lines: string[] = [];
          for (let i = Math.max(0, end - 3); i <= end; i++) {
            const ln = b.getLine(i);
            if (ln) lines.push(ln.translateToString(true));
          }
          tail = stripAnsi(tail + '\n' + lines.join('\n'));
        }
      } catch (_) {}
      // Сырой поток точнее буфера xterm: буфер может ещё показывать старый приглашающий текст,
      // когда ответ на пароль уже пришёл и приглашение sudo фактически закрыто.
      const rawTail = stripAnsi(outputTailRef.current).replace(/\x07/g, '').slice(-800).replace(/\s+$/, '');
      const matched = sudoPromptRe.test(rawTail) ? rawTail : '';
      if (!matched) return;
      if (!/\[sudo\]|sudo|password\s+for|пароль\s+для/i.test(matched)) return;
      const pt = termCursorPoint(hostRef.current, term);      sudoAskOpenRef.current = true;
      setSudoAsk({ x: pt ? pt.x : window.innerWidth / 2, y: pt ? pt.y : window.innerHeight / 2 });
    };
    const offData = api.events.termData((p: any) => {
      if (p.id === sessionId) {
        term.write(p.data);
        if (term.buffer.active && term.buffer.active.type === 'alternate' && sugRef.current.length) { setSugg([]); }
        const raw = String(p.data || '');
        outputTailRef.current = (outputTailRef.current + raw).slice(-2000);
        detectSudoPrompt();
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
      if ((window as any).__rpTerms) delete (window as any).__rpTerms[sessionId];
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
    lineRef.current = lineRef.current.slice(0, cursorRef.current) + text + lineRef.current.slice(cursorRef.current);
    cursorRef.current += text.length;
    if (termRef.current) termRef.current.focus();
  };

  const confirmSudoInsert = () => {
    const pw = connectionRef.current?.sudoPassword || connectionRef.current?.password;
    if (!pw) return;
    sendRef.current(pw + '\r');
    sudoAskOpenRef.current = false;
    setSudoAsk(null);
    outputTailRef.current = '';
    lineRef.current = ''; cursorRef.current = 0;
    ghostInfoRef.current = null; setGhost('');
    setTimeout(() => termRef.current?.focus(), 30);
  };
  const cancelSudoInsert = () => {
    sudoAskOpenRef.current = false;
    sudoMuteUntilRef.current = Date.now() + 2500;
    outputTailRef.current = '';
    setSudoAsk(null);
    setTimeout(() => termRef.current?.focus(), 30);
  };

  useEffect(() => {
    if (!sudoAsk) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        confirmSudoInsert();
      } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        cancelSudoInsert();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sudoAsk]);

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
        <button data-hotkey="term.quick" className={'icon-btn sm' + (quickOpen ? ' active' : '')} title={quickOpen ? 'Скрыть быстрые команды' : 'Быстрые команды'} onClick={() => onToggleQuick?.()}>
          <Icon name="sparkles" size={13} />
        </button>
        <button data-hotkey="term.suggest" className="tpl-chip" title="Подсказки по Tab" onClick={() => { const t = termRef.current as any; t?.__openSug?.(); }}>
          <Icon name="info" size={11} />Tab
        </button>
      </div>
      <div className="term-main" ref={mainRef}>
        {!connected && (
        <div className="term-reconnect">
          <span className="tr-ico"><Icon name="warning" size={15} /></span>
          <span className="tr-text"><b>Соединение потеряно</b><small>Сессия закрыта сервером или сеть недоступна</small></span>
          <button data-hotkey="term.reconnect" className="tr-btn" onClick={() => onReconnect?.()}><Icon name="refresh" size={13} />Переподключиться</button>
        </div>
      )}
      <div className="term-xterm" ref={hostRef} onClick={() => termRef.current?.focus()} />
      <InlineHint hostRef={hostRef} baseRef={mainRef} termRef={termRef as any} text={ghost} theme={theme} fontSize={fontSize} fontFamily={fontFamily} />
      {sudoAsk && (
        <div
          className="sudo-ask"
          style={{ left: Math.max(8, Math.min(window.innerWidth - 300, sudoAsk.x - 8)), top: Math.max(8, Math.min(window.innerHeight - 110, sudoAsk.y + 18)) }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="sa-head"><span className="sa-ico"><Icon name="shieldkey" size={13} /></span><span>Вставить пароль sudo?</span></div>
          <div className="sa-sub">Пароль сохранён в профиле подключения</div>
          <div className="sa-actions">
            <button data-hotkey="sudo.cancel" className="btn sm" onClick={cancelSudoInsert}>Отмена</button>
            <button data-hotkey="sudo.confirm" className="btn sm primary" onClick={confirmSudoInsert}><Icon name="check" size={12} />Вставить</button>
          </div>
        </div>
      )}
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
      {sugg.length > 0 && sugPos && (
        <div className="sugg-pop" style={{ left: sugPos.left, width: sugPos.width, maxHeight: sugPos.maxHeight, ...(sugPos.top != null ? { top: sugPos.top, bottom: 'auto' } : { bottom: sugPos.bottom, top: 'auto' }) }}>
          {sugg.map((s, i) => (
            <div key={s.text + i} className={'sugg-item' + (i === sel ? ' sel' : '')} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); (termRef.current as any)?.__acceptItem?.(s); }}>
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
