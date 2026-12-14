import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import { Icon } from '../lib/icons';
import { api } from '../api';
import { suggest, Suggestion } from '../lib/suggest';
import { TemplatesMenu, ScopedTemplate, TemplatesHandle } from './TemplatesMenu';
import { matchSpec } from '../lib/keys';
import { QuickCommands } from './QuickCommands';

const DARK = {
  background: '#0a0d12', foreground: '#dfe5ee', cursor: '#5b9dff', cursorAccent: '#0a0d12',
  selectionBackground: 'rgba(91,157,255,0.28)', black: '#1b1f29', red: '#ff7b7b', green: '#4ee0a8',
  yellow: '#f5c76b', blue: '#6fa8ff', magenta: '#c9a2ff', cyan: '#66e3d0', white: '#e8ecf4'
};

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
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lineRef = useRef('');
  const histRef = useRef<string[]>([]);
  const hIdxRef = useRef(-1);
  const cwdRef = useRef(initialCwd);
  const atStartRef = useRef(true);
  const [cwd, setCwd] = useState(initialCwd);
  useEffect(() => { onCwd?.(cwd); }, [cwd]);
  const [sug, setSug] = useState<Suggestion[]>([]);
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
    const rewriteLine = (next: string) => {
      term.write('\r\x1b[2K');
      term.write('\x1b[38;5;75m' + (flavor === 'posix' ? '$' : 'PS') + '\x1b[0m ' + (cwdRef.current || '~') + ' \x1b[38;5;244m>\x1b[0m ' + next);
      lineRef.current = next;
      atStartRef.current = false;
    };
    (term as any).__acceptSug = (s: Suggestion) => {
      const line = lineRef.current;
      const idx = line.search(/\S*$/);
      rewriteLine((idx === -1 ? '' : line.slice(0, idx)) + s.text);
      setSugList([]);
    };


    const completePath = async (): Promise<boolean> => {
      const line = lineRef.current;
      const m = line.match(/(\S*)$/);
      const token = m ? m[1] : '';
      // пустой токен после пробела — показываем содержимое каталога, как bash
      const empty = token.length === 0;
      if (empty && !/\s$/.test(line) && line.length > 0) return false;
      try {
        const items: any[] = await api.local.complete({ cwd: cwdRef.current, prefix: token });
        if (!items.length) return false;
        if (empty) {
          setSugList(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
          setSel(0);
          navRef.current = true;
          return true;
        }
        if (items.length === 1) {
          const it = items[0];
          rewriteLine(line.slice(0, line.length - token.length) + it.path + (it.isDir ? '/' : ' '));
          return true;
        }

        // bash-like: insert the longest common prefix and keep the list open
        const paths = items.map((it) => it.path + (it.isDir ? '/' : ''));
        let cp = paths[0] || '';
        for (const p of paths) { let i = 0; while (i < cp.length && i < p.length && cp[i] === p[i]) i++; cp = cp.slice(0, i); }
        if (cp.length > token.length) {
          rewriteLine(line.slice(0, line.length - token.length) + cp);
        }
        setSugList(items.map((it) => ({ text: it.path + (it.isDir ? '/' : ''), hint: it.isDir ? 'каталог' : 'файл', type: 'file' as any })));
        setSel(0);
        navRef.current = true;
        return true;

      } catch (_) {
        return false;
      }
    };

    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      const swallow = () => { ev.preventDefault(); ev.stopPropagation(); };
      const items = suggRef.current;

      // Ctrl+K — очистка экрана и новая строка ввода
      if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && (ev.key || '').toLowerCase() === 'k') {
        swallow();
        term.clear();
        lineRef.current = '';
        setSugList([]);
        atStartRef.current = false;
        writePrompt();
        term.focus();
        return false;
      }
      // хоткей быстрой команды — только когда фокус в этом терминале
      const hk = templatesRef.current.find((t) => t && t.hotkey && matchSpec(ev, t.hotkey));
      if (hk) {
        swallow();
        actionsRef.current?.run(hk.command);
        return false;
      }

      // Tab is path completion only — it must not move focus inside the app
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
        if (ev.key === 'ArrowDown') { setSel((selRef.current + 1) % items.length); navRef.current = true; swallow(); return false; }
        if (ev.key === 'ArrowUp') { setSel((selRef.current - 1 + items.length) % items.length); navRef.current = true; swallow(); return false; }
        if (ev.key === 'Escape') { setSugList([]); navRef.current = false; swallow(); return false; }
        if (ev.key === 'Enter') {
          if (navRef.current) { const it = items[selRef.current]; if (it) (term as any).__acceptSug(it); navRef.current = false; swallow(); return false; }
          setSugList([]);
          return true; // let xterm send CR: the typed command runs
        }
      }
      if (ev.ctrlKey && (ev.code === 'KeyV' || ev.key.toLowerCase() === 'v')) {
        swallow();
        api.app.paste().then((t: string) => { if (t) term.paste(t); }).catch(() => {});
        return false;
      }
      if (ev.ctrlKey && !ev.shiftKey && ev.key.toLowerCase() === 'c') {
        const s = term.getSelection();
        if (s) { api.app.copy(s); term.clearSelection(); return false; }
      }
      return true;
    });

    let acc = '';
    const onAction = (ev: any) => {
      const d = ev && ev.detail;
      if (!d || d.id !== sessionId) return;
      if (d.action === 'copy') { const sel = term.getSelection(); if (sel) api.app.copy(sel); term.focus(); }
      else if (d.action === 'paste') { api.app.paste().then((t: string) => { if (t) term.paste(t); term.focus(); }).catch(() => {}); }
      else if (d.action === 'selectAll') { term.selectAll(); term.focus(); }
      else if (d.action === 'root') { api.local.writeFast(sessionId, 'sudo su -\r'); term.focus(); }
      else if (d.action === 'clear') {
        term.clear();
        lineRef.current = '';
        setSugList([]);
        atStartRef.current = false;
        writePrompt();
        term.focus();
      }
    };
    window.addEventListener('rp-term-action', onAction as any);

    const offData = api.events.localData((p: any) => {
      if (p.id !== sessionId) return;
      if ((window as any).__RP_DEBUG_LOCAL) { ((window as any).__RP_LOG = (window as any).__RP_LOG || []).push(String(p.data || '').slice(0, 400)); }
      let data = acc + String(p.data || '');
      acc = '';
      const re = /__RP_CWD__([^\r\n]*)[\r\n]*/g;
      let last = 0;
      let m: RegExpExecArray | null;
      const parts: { text: string; cwd?: string }[] = [];
      while ((m = re.exec(data))) {
        parts.push({ text: data.slice(last, m.index), cwd: m[1].trim() });
        last = m.index + m[0].length;
      }
      const tail = data.slice(last);
      if (tail.includes('__RP_CWD__')) {
        const i = tail.indexOf('__RP_CWD__');
        acc = tail.slice(i);
        parts.push({ text: tail.slice(0, i) });
      } else if (tail) {
        parts.push({ text: tail });
      }
      for (const part of parts) {
        if (part.text) write(part.text);
        if (part.cwd !== undefined) {
          if (part.cwd) { cwdRef.current = part.cwd; setCwd(part.cwd); }
          if (lineRef.current === '') writePrompt();
        }
      }
    });

    const offClosed = api.events.localClosed((p: any) => {
      if (p.id === sessionId) write('\r\n\x1b[38;5;203m[' + shellName + ' завершён]\x1b[0m\r\n');
    });

    const sendCommand = (cmd: string) => {
      if (flavor === 'posix') {
        // команда + отдельный маркер каталога, который печатает сам шелл
        send(cmd + String.fromCharCode(10) + 'printf "__RP_CWD__%s\\n" "$PWD"' + String.fromCharCode(10));
        return;
      }
      // stdin is decoded with the OEM code page, so non-ASCII input is transported as base64 UTF-8
      let wire = cmd;
      try {
        const bytes = new TextEncoder().encode(cmd);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        wire = `Invoke-Expression ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${btoa(bin)}')))`;
      } catch (_) { /* fall back to raw text */ }
      send(wire + '; Write-Output ("__RP_CWD__" + $PWD.Path)' + String.fromCharCode(10));
    };

    actionsRef.current = {
      run: (cmd: string) => {
        if (cmd.trim()) histRef.current = [cmd, ...histRef.current.filter((h) => h !== cmd)].slice(0, 300);
        write('\r\n');
        sendCommand(cmd);
        lineRef.current = '';
        hIdxRef.current = -1;
        atStartRef.current = true;
        setSugList([]);
      },
      insert: (text: string) => {
        if (!atStartRef.current) writePrompt();
        lineRef.current += text;
        term.write(text);
        atStartRef.current = false;
        term.focus();
      }
    };

    term.onData((data) => {
      if (data === '\r') {
        const cmd = lineRef.current;
        if (cmd.trim()) histRef.current = [cmd, ...histRef.current.filter((h) => h !== cmd)].slice(0, 300);
        write('\r\n');
        sendCommand(cmd);
        lineRef.current = '';
        hIdxRef.current = -1;
        atStartRef.current = true;
        setSugList([]);
        return;
      }
      if (data === '\x7f') {
        if (lineRef.current.length) { lineRef.current = lineRef.current.slice(0, -1); term.write('\b \b'); }
        return;
      }
      if (data === '\x03') {
        // отменяем команду (на POSIX — SIGINT потомкам шелла) и чистим строку
        lineRef.current = '';
        setSugList([]);
        api.local.interrupt(sessionId).catch(() => {});
        term.write('^C\r\n');
        writePrompt();
        return;
      }
      if (data === '\x1b[A' || data === '\x1b[B') {
        const h = histRef.current;
        if (!h.length) return;
        hIdxRef.current = data === '\x1b[A' ? Math.min(h.length - 1, hIdxRef.current + 1) : Math.max(-1, hIdxRef.current - 1);
        rewriteLine(hIdxRef.current === -1 ? '' : h[hIdxRef.current]);
        return;
      }
      if (data.startsWith('\x1b') || data === '\t') return;
      lineRef.current += data;
      term.write(data);
      atStartRef.current = false;
      if (sugTimer.current) clearTimeout(sugTimer.current);
      if (lineRef.current.length >= 1 && lineRef.current.length < 60) {
        const line = lineRef.current;
        sugTimer.current = setTimeout(() => {
          if (lineRef.current !== line) return;
          setSugList(suggest(line, { history: histRef.current, templates: [], dirs: [] }));
          setSel(0);
        }, 35);
      } else setSugList([]);
    });

    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (_) {} });
    ro.observe(hostRef.current);
    const t = setTimeout(() => { if (lineRef.current === '') writePrompt(); }, 2000);

    return () => {
      if (sugTimer.current) clearTimeout(sugTimer.current);
      window.removeEventListener('rp-term-action', onAction as any);
      clearTimeout(t);
      ro.disconnect();
      offData();
      offClosed();
      term.dispose();
      termRef.current = null;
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
      <div className="term-main">
        <div className="term-xterm" ref={hostRef} onClick={() => termRef.current?.focus()} />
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
      {sug.length > 0 && (
        <div className="sugg-pop">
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
