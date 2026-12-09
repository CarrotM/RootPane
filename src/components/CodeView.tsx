import React, { useEffect, useRef } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, highlightSpecialChars } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches, setSearchQuery, findNext, findPrevious, SearchQuery } from '@codemirror/search';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { langFor } from '../lib/lang';

export function CodeView({
  text,
  name,
  theme,
  fontSize = 12.5,
  wrap = true,
  height = '100%',
  search = '',
  searchRegex = false,
  searchCase = false,
  searchNonce = 0,
  searchBack = false
}: {
  text: string;
  name: string;
  theme: 'dark' | 'light';
  fontSize?: number;
  wrap?: boolean;
  height?: string;
  search?: string;
  searchRegex?: boolean;
  searchCase?: boolean;
  searchNonce?: number;
  searchBack?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const lang = langFor(name);
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: text,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightSpecialChars(),
          foldGutter(),
          drawSelection(),
          bracketMatching(),
          highlightSelectionMatches(),
          history(),
          indentOnInput(),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          ...(lang ? [lang] : []),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          theme === 'dark' ? oneDark : [],
          wrap ? EditorView.lineWrapping : [],
          EditorView.theme({
            '&': { height, fontSize: fontSize + 'px', backgroundColor: 'var(--panel)' },
            '.cm-scroller': { fontFamily: 'var(--mono)', overflow: 'auto' }
          }),
          keymap.of([...searchKeymap, ...foldKeymap, ...historyKeymap, ...defaultKeymap])
        ]
      })
    });
    viewRef.current = view;
    return () => { view.destroy(); viewRef.current = null; };
  }, [text, name, theme, wrap, fontSize, height]);

  useEffect(() => {
    const v = viewRef.current;
    if (!v || !search) return;
    const q = new SearchQuery({ search, regexp: !!searchRegex, caseSensitive: !!searchCase });
    v.dispatch({ effects: setSearchQuery.of(q) });
    if (searchBack) findPrevious(v); else findNext(v);
    v.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, searchRegex, searchCase, searchNonce, searchBack]);

  return <div ref={hostRef} style={{ height, overflow: 'hidden' }} />;
}
