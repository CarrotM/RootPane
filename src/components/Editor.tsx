import React, { useEffect, useRef, useState } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, placeholder as cmPlaceholder } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { python } from '@codemirror/lang-python';
import { php } from '@codemirror/lang-php';
import { sql } from '@codemirror/lang-sql';
import { markdown } from '@codemirror/lang-markdown';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { Icon } from '../lib/icons';
import { langFor } from '../lib/lang';
import { api, errText } from '../api';

export function EditorOverlay({ uri, name, onClose, settings, theme, onSaved, onSave }: { uri: string; name: string; onClose: () => void; settings: any; theme: 'dark' | 'light'; onSaved?: () => void; onSave?: (text: string, encoding: string) => Promise<void> }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState({ lines: 0, chars: 0, pos: '1:1' });
  const [wrap, setWrap] = useState(settings.editor.wordWrap);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [encoding, setEncoding] = useState('utf-8');
  const [saveEnc, setSaveEnc] = useState('utf-8');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const wrapCompartment = useRef(new Compartment());

  const save = async () => {
    const view = viewRef.current;
    if (!view) return;
    setSaving(true);
    try {
      const body = view.state.doc.toString();
      if (onSave) await onSave(body, saveEnc);
      else await api.fs.writeText(uri, body, saveEnc);
      setDirty(false);
      setEncoding(saveEnc);
      setSavedAt(Date.now());
      onSaved?.();
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api.fs.readText(uri, ((settings.editor.maxSizeMb || 12) + 2) * 1024 * 1024, 'auto');
        setEncoding(r.encoding || 'utf-8');
        setSaveEnc(r.encoding || 'utf-8');
        if (cancelled || !hostRef.current) return;
        const lang = langFor(name);
        const view = new EditorView({
          parent: hostRef.current,
          state: EditorState.create({
            doc: r.text,
            extensions: [
              lineNumbers(),
              highlightActiveLineGutter(),
              highlightActiveLine(),
              foldGutter(),
              drawSelection(),
              dropCursor(),
              rectangularSelection(),
              crosshairCursor(),
              history(),
              indentOnInput(),
              bracketMatching(),
              closeBrackets(),
              autocompletion(),
              highlightSelectionMatches(),
              EditorState.tabSize.of(settings.editor.tabSize || 4),
              ...(lang ? [lang] : []),
              syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
              theme === 'dark' ? oneDark : [],
              EditorView.updateListener.of((u) => {
                if (u.docChanged) setDirty(true);
                if (u.docChanged || u.selectionSet) {
                  const head = u.state.selection.main.head;
                  const line = u.state.doc.lineAt(head);
                  setInfo({ lines: u.state.doc.lines, chars: u.state.doc.length, pos: `${line.number}:${head - line.from + 1}` });
                }
              }),
              wrapCompartment.current.of(wrap ? EditorView.lineWrapping : []),
              EditorView.theme({
                '&': { backgroundColor: 'var(--panel)', color: 'var(--text)' },
                '.cm-gutters': { backgroundColor: 'var(--panel)', border: 'none', color: 'var(--muted-2)' },
                '.cm-activeLineGutter': { backgroundColor: 'var(--panel-2)', color: 'var(--text-soft)' },
                '.cm-activeLine': { backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)' },
                '.cm-content': { caretColor: 'var(--accent)' },
                '.cm-selectionBackground, ::selection': { backgroundColor: 'var(--accent-soft) !important' }
              }),
              keymap.of([
                { key: 'Mod-s', run: () => { saveRef.current(); return true; } },
                { key: 'Shift-Alt-f', run: () => { formatRef.current(); return true; } },
                { key: 'Mod-w', run: () => { onClose(); return true; } },
                ...closeBracketsKeymap,
                ...defaultKeymap,
                ...searchKeymap,
                ...historyKeymap,
                ...foldKeymap,
                ...completionKeymap,
                indentWithTab
              ])
            ]
          })
        });
        viewRef.current = view;
        setInfo({ lines: view.state.doc.lines, chars: view.state.doc.length, pos: '1:1' });
        setLoading(false);
        setTimeout(() => view.focus(), 50);
      } catch (e) {
        if (!cancelled) { setError(errText(e)); setLoading(false); }
      }
    })();
    return () => { cancelled = true; viewRef.current?.destroy(); viewRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);

  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({ effects: wrapCompartment.current.reconfigure(wrap ? EditorView.lineWrapping : []) });
    }
  }, [wrap]);

  const isJsonDoc = /\.(json|jsonc|geojson)$/i.test(name);
  const isPhpDoc = /\.(php|phtml)$/i.test(name) || /blade\.php$/i.test(name);
  const isConfDoc = /\.(conf|cfg|ini|htaccess)$/i.test(name) || /(^|\/)(apache2|httpd)\.conf$/i.test(name);
  const isPyDoc = /\.py$/i.test(name);

  const formatDoc = async () => {
    const view = viewRef.current;
    if (!view) return;
    const text = view.state.doc.toString();
    try {
      let out = text;
      if (isJsonDoc) {
        out = JSON.stringify(JSON.parse(text.replace(/^\uFEFF/, '')), null, 2);
      } else if (isPhpDoc) {
        out = await api.format.php(text);
      } else if (isConfDoc || isPyDoc) {
        const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
        const fixed = lines.map((l) => (isPyDoc ? l.replace(/\t/g, '    ') : l).replace(/[ \t]+$/, ''));
        while (fixed.length && fixed[fixed.length - 1] === '') fixed.pop();
        const compact: string[] = [];
        for (const l of fixed) {
          if (l === '' && compact[compact.length - 1] === '') continue;
          compact.push(l);
        }
        out = compact.join('\n') + '\n';
      } else {
        setJsonError('Форматирование доступно для JSON и PHP');
        return;
      }
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: out } });
      setJsonError(null);
    } catch (e: any) {
      setJsonError('Формат: ' + (e.message || 'ошибка разбора').split('\n')[0]);
    }
  };
  const formatRef = useRef(formatDoc);
  formatRef.current = formatDoc;

  const reloadWithEncoding = async (enc: string) => {
    if (dirty) {
      const r = await api.dialog.message({ type: 'question', title: 'Кодировка', message: 'Перечитать файл в другой кодировке? Несохранённые изменения будут потеряны.', buttons: ['Перечитать', 'Отмена'] });
      if (r !== 0) return;
    }
    try {
      const max = ((settings.editor.maxSizeMb || 12) + 2) * 1024 * 1024;
      const res = await api.fs.readText(uri, max, enc);
      setEncoding(res.encoding);
      setSaveEnc(res.encoding);
      setDirty(false);
      const view = viewRef.current;
      if (view) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: res.text } });
      }
    } catch (e) {
      setError(errText(e));
    }
  };

  const tryClose = async () => {
    if (dirty) {
      const r = await api.dialog.message({
        type: 'question',
        title: 'Несохранённые изменения',
        message: `Сохранить изменения в «${name}»?`,
        buttons: ['Сохранить и закрыть', 'Закрыть без сохранения', 'Отмена'],
        detail: 'Файл изменён в редакторе.'
      });
      if (r === 0) { await save(); onClose(); return; }
      if (r === 1) { onClose(); return; }
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F10') { e.preventDefault(); e.stopPropagation(); tryClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const converting = saveEnc !== encoding;

  return (
    <div className="overlay">
      <div className="overlay-head">
        <div className="doc-name">
          <Icon name="edit" size={15} style={{ color: 'var(--accent)' }} />
          <span>{name}</span>
          {dirty && <span className="dirty-dot" title="Не сохранено" />}
        </div>
        <div className="doc-path">{uri}</div>
        <div className="spacer" />
        {(isJsonDoc || isPhpDoc) && (
          <button className="btn sm" onClick={formatDoc} title="Форматировать (Alt+Shift+F)"><Icon name="braces" size={13} />{isPhpDoc ? 'PHP' : isJsonDoc ? 'JSON' : isPyDoc ? 'PY' : 'CONF'}</button>
        )}
        <select className="input" style={{ height: 26, width: 132, padding: '0 8px' }} value={encoding} onChange={(e) => reloadWithEncoding(e.target.value)} title="Кодировка файла (перечитать)">
          {['utf-8', 'windows-1251', 'koi8-r', 'iso-8859-5', 'windows-1252', 'utf-16le', 'utf-16be'].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <select className="input" style={{ height: 26, width: 132, padding: '0 8px' }} value={saveEnc} onChange={(e) => setSaveEnc(e.target.value)} title="Сохранить в кодировке">
          {['utf-8', 'windows-1251', 'koi8-r', 'iso-8859-5', 'windows-1252', 'utf-16le', 'utf-16be'].map((e) => <option key={e} value={e}>→ {e}</option>)}
        </select>
        <button className="btn sm" onClick={() => setWrap(!wrap)} title="Перенос строк"><Icon name="text" size={13} />{wrap ? 'Перенос вкл' : 'Перенос выкл'}</button>
        <button className="btn sm" onClick={save} disabled={(!dirty && saveEnc === encoding) || saving}>
          {saving ? <div className="spinner" /> : <Icon name="save" size={13} />}Сохранить
        </button>
        <button className="icon-btn" onClick={tryClose} title="Закрыть (Ctrl+W)"><Icon name="x" size={15} /></button>
      </div>
      <div className="overlay-body">
        <div className="editor-host" ref={hostRef} />
      </div>
      <div className="editor-status">
        <span>{info.pos}</span>
        <span>{info.lines} строк</span>
        <span>{info.chars} симв.</span>
        <span>{name.split('.').pop()?.toUpperCase()}</span>
        <span title="Кодировка файла">{encoding}{saveEnc !== encoding ? ' → ' + saveEnc : ''}</span>
        {jsonError && <span style={{ color: 'var(--danger)' }}>{jsonError}</span>}
        {dirty ? <span style={{ color: 'var(--warn)' }}>изменено</span> : savedAt ? <span style={{ color: 'var(--ok)' }}>сохранено</span> : <span>без изменений</span>}
        <span className="grow" />
        {error && <span style={{ color: 'var(--danger)' }}>{error}</span>}
        <span>Ctrl+S — сохранить</span>
      </div>
    </div>
  );
}
