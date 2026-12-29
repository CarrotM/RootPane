import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import { Icon } from '../lib/icons';
import { api } from '../api';
import { ghostCompletion, suggest, Suggestion, GhostCompletion } from '../lib/suggest';
import { loadCmdStats, recordCommand } from '../lib/cmdMemory';
import { InlineHint, useCaretPopup } from './InlineHint';
import { TemplatesMenu, ScopedTemplate, TemplatesHandle } from './TemplatesMenu';
import { matchSpec } from '../lib/keys';
import { QuickCommands } from './QuickCommands';

const DARK = {
  background: '#0a0d12', foreground: '#dfe5ee', cursor: '#5b9dff', cursorAccent: '#0a0d12',
  selectionBackground: 'rgba(91,157,255,0.28)', black: '#1b1f29', red: '#ff7b7b', green: '#4ee0a8',
  yellow: '#f5c76b', blue: '#6fa8ff', magenta: '#c9a2ff', cyan: '#66e3d0', white: '#e8ecf4'
};

type TabState = { start: number; end: number; items: any[]; idx: number; quote: string; prefixLen: number };

function findTokenStart(line: string, pos: number): { start: number; quote: string } {
  // ищем незакрытую кавычку перед курсором (путь с пробелами)
  let q = ''; let open = -1;
  for (let i = 0; i < pos; i++) {
    const c = line[i];
    if (q) { if (c === q) { q = ''; open = -1; } }
    else if (c === '"' || c === "'") {
      if (i === 0 || /\s/.test(line[i - 1]) || line[i - 1] === '=') { q = c; open = i; }
    }
  }
  if (q && open >= 0) return { start: open, quote: q };
  let s = pos;
  while (s > 0 && !/\s/.test(line[s - 1])) s--;
  let quote = '';
  if (s < pos && (line[s] === '"' || line[s] === "'")) { quote = line[s]; s++; }
  return { start: s, quote };
}

export function LocalTerminal({
  sessionId,
  initialCwd = '',
  shellName = 'PowerShell',
  flavor = 'powershell',
  templates = [],
  onManageTemplates,
  quickOpen = false,
  onToggleQuick,
  onCwd,
  onEditTemplate,
  groupColors = {},
  quickWidth,
  onQuickResize,
  theme,
  fontSize,
  fontFamily,
  cursorBlink,
  onClose
}: {
  sessionId: string;
  initialCwd?: string;
  shellName?: string;
  flavor?: 'powershell' | 'posix';
  templates?: ScopedTemplate[];
  onManageTemplates?: () => void;
  quickOpen?: boolean;
  onToggleQuick?: () => void;
  onCwd?: (p: string) => void;
  onEditTemplate?: (t: ScopedTemplate) => void;
  groupColors?: Record<string, string>;
  quickWidth?: number;
  onQuickResize?: (w: number) => void;
  theme: 'dark' | 'light';
  fontSize: number;
  fontFamily: string;
  cursorBlink: boolean;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lineRef = useRef('');
  const cursorRef = useRef(0);
  const ghostInfoRef = useRef<GhostCompletion | null>(null);
  const [ghost, setGhost] = useState('');
  const selAnchorRef = useRef<number | null>(null);
  const tabRef = useRef<TabState | null>(null);
  const histRef = useRef<string[]>([]);
  const hIdxRef = useRef(-1);
  const cwdRef = useRef(initialCwd);
  const atStartRef = useRef(true);
  const [cwd, setCwd] = useState(initialCwd);
  useEffect(() => { onCwd?.(cwd); }, [cwd]);
  const [sug, setSug] = useState<Suggestion[]>([]);
  const sugPos = useCaretPopup(hostRef, termRef, sug.length > 0);
  const suggRef = useRef<Suggestion[]>([]);
  const selRef = useRef(0);
  const navRef = useRef(false);
  const tplRef = useRef<TemplatesHandle | null>(null);
  const actionsRef = useRef<{ run: (c: string) => void; insert: (t: string) => void } | null>(null);
  const sugTimer = useRef<any>(null);
  const templatesRef = useRef<ScopedTemplate[]>(templates);
  templatesRef.current = templates;
  const [sel, setSelState] = useState(0);
  const setSel = (n: number) => { selRef.current = n; setSelState(n); };
  const setSugList = (list: Suggestion[]) => { suggRef.current = list; setSug(list); };

  useEffect(() => {
    if (!hostRef.current) return;
    const term = new XTerm({
      cursorBlink,
      cursorStyle: 'bar',
      convertEol: true,
      fontSize,
      fontFamily,
      lineHeight: 1.28,
      scrollback: 5000,
      smoothScrollDuration: 0,
      theme: theme === 'dark' ? (DARK as any) : undefined
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    try { term.loadAddon(new WebglAddon()); } catch (_) {}
    fit.fit();
    term.focus();
    termRef.current = term;
    fitRef.current = fit;
    (window as any).__rpLocalTerm = term;
    ((window as any).__rpLocalTerms = (window as any).__rpLocalTerms || {})[sessionId] = { term, host: hostRef.current };

    const send = (d: string) => { api.local.writeFast(sessionId, d); };
    const write = (text: string) => {
      term.write(text);
      if (text.length) atStartRef.current = /[\r\n]$/.test(text);
    };
    const writePrompt = () => {
      if (!atStartRef.current) write('\r\n');
      write('\x1b[38;5;75m' + (flavor === 'posix' ? '$' : 'PS') + '\x1b[0m ' + (cwdRef.current || '~') + ' \x1b[38;5;244m>\x1b[0m ');
      atStartRef.current = false;
    };
    const drawLine = () => {
      const line = lineRef.current, cur = cursorRef.current, anchor = selAnchorRef.current;
      term.write('\r\x1b[2K');
      term.write('\x1b[38;5;75m' + (flavor === 'posix' ? '$' : 'PS') + '\x1b[0m ' + (cwdRef.current || '~') + ' \x1b[38;5;244m>\x1b[0m ');
      if (anchor !== null && anchor !== cur) {
        const a = Math.min(anchor, cur), b = Math.max(anchor, cur);
        term.write(line.slice(0, a));
        if (b > a) term.write('\x1b[7m' + line.slice(a, b) + '\x1b[27m');
        term.write(line.slice(b));
      } else {
        term.write(line);
      }
      const back = line.length - cur;
      if (back > 0) term.write('\x1b[' + back + 'D');
      atStartRef.current = false;
    };
    const rewriteLine = (next: string) => {
      lineRef.current = next;
      cursorRef.current = next.length;
      selAnchorRef.current = null;
      tabRef.current = null;
      ghostInfoRef.current = null; setGhost('');
      drawLine();
    };

    const scheduleSuggest = () => {
      if (sugTimer.current) clearTimeout(sugTimer.current);
      const line = lineRef.current;
      const cur = cursorRef.current;
      sugTimer.current = setTimeout(() => {
        if (lineRef.current !== line || cursorRef.current !== cur || tabRef.current) return;
        if (!line.trim() || cursorRef.current !== lineRef.current.length) {
          ghostInfoRef.current = null;
          setGhost((prev) => (prev ? '' : prev));
          return;
        }
        const g = ghostCompletion(line, cur, {
          history: histRef.current,
          templates: [],
          dirs: [],
          stats: loadCmdStats()
        });
        ghostInfoRef.current = g;
        const nextHint = g?.hint || '';
        setGhost((prev) => (prev === nextHint ? prev : nextHint));
      }, 30);
    };

    const acceptGhost = () => {
      const g = ghostInfoRef.current;
      if (!g) return;
      ghostInfoRef.current = null;
      setGhost('');
      tabRef.current = null; hIdxRef.current = -1;
      rewriteLine(g.next);
      setSugList([]);
    };

    const insertText = (text: string) => {
      if (!text) return;
      tabRef.current = null; hIdxRef.current = -1;
      let line = lineRef.current, cur = cursorRef.current;
      const anchor = selAnchorRef.current;
      const a = anchor !== null ? Math.min(anchor, cur) : cur;
      const b = anchor !== null ? Math.max(anchor, cur) : cur;
      line = line.slice(0, a) + text + line.slice(b);
      cur = a + text.length;
      lineRef.current = line; cursorRef.current = cur; selAnchorRef.current = null;
      drawLine();
      scheduleSuggest();
    };

    const sendCommand = (cmd: string) => {
      if (flavor === 'posix') {
        send(cmd + String.fromCharCode(10) + 'printf "__RP_CWD__%s\\n" "$PWD"' + String.fromCharCode(10));
        return;
      }
      let wire = cmd;
      try {
        const bytes = new TextEncoder().encode(cmd);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        wire = `Invoke-Expression ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${btoa(bin)}')))`;
      } catch (_) {}
      send(wire + '; Write-Output ("__RP_CWD__" + $PWD.Path)' + String.fromCharCode(10));
    };

    const submitLine = () => {
      const cmd = lineRef.current;
      if (cmd.trim()) { histRef.current = [cmd, ...histRef.current.filter((h) => h !== cmd)].slice(0, 300); recordCommand(cmd); }
      write('\r\n');
      sendCommand(cmd);
      lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
      hIdxRef.current = -1; atStartRef.current = true;
      ghostInfoRef.current = null; setGhost('');
      setSugList([]);
    };

    const moveWord = (pos: number, dir: -1 | 1): number => {
      const line = lineRef.current;
      let i = Math.max(0, Math.min(line.length, pos));
      const isWord = (c: string) => /[^\s]/.test(c);
      if (dir < 0) {
        while (i > 0 && !isWord(line[i - 1])) i--;
        while (i > 0 && isWord(line[i - 1])) i--;
      } else {
        while (i < line.length && isWord(line[i])) i++;
        while (i < line.length && !isWord(line[i])) i++;
      }
      return i;
    };

    const moveCursor = (next: number, extend: boolean) => {
      const line = lineRef.current;
      const cur = cursorRef.current;
      const clamped = Math.max(0, Math.min(line.length, next));
      if (extend) {
        if (selAnchorRef.current === null) selAnchorRef.current = cur;
      } else {
        selAnchorRef.current = null;
      }
      cursorRef.current = clamped;
      tabRef.current = null;
      ghostInfoRef.current = null; setGhost('');
      setSugList([]);
      drawLine();
    };

    const deleteSelectionOrChar = (backward: boolean) => {
      tabRef.current = null; hIdxRef.current = -1;
      let line = lineRef.current, cur = cursorRef.current;
      const anchor = selAnchorRef.current;
      if (anchor !== null && anchor !== cur) {
        const a = Math.min(anchor, cur), b = Math.max(anchor, cur);
        line = line.slice(0, a) + line.slice(b);
        cur = a; selAnchorRef.current = null;
      } else if (backward) {
        if (cur > 0) { line = line.slice(0, cur - 1) + line.slice(cur); cur--; }
      } else if (cur < line.length) {
        line = line.slice(0, cur) + line.slice(cur + 1);
      }
      lineRef.current = line; cursorRef.current = cur;
      drawLine();
      scheduleSuggest();
    };

    const formatCompletion = (it: any, quote: string, cycling: boolean): string => {
      const rawPath = String(it.path || '');
      const isDir = !!it.isDir;
      const needsQuotes = quote || /[\s()\[\]{}&;]/.test(rawPath);
      if (needsQuotes) {
        const q = quote || '"';
        if (isDir) return q + rawPath + (rawPath.endsWith('/') || rawPath.endsWith('\\') ? '' : '/');
        return q + rawPath + q + (cycling ? '' : ' ');
      }
      return rawPath + (isDir ? '/' : (cycling ? '' : ' '));
    };

    const completePath = async (): Promise<boolean> => {
      const line = lineRef.current;
      const cur = cursorRef.current;
      // повторное нажатие Tab — перебираем кандидатов
      const tab = tabRef.current;
      if (tab && tab.items.length && cur === tab.end) {
        const it = tab.items[(tab.idx + 1) % tab.items.length];
        tab.idx = (tab.idx + 1) % tab.items.length;
        const text = formatCompletion(it, tab.quote, true);
        const next = line.slice(0, tab.start) + text + line.slice(tab.end);
        lineRef.current = next;
        cursorRef.current = tab.start + text.length;
        tab.end = cursorRef.current;
        setSugList(tab.items.map((x: any) => ({ text: String(x.path) + (x.isDir ? '/' : ''), hint: x.isDir ? 'каталог' : 'файл', type: 'file' as any })));
        setSel(tab.idx);
        navRef.current = false;
        drawLine();
        return true;
      }
      const tk = findTokenStart(line, cur);
      const token = line.slice(tk.start, cur);
      const inside = tk.quote ? token.slice(1) : token;
      const prefix = inside.replace(/^["']|["']$/g, '');
      const afterSpace = cur > 0 && /\s/.test(line[cur - 1]);
      if (!prefix && !afterSpace) return false;
      try {
        const items: any[] = await api.local.complete({ cwd: cwdRef.current, prefix });
        if (!items.length) return false;
        if (!prefix) {
          tabRef.current = { start: cur, end: cur, items, idx: -1, quote: tk.quote, prefixLen: 1 };
          setSugList(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
          setSel(0); navRef.current = false;
          return true;
        }
        if (items.length === 1) {
          const it = items[0];
          const text = formatCompletion(it, tk.quote, false);
          const next = line.slice(0, tk.start) + text + line.slice(cur);
          lineRef.current = next;
          cursorRef.current = tk.start + text.length;
          selAnchorRef.current = null; tabRef.current = null;
          drawLine(); setSugList([]);
          return true;
        }
        // несколько совпадений: вставляем общий префикс и показываем список
        const paths = items.map((it) => String(it.path));
        let cp = paths[0] || '';
        for (const p of paths) { let i = 0; while (i < cp.length && i < p.length && cp[i] === p[i]) i++; cp = cp.slice(0, i); }
        if (cp.length > prefix.length) {
          const nextText = (tk.quote ? tk.quote : '') + cp;
          const next = line.slice(0, tk.start) + nextText + line.slice(cur);
          lineRef.current = next;
          cursorRef.current = tk.start + nextText.length;
          drawLine();
        }
        const end = cursorRef.current;
        tabRef.current = { start: tk.start, end, items, idx: -1, quote: tk.quote, prefixLen: prefix.length };
        setSugList(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
        setSel(0); navRef.current = false;
        return true;
      } catch (_) {
        return false;
      }
    };

    const clipPaste = () => {
      const anyApi: any = window.api;
      const doText = () => api.app.paste().then((t: string) => { if (t) insertText(t); }).catch(() => {});
      if (anyApi?.app?.clipboardFiles) {
        anyApi.app.clipboardFiles().then((files: string[]) => {
          if (files && files.length) {
            window.dispatchEvent(new CustomEvent('rp-paste-files', { detail: { files, kind: 'local', sessionId, cwd: cwdRef.current, label: cwdRef.current } }));
          } else doText();
        }).catch(doText);
      } else doText();
    };

    (term as any).__acceptSug = (s: Suggestion) => {
      const line = lineRef.current, cur = cursorRef.current;
      const tk = findTokenStart(line, cur);
      const next = line.slice(0, tk.start) + s.text + line.slice(cur);
      lineRef.current = next;
      cursorRef.current = tk.start + s.text.length;
      selAnchorRef.current = null; tabRef.current = null;
      drawLine(); setSugList([]);
    };
    (term as any).__rpState = () => ({ line: lineRef.current, cursor: cursorRef.current, anchor: selAnchorRef.current, cwd: cwdRef.current });
    (term as any).__rpComplete = completePath;

    // Tab обрабатываем на уровне хоста в capture-фазе: гарантированно перехватываем
    // до xterm и до глобальных обработчиков, чтобы фокус никогда не перескакивал.
    const onHostTab = (ev: KeyboardEvent) => {
      if (ev.key !== 'Tab' || ev.shiftKey || ev.ctrlKey || ev.altKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
      if (ghostInfoRef.current && cursorRef.current === lineRef.current.length) acceptGhost();
      else void completePath();
    };
    const hostEl = hostRef.current;
    if (hostEl) hostEl.addEventListener('keydown', onHostTab, true);

    // F1 — палитра шаблонов у каретки; Ctrl+K — очистка экрана
    const onHostF1 = (ev: KeyboardEvent) => {
      if (ev.key !== 'F1') return;
      ev.preventDefault(); ev.stopPropagation();
      const scr = hostRef.current?.querySelector('.xterm-screen') as HTMLElement | null;
      const r = (scr || hostRef.current)?.getBoundingClientRect();
      const t = termRef.current;
      if (r && t && t.cols && t.rows) {
        const cw = r.width / t.cols, ch = r.height / t.rows;
        const x = r.left + t.buffer.active.cursorX * cw;
        const y = r.top + (t.buffer.active.cursorY - t.buffer.active.viewportY + 1) * ch;
        tplRef.current?.openAt(x, y);
      } else tplRef.current?.open();
    };
    if (hostEl) hostEl.addEventListener('keydown', onHostF1, true);

    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      const swallow = () => { ev.preventDefault(); ev.stopPropagation(); };
      const items = suggRef.current;
      const key = ev.key || '';

      // Ctrl+K — очистка экрана и новая строка ввода
      if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && key.toLowerCase() === 'k') {
        swallow();
        term.clear();
        lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
        setSugList([]); atStartRef.current = false;
        writePrompt(); term.focus();
        return false;
      }
      const hk = templatesRef.current.find((t) => t && t.hotkey && matchSpec(ev, t.hotkey));
      if (hk) { swallow(); actionsRef.current?.run(hk.command); return false; }

      if (items.length) {
        if (key === 'ArrowDown') { setSel((selRef.current + 1) % items.length); navRef.current = true; swallow(); return false; }
        if (key === 'ArrowUp') { setSel((selRef.current - 1 + items.length) % items.length); navRef.current = true; swallow(); return false; }
        if (key === 'Escape') { setSugList([]); navRef.current = false; tabRef.current = null; swallow(); return false; }
        if (key === 'Enter') {
          if (navRef.current) { const it = items[selRef.current]; if (it) (term as any).__acceptSug(it); navRef.current = false; swallow(); return false; }
          tabRef.current = null; setSugList([]); return true;
        }
      }
      // Перемещение каретки и выделение (как в PSReadLine / Windows Terminal)
      if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Home' || key === 'End' || key === 'Delete') {
        swallow();
        const cur = cursorRef.current, len = lineRef.current.length;
        if (key === 'ArrowRight' && !ev.shiftKey && ghostInfoRef.current && cur === len) { acceptGhost(); return false; }
        if (key === 'Delete') { deleteSelectionOrChar(false); return false; }
        let next = cur;
        if (key === 'ArrowLeft') next = ev.ctrlKey ? moveWord(cur, -1) : cur - 1;
        else if (key === 'ArrowRight') next = ev.ctrlKey ? moveWord(cur, 1) : cur + 1;
        else if (key === 'Home') next = 0;
        else if (key === 'End') next = len;
        moveCursor(next, ev.shiftKey);
        return false;
      }
      if (ev.ctrlKey && (ev.code === 'KeyV' || key.toLowerCase() === 'v')) { swallow(); clipPaste(); return false; }
      if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && (ev.code === 'KeyC' || key.toLowerCase() === 'c')) {
        const s = term.getSelection();
        if (s) { api.app.copy(s); term.clearSelection(); swallow(); return false; }
        const anchor = selAnchorRef.current, cur = cursorRef.current;
        if (anchor !== null && anchor !== cur) {
          const a = Math.min(anchor, cur), b = Math.max(anchor, cur);
          api.app.copy(lineRef.current.slice(a, b));
          selAnchorRef.current = null; drawLine(); swallow(); return false;
        }
        // нет выделения -> стандартное поведение Ctrl+C: прерываем строку/команду (^C)
        swallow();
        api.local.writeFast(sessionId, '\x03');
        lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
        ghostInfoRef.current = null; setGhost(''); setSugList([]);
        drawLine();
        return false;
      }
      return true;
    });

    let acc = '';
    const onAction = (ev: any) => {
      const d = ev && ev.detail;
      if (!d || d.id !== sessionId) return;
      if (d.action === 'copy') { const sel = term.getSelection(); if (sel) api.app.copy(sel); term.focus(); }
      else if (d.action === 'paste') { clipPaste(); term.focus(); }
      else if (d.action === 'selectAll') { term.selectAll(); term.focus(); }
      else if (d.action === 'root') { api.local.writeFast(sessionId, 'sudo su -\r'); term.focus(); }
      else if (d.action === 'clear') {
        term.clear();
        lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
        setSugList([]); atStartRef.current = false; writePrompt(); term.focus();
      }
    };
    window.addEventListener('rp-term-action', onAction as any);

    const offData = api.events.localData((p: any) => {
      if (p.id !== sessionId) return;
      if ((window as any).__RP_DEBUG_LOCAL) { ((window as any).__RP_LOG = (window as any).__RP_LOG || []).push(String(p.data || '').slice(0, 400)); }
      let data = acc + String(p.data || '');
      acc = '';
      const re = /__RP_CWD__([^\r\n]*)[\r\n]*/g;
      let last = 0; let m: RegExpExecArray | null;
      const parts: { text: string; cwd?: string }[] = [];
      while ((m = re.exec(data))) { parts.push({ text: data.slice(last, m.index), cwd: m[1].trim() }); last = m.index + m[0].length; }
      const tail = data.slice(last);
      if (tail.includes('__RP_CWD__')) {
        const i = tail.indexOf('__RP_CWD__');
        acc = tail.slice(i);
        parts.push({ text: tail.slice(0, i) });
      } else if (tail) parts.push({ text: tail });
      for (const part of parts) {
        if (part.text) write(part.text);
        if (part.cwd !== undefined) {
          if (part.cwd) { cwdRef.current = part.cwd; setCwd(part.cwd); }
          if (lineRef.current === '') { cursorRef.current = 0; selAnchorRef.current = null; writePrompt(); }
        }
      }
    });

    const offClosed = api.events.localClosed((p: any) => {
      if (p.id === sessionId) write('\r\n\x1b[38;5;203m[' + shellName + ' завершён]\x1b[0m\r\n');
    });

    actionsRef.current = {
      run: (cmd: string) => {
        if (cmd.trim()) histRef.current = [cmd, ...histRef.current.filter((h) => h !== cmd)].slice(0, 300);
        write('\r\n');
        sendCommand(cmd);
        lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
        hIdxRef.current = -1; atStartRef.current = true; setSugList([]);
      },
      insert: (text: string) => {
        if (!atStartRef.current && lineRef.current === '') writePrompt();
        insertText(text);
        term.focus();
      }
    };

    term.onData((data) => {
      if (data === '\r') { submitLine(); return; }
      if (data === '\x7f' || data === '\b') { deleteSelectionOrChar(true); return; }
      if (data === '\x03') {
        lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null;
        setSugList([]); hIdxRef.current = -1;
        api.local.interrupt(sessionId).catch(() => {});
        term.write('^C\r\n');
        atStartRef.current = true;
        writePrompt();
        return;
      }
      if (data === '\x15') { lineRef.current = ''; cursorRef.current = 0; selAnchorRef.current = null; tabRef.current = null; drawLine(); setSugList([]); return; }
      if (data === '\x01') { moveCursor(0, false); return; }
      if (data === '\x05') { moveCursor(lineRef.current.length, false); return; }
      if (data === '\x0b') {
        lineRef.current = lineRef.current.slice(0, cursorRef.current); selAnchorRef.current = null; tabRef.current = null; drawLine(); scheduleSuggest(); return;
      }
      if (data === '\x17') {
        const cur = cursorRef.current; const p = moveWord(cur, -1);
        lineRef.current = lineRef.current.slice(0, p) + lineRef.current.slice(cur);
        cursorRef.current = p; selAnchorRef.current = null; tabRef.current = null; drawLine(); scheduleSuggest(); return;
      }
      if (data === '\x1b[A' || data === '\x1b[B') {
        if (suggRef.current.length) return;
        const h = histRef.current; if (!h.length) return;
        hIdxRef.current = data === '\x1b[A' ? Math.min(h.length - 1, hIdxRef.current + 1) : Math.max(-1, hIdxRef.current - 1);
        rewriteLine(hIdxRef.current === -1 ? '' : h[hIdxRef.current]);
        return;
      }
      if (data === '\x1b[C') { moveCursor(cursorRef.current + 1, false); return; }
      if (data === '\x1b[D') { moveCursor(cursorRef.current - 1, false); return; }
      if (data.startsWith('\x1b') || data === '\t') return;
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(data)) return;
      if (data.includes('\n') || data.includes('\r')) {
        const parts = data.split(/\r?\n/);
        insertText(parts[0]);
        for (let i = 1; i < parts.length; i++) { submitLine(); insertText(parts[i]); }
        return;
      }
      insertText(data);
    });

    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (_) {} });
    ro.observe(hostRef.current);
    const t = setTimeout(() => { if (lineRef.current === '') writePrompt(); }, 2000);

    return () => {
      if (sugTimer.current) clearTimeout(sugTimer.current);
      window.removeEventListener('rp-term-action', onAction as any);
      if (hostEl) { hostEl.removeEventListener('keydown', onHostTab, true); hostEl.removeEventListener('keydown', onHostF1, true); }
      clearTimeout(t);
      ro.disconnect();
      offData();
      offClosed();
      term.dispose();
      termRef.current = null;
      if ((window as any).__rpLocalTerm === term) (window as any).__rpLocalTerm = null;
      if ((window as any).__rpLocalTerms) delete (window as any).__rpLocalTerms[sessionId];
      api.local.close(sessionId).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.fontSize = fontSize;
      termRef.current.options.fontFamily = fontFamily;
      setTimeout(() => fitRef.current?.fit(), 30);
    }
  }, [fontSize, fontFamily]);

  return (
    <div className="term-wrap">
      <div className="term-toolbar">
        <Icon name="terminal" size={13} />
        <span className="mono" style={{ color: 'var(--text-soft)' }}>{shellName} · локально</span>
        <span className="sep" />
        <span className="mono" title="Текущий каталог">{cwd || 'домашний каталог'}</span>
        <span style={{ flex: 1 }} />
        <span className="badge">ls -la · head -n · tail -n · cp · mv · rm · cd</span>
        <TemplatesMenu
          ref={tplRef}
          templates={templates}
          cwd={cwd || ''}
          onManage={onManageTemplates}
          onPick={(t, sendNow) => {
            if (sendNow) actionsRef.current?.run(t.command);
            else actionsRef.current?.insert(t.command);
          }}
          onCloseFocus={() => termRef.current?.focus()}
        />
        <button className={'icon-btn sm' + (quickOpen ? ' active' : '')} title={quickOpen ? 'Скрыть быстрые команды' : 'Быстрые команды'} onClick={() => onToggleQuick?.()}>
          <Icon name="sparkles" size={13} />
        </button>
        <button className="tpl-chip" title="Tab — дополнение пути">
          <Icon name="info" size={11} />Tab — дополнение пути
        </button>
      </div>
      <div className="term-main" ref={mainRef}>
        <div className="term-xterm" ref={hostRef} onClick={() => termRef.current?.focus()} />
        <InlineHint hostRef={hostRef} baseRef={mainRef} termRef={termRef as any} text={ghost} theme={theme} fontSize={fontSize} fontFamily={fontFamily} />
        <QuickCommands
          templates={templates}
          open={!!quickOpen}
          onHide={() => onToggleQuick?.()}
          onManage={onManageTemplates}
          onPick={(t, sendNow) => { const a = actionsRef.current; if (a) { if (sendNow) a.run(t.command); else a.insert(t.command); } }}
          onEdit={onEditTemplate}
          onRunSudo={(t) => actionsRef.current?.run('sudo ' + t.command)}
          groupColors={groupColors}
          width={quickWidth}
          onResize={onQuickResize}
        />
      </div>
      {sug.length > 0 && sugPos && (
        <div className="sugg-pop" style={{ left: sugPos.left, width: sugPos.width, maxHeight: sugPos.maxHeight, ...(sugPos.top != null ? { top: sugPos.top, bottom: 'auto' } : { bottom: sugPos.bottom, top: 'auto' }) }}>
          {sug.slice(0, 10).map((s, i) => (
            <div
              key={s.text + i}
              className={'sugg-item' + (i === sel ? ' sel' : '')}
              onMouseEnter={() => setSel(i)}
              onMouseDown={(e) => { e.preventDefault(); (termRef.current as any)?.__acceptSug?.(s); }}
            >
              <span className="si"><Icon name={s.type === 'hist' ? 'clock' : 'terminal'} size={12} /></span>
              <span>{s.text}</span>
              {s.hint && <span className="hint">{s.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
