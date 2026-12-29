import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../lib/icons';
import { eventSpec, formatSpec } from '../lib/keys';

export function Modal({
  title,
  icon = 'info',
  width,
  onClose,
  children,
  footer,
  headExtra
}: {
  title: React.ReactNode;
  icon?: string;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headExtra?: React.ReactNode;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const all = document.querySelectorAll('.modal-backdrop');
        if (all.length && all[all.length - 1] !== backdropRef.current) return;
        e.stopPropagation(); onClose(); return;
      }
      if (e.key === 'Enter') {
        if ((window as any).__keyCapture || e.isComposing) return;
        const backdrops = document.querySelectorAll('.modal-backdrop');
        const top = backdrops[backdrops.length - 1] as HTMLElement | undefined;
        if (!top || top !== backdropRef.current) return;
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        // Фокус на кнопке верхнего диалога: пусть Enter нажмёт именно её (например, «Отмена»).
        if (t && t.tagName === 'BUTTON' && top.contains(t)) return;
        const primary = (
          top.querySelector('.modal-foot [data-modal-primary]:not(:disabled)') ||
          top.querySelector('.modal-foot .btn.primary:not(:disabled)') ||
          top.querySelector('.modal-foot .btn.danger:not(:disabled)')
        ) as HTMLElement | null;
        if (primary) { e.preventDefault(); e.stopPropagation(); primary.click(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="modal-backdrop" ref={backdropRef} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (width ? ' wide' : '')} style={width ? { width } : undefined} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="mtitle"><Icon name={icon} size={17} />{title}</div>
          {headExtra}
          <button className="icon-btn" onClick={onClose} title="Закрыть (Esc)" aria-label="Закрыть"><Icon name="x" size={15} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: React.ReactNode; hint?: string; error?: string }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && !error && <div className="field-hint">{hint}</div>}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

export type Toast = { id: number; type: 'ok' | 'error' | 'info' | 'warn'; title?: string; text: string };

export function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  const icons = { ok: 'check', error: 'warning', info: 'info', warn: 'warning' };
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={'toast ' + t.type} onClick={() => onClose(t.id)}>
          <span className="t-ico"><Icon name={icons[t.type]} size={15} /></span>
          <div className="t-body">
            {t.title && <div className="t-title">{t.title}</div>}
            <div>{t.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export type CtxItem = { label?: string; icon?: string; key?: string; action?: () => void; danger?: boolean; sep?: boolean; disabled?: boolean };

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: CtxItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState({ x, y });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = Math.min(x, window.innerWidth - r.width - 8);
    const ny = Math.min(y, window.innerHeight - r.height - 8);
    setPos({ x: nx, y: ny });
  }, [x, y]);
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <div className="ctxmenu" ref={ref} style={{ left: pos.x, top: pos.y }} onMouseDown={(e) => e.stopPropagation()}>
      {items.map((it, i) => {
        if (it.sep) return <div className="ctx-sep" key={i} />;
        if (!it.action) return <div className="ctx-label" key={i}>{it.label}</div>;
        return (
          <div
            key={i}
            className={'ctx-item' + (it.danger ? ' danger' : '')}
            style={it.disabled ? { opacity: 0.4, pointerEvents: 'none' } : undefined}
            onClick={() => { it.action?.(); onClose(); }}
          >
            {it.icon && <Icon name={it.icon} size={14} />}
            <span>{it.label}</span>
            {it.key && <span className="k">{it.key}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function ProgressOverlay({
  name,
  bytes,
  totalBytes,
  files,
  filesTotal,
  onCancel,
  title
}: {
  name: string;
  bytes: number;
  totalBytes: number;
  files: number;
  filesTotal: number;
  onCancel?: () => void;
  title: string;
}) {
  const pct = totalBytes > 0 ? Math.min(100, Math.round((bytes / totalBytes) * 100)) : 0;
  const fmt = (n: number) => {
    const u = ['Б', 'КБ', 'МБ', 'ГБ'];
    let i = 0; let v = n;
    while (v >= 1024 && i < 3) { v /= 1024; i++; }
    return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
  };
  return (
    <div className="overlay-progress">
      <div className="row1">
        <div className="spinner" />
        <strong style={{ fontWeight: 600 }}>{title}</strong>
        <span className="nm">{name}</span>
        <button className="btn sm ghost" onClick={onCancel}><Icon name="x" size={13} />Отмена</button>
      </div>
      <div className="progress-bar"><div style={{ width: pct + '%' }} /></div>
      <div className="row2">
        <span>{pct}%</span>
        <span>{fmt(bytes)} / {fmt(totalBytes)}</span>
        <span>{files} / {filesTotal} файлов</span>
      </div>
    </div>
  );
}

/** Ввод сочетания клавиш: клик → нажмите комбинацию; Delete/Backspace очищает. */
export function HotkeyInput({ value, onChange, placeholder = 'хоткей', autoFocus = false }: { value?: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const [capturing, setCapturing] = useState(false);
  useEffect(() => () => { (window as any).__keyCapture = false; }, []);
  const stopCapture = () => { setCapturing(false); (window as any).__keyCapture = false; };
  return (
    <input
      className="input mono"
      readOnly
      autoFocus={autoFocus}
      value={capturing ? 'Нажмите клавиши…' : (value ? formatSpec(value) : '')}
      placeholder={placeholder}
      onFocus={() => { setCapturing(true); (window as any).__keyCapture = true; }}
      onBlur={stopCapture}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (!capturing) return;
        e.preventDefault();
        if (e.key === 'Escape') { stopCapture(); (e.target as HTMLInputElement).blur(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { onChange(''); stopCapture(); (e.target as HTMLInputElement).blur(); return; }
        const MODS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph', 'CapsLock', 'Fn', 'Dead', 'Unidentified', 'ContextMenu']);
        if (MODS.has(e.key) || e.repeat) return;
        if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.key === 'Enter') return;
        onChange(eventSpec(e));
        stopCapture();
        (e.target as HTMLInputElement).blur();
      }}
      title="Нажмите сочетание клавиш (работает только в фокусе терминала)"
    />
  );
}

/* ---------------- emoji picker ---------------- */
const EMOJI_SET = ['⭐','📁','🗂️','🌐','🖥️','🔑','🔒','🚀','⚙️','🔥','💡','📌','📝','📦','🐘','🐳','🧪','🛠️','🗄️','📊','📈','🧭','🏠','☁️','🌍','🎯','✅','❗','🟢','🔵','🟣','🟠','🧩','📡','🔔','🎨','🧰','💻','🖧','🗃️'];
export function EmojiPicker({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  return (
    <div className="emoji-picker">
      <div className="emoji-grid">
        <button className={'emoji-btn' + (!value ? ' active' : '')} title="без эмодзи" onClick={() => onChange('')}>∅</button>
        {EMOJI_SET.map((e) => (
          <button key={e} className={'emoji-btn' + (value === e ? ' active' : '')} onClick={() => onChange(e)}>{e}</button>
        ))}
      </div>
      <input className="input emoji-input" value={value || ''} maxLength={8} placeholder="Свой эмодзи" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Выпадающий список групп с возможностью создать новую группу вводом названия. */
export function GroupSelect({ value, onChange, groups, placeholder = 'Без группы' }: {
  value?: string;
  onChange: (v: string) => void;
  groups: string[];
  placeholder?: string;
}) {
  const [creating, setCreating] = useState(false);
  const val = value || '';
  const opts = Array.from(new Set(groups.map((g) => (g || '').trim()).filter(Boolean)));
  if (val && !opts.includes(val)) opts.push(val);
  const isNew = creating || (!!val && !opts.includes(val));
  return (
    <>
      <select
        className="input"
        value={isNew ? '__new__' : val}
        onChange={(e) => {
          if (e.target.value === '__new__') { setCreating(true); onChange(''); }
          else { setCreating(false); onChange(e.target.value); }
        }}
      >
        <option value="">{placeholder}</option>
        {opts.map((g) => <option key={g} value={g}>{g}</option>)}
        <option value="__new__">+ Новая группа…</option>
      </select>
      {isNew && (
        <input
          className="input"
          autoFocus
          value={val}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Название новой группы"
          style={{ marginTop: 6 }}
        />
      )}
    </>
  );
}
