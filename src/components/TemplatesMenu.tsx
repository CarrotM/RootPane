import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Icon } from '../lib/icons';
import { Template } from '../types';

export type ScopedTemplate = Template & { scope: 'global' | 'profile' | 'local'; scopeLabel?: string; connectionId?: string };

export type TemplatesHandle = { open: () => void; openAt: (x: number, y: number) => void; close: () => void; isOpen: () => boolean };

export const TemplatesMenu = forwardRef<TemplatesHandle, {
  templates: ScopedTemplate[];
  cwd: string;
  onPick: (t: ScopedTemplate, send: boolean) => void;
  onManage?: () => void;
  onCloseFocus?: () => void;
}>(function TemplatesMenu({ templates, cwd, onPick, onManage, onCloseFocus }, ref) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const anchorRef = useRef<{ x: number; y: number } | null>(null);
  const closeAndFocus = () => { setOpen(false); onCloseFocus?.(); };

  useImperativeHandle(ref, () => ({
    open: () => { anchorRef.current = null; setOpen(true); },
    openAt: (x: number, y: number) => { anchorRef.current = { x, y }; setOpen(true); },
    close: () => setOpen(false),
    isOpen: () => open
  }), [open]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = !s
      ? templates
      : templates.filter((t) => (t.name + ' ' + t.command + ' ' + (t.scopeLabel || '')).toLowerCase().includes(s));
    return list.slice(0, 200);
  }, [templates, q]);

  useEffect(() => {
    if (open) {
      setQ(''); setSel(0);
      const width = 360;
      const a = anchorRef.current;
      if (a) {
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, a.x - 18));
        if (a.y < 360) setPos({ left, top: Math.min(window.innerHeight - 320, a.y + 10) });
        else setPos({ left, bottom: Math.max(8, window.innerHeight - a.y + 10) });
      } else {
        const r = btnRef.current?.getBoundingClientRect();
        if (r) {
          const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width));
          const bottom = Math.max(8, window.innerHeight - r.top + 6);
          setPos({ left, bottom });
        }
      }
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  // behaviour is defined by the template itself (autoSend), never by the pressed key
  const run = (t: ScopedTemplate) => {
    if (!t) return;
    onPick(t, t.autoSend !== false);
    setOpen(false);
  };

  return (
    <div style={{ position: 'relative', display: 'inline-flex' }} ref={boxRef}>
      <button ref={btnRef} className={'tpl-chip' + (open ? ' active' : '')} title="Шаблоны команд" onClick={() => setOpen(!open)}>
        <Icon name="sparkles" size={11} />
        Шаблоны
        <span className="badge" style={{ padding: '0 4px', fontSize: 9 }}>{templates.length}</span>
      </button>
      {open && (
        <div
          className="tpl-pop"
          style={pos ? { position: 'fixed', left: pos.left, top: pos.top != null ? pos.top : 'auto', bottom: pos.top != null ? 'auto' : pos.bottom, right: 'auto', zIndex: 320, width: 360, maxWidth: 'calc(100vw - 16px)' } : { position: 'fixed', left: 16, bottom: 60 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="tpl-search">
            <Icon name="search" size={13} />
            <input
              ref={inputRef}
              value={q}
              placeholder="Поиск шаблона: artisan, docker, логи…"
              onChange={(e) => { setQ(e.target.value); setSel(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(filtered.length - 1, s + 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                else if (e.key === 'Enter') { e.preventDefault(); run(filtered[sel]); }
                else if (e.key === 'Escape') { e.preventDefault(); closeAndFocus(); }
                else if (e.key === 'Tab') { e.preventDefault(); closeAndFocus(); }
              }}
            />
            <kbd className="key">Esc</kbd>
          </div>
          <div className="tpl-list" style={{ maxHeight: 220 }}>
            {filtered.length === 0 && <div className="tpl-empty">Ничего не найдено</div>}
            {filtered.map((t, i) => (
              <div
                key={t.id + t.scope}
                className={'tpl-item' + (i === sel ? ' sel' : '')}
                onMouseEnter={() => setSel(i)}
                onClick={() => run(t)}
                title={t.command + String.fromCharCode(10, 10) + 'Клик или Enter — ' + (t.autoSend !== false ? 'выполнить' : 'вставить в строку') + String.fromCharCode(10) + '(флаг «Автоотправка» задаётся в настройках шаблона)'}
              >
                <span className={'tpl-mode ' + (t.autoSend !== false ? 'auto' : 'insert')} title={t.autoSend !== false ? 'Автоотправка' : 'Только вставка'}>
                  <Icon name={t.autoSend !== false ? 'play' : 'edit'} size={11} />
                </span>
                <span className="tpl-name">{(t as any).emoji ? (t as any).emoji + ' ' : ''}{t.name || t.command.slice(0, 40)}</span>
                <span className="tpl-cmd">{t.command.replace(/\{\{path\}\}/g, cwd || '…')}</span>
                {t.scope === 'global' ? <span className="badge" style={{ fontSize: 9 }}>общий</span> : <span className="badge accent" style={{ fontSize: 9 }}>профиль</span>}
              </div>
            ))}
          </div>
          <div className="tpl-foot">
            <span className="muted" style={{ fontSize: 10.5 }}>Клик или Enter — применить; выполнить или вставить зависит от флага «Автоотправка» у шаблона</span>
            {onManage && <button className="btn sm ghost" onClick={() => { setOpen(false); onManage(); }}><Icon name="settings" size={12} />Настроить</button>}
          </div>
        </div>
      )}
    </div>
  );
});
