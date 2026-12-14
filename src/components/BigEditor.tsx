import React, { useEffect, useRef, useState } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { langFor } from '../lib/lang';
import { fmtSize } from '../lib/format';

const ENCODINGS = [
  ['auto', 'Авто'], ['utf-8', 'UTF-8'], ['windows-1251', 'Windows-1251'],
  ['koi8-r', 'KOI8-R'], ['iso-8859-5', 'ISO-8859-5'], ['windows-1252', 'Windows-1252'], ['utf-16le', 'UTF-16 LE']
];

export function BigEditorOverlay({
  uri,
  name,
  size,
  startOffset = 0,
  settings,
  theme,
  onClose,
  onSaved
}: {
  uri: string;
  name: string;
  size: number;
  startOffset?: number;
  settings: any;
  theme: 'dark' | 'light';
  onClose: () => void;
  onSaved?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'F10' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const viewRef = useRef<EditorView | null>(null);
  const [offset, setOffset] = useState(startOffset);
  const [loadedText, setLoadedText] = useState('');
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [total, setTotal] = useState(size);
  const [encoding, setEncoding] = useState('auto');
  const [detected, setDetected] = useState('utf-8');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const pageSize = Math.max(64 * 1024, (settings?.viewer?.pageSizeKb || 256) * 1024);

  const saveRef = useRef<() => void>(() => {});

  const load = async (off: number, enc = encoding) => {
    setBusy(true);
    setMsg('');
    try {
      const r = await api.fs.readChunkText(uri, off, pageSize, enc === 'auto' ? undefined : enc, true);
      setDetected(r.encoding);
      setLoadedText(r.text);
      setLoadedBytes(r.usedBytes);
      setOffset(off);
      setTotal(r.size);
      setDirty(false);
      if (viewRef.current) {
        viewRef.current.dispatch({ changes: { from: 0, to: viewRef.current.state.doc.length, insert: r.text } });
        viewRef.current.dispatch({ selection: { anchor: 0 } });
        viewRef.current.scrollDOM.scrollTop = 0;
      }
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load(startOffset, 'auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);

  useEffect(() => {
    if (!hostRef.current) return;
    const lang = langFor(name);
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: loadedText,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          drawSelection(),
          foldGutter(),
          bracketMatching(),
          history(),
          indentOnInput(),
          ...(lang ? [lang] : []),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          theme === 'dark' ? oneDark : [],
          EditorState.tabSize.of(settings?.editor?.tabSize || 4),
          EditorView.theme({
            '&': { height: '100%', fontSize: (settings?.editor?.fontSize || 13) + 'px', backgroundColor: 'var(--panel)' },
            '.cm-scroller': { fontFamily: 'var(--mono)', overflow: 'auto' }
          }),
          EditorView.updateListener.of((u) => { if (u.docChanged) setDirty(true); }),
          keymap.of([
            { key: 'Mod-s', run: () => { saveRef.current(); return true; } },
            ...searchKeymap, ...foldKeymap, ...historyKeymap, ...defaultKeymap
          ])
        ]
      })
    });
    viewRef.current = view;
    return () => { view.destroy(); viewRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, theme, loadedText === '' ? 'empty' : 'loaded']);

  useEffect(() => {
    if (viewRef.current && !dirty) {
      viewRef.current.dispatch({ changes: { from: 0, to: viewRef.current.state.doc.length, insert: loadedText } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedText]);

  const save = async () => {
    const view = viewRef.current;
    if (!view) return;
    setBusy(true);
    setMsg('');
    try {
      const text = view.state.doc.toString();
      const r = await api.fs.writeChunk({ uri, offset, oldLength: loadedBytes, text, encoding: detected });
      setTotal(r.size);
      setDirty(false);
      setMsg('Страница сохранена · файл ' + fmtSize(r.size));
      onSaved?.();
    } catch (e) {
      setMsg('Ошибка: ' + errText(e));
    } finally {
      setBusy(false);
    }
  };
  saveRef.current = save;

  const nextOff = offset + loadedBytes;
  const canPrev = offset > 0;
  const canNext = nextOff < total;

  return (
    <div className="overlay">
      <div className="overlay-head">
        <div className="doc-name">
          <Icon name="file" size={15} style={{ color: 'var(--accent)' }} />
          <span>{name}</span>
          {dirty && <span className="dirty-dot" title="Не сохранено" />}
          <span className="badge warn">блочный редактор</span>
        </div>
        <div className="doc-path">{uri}</div>
        <div className="spacer" />
        <select className="input" style={{ height: 26, width: 150, padding: '0 8px' }} value={encoding} onChange={(e) => { setEncoding(e.target.value); load(offset, e.target.value); }} title="Кодировка страницы">
          {ENCODINGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn sm" onClick={() => load(offset)} disabled={busy}><Icon name="refresh" size={12} />Перечитать</button>
        <button className="btn sm primary" onClick={save} disabled={!dirty || busy}>{busy ? <div className="spinner" /> : <Icon name="save" size={13} />}Сохранить страницу</button>
        <button className="icon-btn" onClick={onClose} title="Закрыть"><Icon name="x" size={15} /></button>
      </div>
      <div className="overlay-body">
        <div className="editor-host" ref={hostRef} />
      </div>
      <div className="editor-status">
        <button className="btn sm ghost" onClick={() => load(Math.max(0, offset - pageSize))} disabled={!canPrev}>← предыдущая</button>
        <button className="btn sm ghost" onClick={() => load(nextOff)} disabled={!canNext}>следующая →</button>
        <span className="mono">{fmtSize(offset)} … {fmtSize(Math.min(total, offset + loadedBytes))} из {fmtSize(total)}</span>
        <span>кодировка: {detected}</span>
        <span>{dirty ? 'изменено' : 'без изменений'}</span>
        <span className="grow" />
        {msg && <span style={{ color: msg.startsWith('Ошибка') ? 'var(--danger)' : 'var(--ok)' }}>{msg}</span>}
        <span>Ctrl+S — сохранить страницу</span>
      </div>
    </div>
  );
}
