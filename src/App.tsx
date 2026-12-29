import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { Pane } from './components/Pane';
import { EditorOverlay } from './components/Editor';
import { ViewerOverlay } from './components/Viewer';
import { TerminalDock, TerminalSession } from './components/TerminalDock';
import { ContextMenu, CtxItem, Modal, ProgressOverlay, Toast, Toasts, Field, HotkeyInput } from './components/ui';
import {
  ArchiveDialog, ConnectionDialog, DeleteDialog, ExtractDialog, MkdirDialog, NetworkDialog, PermDialog, RenameDialog,
  SearchDialog, SshConfigDialog, TransferDialog, NewFileDialog
} from './components/Dialogs';
import { SettingsDialog } from './components/SettingsDialog';
import { BigEditorOverlay } from './components/BigEditor';
import { ArchivePasswordDialog, BookmarkDialog, ConflictDialog, FavoritePathDialog, GroupDialog, HelpDialog, PasteFilesDialog, ProfileTemplatesDialog, SshChooserDialog, SudoDialog, TemplateEditDialog } from './components/ExtraDialogs';
import { TooltipLayer } from './components/TooltipLayer';
import { ScopedTemplate } from './components/TemplatesMenu';
import { Icon } from './lib/icons';
import { api, errText } from './api';
import { Bookmark, Connection, ConnectionFavorite, Entry, PaneState, Settings, TabState } from './types';
import { basename, fromB64url, arcRoot, parseUri, parentUri, resolveRemote } from './lib/uri';
import { computeView } from './lib/view';
import { fmtSize } from './lib/format';
import { currentKeys, resolveAction, matchSpec, formatSpec } from './lib/keys';
import { isMedia } from './lib/lang';
import { allTemplateGroups } from './lib/templates';

const uid = () => Math.random().toString(36).slice(2, 10);
const MB = 1024 * 1024;
type ViewMode = 'both' | 'terminal' | 'files';
const ALL_VIEW_MODES: ViewMode[] = ['both', 'terminal', 'files'];
function allowedViewModes(st: any): ViewMode[] {
  const list = (st?.ui?.viewModes || ALL_VIEW_MODES).filter((m: any) => ALL_VIEW_MODES.includes(m));
  return list.length ? list : ALL_VIEW_MODES;
}
function resolveViewMode(st: any): ViewMode {
  const modes = allowedViewModes(st);
  const cur = st?.ui?.viewMode as ViewMode;
  return modes.includes(cur) ? cur : modes[0];
}

/** Устойчивый CSS-селектор кнопки для привязки горячей клавиши. */
function cssPathFor(el: HTMLElement): string {
  const dh = el.getAttribute('data-hotkey');
  if (dh) return `[data-hotkey="${dh.replace(/["\\]/g, '\\$&')}"]`;
  if (el.id) return '#' + el.id;
  const parts: string[] = [];
  let node: HTMLElement | null = el;
  while (node && node !== document.body && node.nodeType === 1) {
    if (node.id) { parts.unshift('#' + node.id); break; }
    const h = node.getAttribute('data-hotkey');
    if (h) { parts.unshift(`[data-hotkey="${h.replace(/["\\]/g, '\\$&')}"]`); break; }
    let tag = node.tagName.toLowerCase();
    const parent = node.parentElement;
    if (!parent) break;
    const sibs = Array.from(parent.children).filter((x) => x.tagName === node!.tagName);
    if (sibs.length > 1) tag += `:nth-of-type(${sibs.indexOf(node) + 1})`;
    parts.unshift(tag);
    node = parent;
  }
  return parts.join(' > ');
}

const DEFAULT_SETTINGS: any = {
  theme: 'dark', accent: '#5b9dff',
  ui: { showHidden: false, dirsFirst: true, sortBy: 'name', sortDir: 'asc', fontSize: 13, rowHeight: 28, showIcons: true, confirmDelete: true, useTrash: true, splitRatio: 0.5, showSidebar: true, terminalHeight: 300, dateFormat: 'short', layout: 'dual', restoreTabs: false, sidebarWidth: 236, viewMode: 'both', viewModes: ['both', 'terminal', 'files'] },
  editor: { fontSize: 13, wordWrap: true, tabSize: 4, autoSave: false, maxSizeMb: 12 },
  terminal: { fontSize: 13, fontFamily: 'Cascadia Mono, Consolas, monospace', cursorBlink: true },
  viewer: { pageSizeKb: 256, csvHeader: true, csvDelimiter: 'auto' },
  syncthing: { enabled: false, url: 'http://127.0.0.1:8384', apiKey: '', refreshSec: 5 },
  templates: [], keys: {}, connections: [], bookmarks: [], lastTabs: { left: [], right: [] }
};

type SftpSession = { id: string; label: string; host: string; home: string; connId: string };
type Progress = { opId: string; title: string; name: string; bytes: number; totalBytes: number; files: number; filesTotal: number };
type Loc = { kind: 'local' | 'sftp'; uri: string; connId?: string; path?: string; label: string };

type DialogState =
  | { type: 'transfer'; mode: 'copy' | 'move'; items: Entry[]; destUri: string; initialName?: string }
  | { type: 'mkdir' }
  | { type: 'rename'; item: Entry }
  | { type: 'delete'; items: Entry[] }
  | { type: 'archive'; items: Entry[] }
  | { type: 'extract'; archiveUri: string; entries: string[] }
  | { type: 'arcpass'; archiveUri: string; paneId: 'left' | 'right'; name: string }
  | { type: 'network' }
  | { type: 'netauth'; drive: any }
  | { type: 'conn'; initial?: Connection | null }
  | { type: 'connections' }
  | { type: 'sshconfig' }
  | { type: 'settings'; tab?: string }
  | { type: 'search' }
  | { type: 'bookmark'; initial?: Bookmark | null }
  | { type: 'help' }
  | { type: 'group'; initial?: { id?: string; name?: string; color?: string; parentId?: string }; scope?: 'bm' | 'conn'; parentId?: string }
  | { type: 'sudo'; tab: TabState }
  | { type: 'templates'; connection: Connection }
  | { type: 'conflicts'; pending: { mode: 'copy' | 'move'; items: Entry[]; destUri: string; newName?: string; destName?: string } }
  | { type: 'newfile' }
  | { type: 'templateEdit'; template: any }
  | { type: 'favorite'; connectionId: string; initialPath?: string; initialName?: string }
  | { type: 'sshChooser' }
  | { type: 'perm'; kind: 'chmod' | 'chown'; items: Entry[] }
  | { type: 'pasteFiles'; files: string[]; destUri: string; destLabel: string }
  | null;

const normUri = (uri: string): string => String(uri || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

export default function App() {
  const [info, setInfo] = useState<any>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [panes, setPanes] = useState<{ left: PaneState; right: PaneState } | null>(null);
  const [activePane, setActivePane] = useState<'left' | 'right'>('left');
  const [drives, setDrives] = useState<any[]>([]);
  const [sessions, setSessions] = useState<SftpSession[]>([]);
  const [terminals, setTerminals] = useState<TerminalSession[]>([]);
  const sessionPolicyRef = useRef<string>('');
  const sessionDeleteRef = useRef<{ trash: boolean } | null>(null);
  const termPrevRef = useRef<string[]>([]);
  const [focusFlash, setFocusFlash] = useState('');
  const [externalAsk, setExternalAsk] = useState<{ uri: string; temp: string; name: string } | null>(null);
  const focusFlashTimer = useRef<any>(null);
  const collapsedSectionsRef = useRef<string[]>([]);
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [updateEvent, setUpdateEvent] = useState<any>(null);
  const updateChecked = useRef(false);
  const termsReadyRef = useRef(false);
  const lastTermsRef = useRef('');
  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [termHeight, setTermHeight] = useState(300);
  const [editor, setEditor] = useState<{ uri: string; name: string; size: number } | null>(null);
  const [viewer, setViewer] = useState<{ uri: string; name: string; size: number; mtime: number } | null>(null);
  const [bigEditor, setBigEditor] = useState<{ uri: string; name: string; size: number; offset: number } | null>(null);
  const lastPos = useRef<Record<string, string>>({});
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; items: CtxItem[] } | null>(null);
  const [hotkeyEdit, setHotkeyEdit] = useState<{ key: string; label: string; current: string } | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [busyCancel, setBusyCancel] = useState(false);
  const [syncthing, setSyncthing] = useState<{ enabled: boolean; data?: any; error?: string }>({ enabled: false });

  const panesRef = useRef(panes);
  panesRef.current = panes;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const terminalsRef = useRef<TerminalSession[]>([]);
  const activeTermRef = useRef<string | null>(null);
  const activePaneRef = useRef(activePane);
  terminalsRef.current = terminals;
  activeTermRef.current = activeTerm;
  activePaneRef.current = activePane;

  const toast = useCallback((type: Toast['type'], text: string, title?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, text, title }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 8000 : 4200);
  }, []);

  /* ------------- external settings changes (Syncthing folder) ------------- */
  useEffect(() => {
    const off = (window as any).api?.onSettingsExternal?.((async () => {
      try {
        const st = await api.settings.get();
        setSettings(st);
        const d = await api.fs.drives();
        setDrives(d);
        toast('ok', 'Настройки обновлены из Syncthing');
      } catch (_) {}
    }));
    return () => { if (typeof off === 'function') off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const off = (window as any).api?.onExternalChanged?.((payload: any) => {
      if (payload && payload.uri && payload.temp) setExternalAsk((prev) => prev || payload);
    });
    return () => { if (typeof off === 'function') off(); };
  }, []);

  /* ---------------------------------- theme ---------------------------------- */
  const theme: 'dark' | 'light' = useMemo(() => {
    if (settings.theme === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    return settings.theme as 'dark' | 'light';
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty('--accent', settings.accent);
    document.documentElement.style.setProperty('--accent-soft', `color-mix(in srgb, ${settings.accent} 16%, transparent)`);
    document.documentElement.style.setProperty('--accent-softer', `color-mix(in srgb, ${settings.accent} 8%, transparent)`);
    document.body.style.fontSize = settings.ui.fontSize + 'px';
  }, [theme, settings.accent, settings.ui.fontSize]);

  /* ---------------------------------- tabs ---------------------------------- */
  const makeTab = (uri: string): TabState => {
    const p = parseUri(uri);
    const sess = sessionsRef.current.find((s) => s.id === p.sessionId);
    return {
      id: 'tab_' + uid(), uri, label: basename(uri) || uri, kind: p.kind, entries: [], loading: true, error: null,
      cursor: 0, selected: [], anchor: 0, sortBy: settingsRef.current.ui?.sortBy || 'name', sortDir: settingsRef.current.ui?.sortDir || 'asc',
      filter: '', history: [uri], hIdx: 0, sessionId: p.sessionId, connId: sess?.connId, connName: sess?.label, homePath: sess?.home
    };
  };

  const openChooserTab = (paneId: 'left' | 'right') => {
    const base = makeTab(info?.special?.home || 'C:/');
    const tab: TabState = { ...base, id: 'tab_' + uid(), uri: '', label: 'Подключение', kind: 'chooser', loading: false, error: null, entries: [], selected: [], cursor: 0, history: [], hIdx: 0 };
    setPanes((prev) => (prev ? { ...prev, [paneId]: { ...prev[paneId], tabs: [...prev[paneId].tabs, tab], activeId: tab.id } } : prev));
  };

  const updateTab = (paneId: 'left' | 'right', tabId: string, patch: Partial<TabState> | ((t: TabState) => Partial<TabState>)) => {
    setPanes((prev) => {
      if (!prev) return prev;
      const pane = prev[paneId];
      return { ...prev, [paneId]: { ...pane, tabs: pane.tabs.map((t) => (t.id === tabId ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)) } };
    });
  };

  const fetchInto = useCallback(async (paneId: 'left' | 'right', tabId: string, uri: string) => {
    try {
      const tabBefore = (panesRef.current && panesRef.current[paneId].tabs.find((t) => t.id === tabId)) || null;
      const res = await api.fs.list(uri, { sudo: !!(tabBefore && tabBefore.sudo) });
      const sess = sessionsRef.current.find((s) => s.id === parseUri(res.uri).sessionId);
      const hasParent = parentUri(res.uri || uri) && parentUri(res.uri || uri) !== (res.uri || uri);
      const resolved = res.uri || uri;
      let cursor = 0; // MC-style: cursor starts on '..'
      let selected: string[] = [];
      const savedName = lastPos.current[normUri(resolved)];
      const tabNow = (panesRef.current && panesRef.current[paneId].tabs.find((t) => t.id === tabId)) || null;
      if (savedName && tabNow) {
        const probe = { ...tabNow, uri: resolved, entries: res.entries, filter: '' };
        const v = computeView(probe as any, settingsRef.current);
        const idx = v.findIndex((x) => x.name === savedName);
        if (idx >= 0) { cursor = idx; selected = [v[idx].uri]; }
      }
      updateTab(paneId, tabId, {
        uri: res.uri || uri, entries: res.entries, loading: false, error: null, cursor, selected, anchor: cursor,
        kind: res.kind, sessionId: parseUri(res.uri).sessionId, connId: sess?.connId, connName: sess?.label, homePath: sess?.home
      });
    } catch (e: any) {
      updateTab(paneId, tabId, { loading: false, error: errText(e), entries: [] });
    }
  }, []);

  const refreshTab = useCallback((paneId: 'left' | 'right', tabId?: string) => {
    const pane = panesRef.current?.[paneId];
    if (!pane) return;
    const tab = pane.tabs.find((t) => t.id === (tabId || pane.activeId));
    if (!tab) return;
    updateTab(paneId, tab.id, { loading: true });
    fetchInto(paneId, tab.id, tab.uri);
  }, [fetchInto]);

  const refreshBoth = () => { refreshTab('left'); refreshTab('right'); };

  const navigate = useCallback((paneId: 'left' | 'right', uri: string, opts: { newTab?: boolean; push?: boolean } = {}) => {
    const pane = panesRef.current?.[paneId];
    if (!pane) return;
    const tab = pane.tabs.find((t) => t.id === pane.activeId) || pane.tabs[0];
    let target = uri === '..' ? (parentUri(tab.uri) || tab.uri) : uri;
    const sess = sessionsRef.current.find((s) => s.id === parseUri(target).sessionId);
    if (opts.newTab) {
      const nt = makeTab(target);
      nt.connName = sess?.label;
      nt.connId = sess?.connId;
      nt.homePath = sess?.home;
      setPanes((prev) => prev ? { ...prev, [paneId]: { ...prev[paneId], tabs: [...prev[paneId].tabs, nt], activeId: nt.id } } : prev);
      fetchInto(paneId, nt.id, target);
      return;
    }
    try {
      const v = computeView(tab, settingsRef.current);
      const cur = v[tab.cursor];
      if (cur && !cur.synthetic) lastPos.current[normUri(tab.uri)] = cur.name;
    } catch (_) {}
    const hist = opts.push === false ? tab.history : [...tab.history.slice(0, tab.hIdx + 1), target];
    const hIdx = opts.push === false ? tab.hIdx : hist.length - 1;
    updateTab(paneId, tab.id, {
      uri: target, loading: true, error: null, cursor: 0, selected: [], anchor: 0, filter: '', history: hist, hIdx,
      kind: parseUri(target).kind, sessionId: parseUri(target).sessionId, connId: sess?.connId || tab.connId,
      connName: sess?.label || tab.connName, homePath: sess?.home || tab.homePath, label: basename(target)
    });
    fetchInto(paneId, tab.id, target);
  }, [fetchInto]);

  const goHistory = (paneId: 'left' | 'right', dir: -1 | 1) => {
    const pane = panesRef.current?.[paneId];
    if (!pane) return;
    const tab = pane.tabs.find((t) => t.id === pane.activeId);
    if (!tab) return;
    const idx = Math.max(0, Math.min(tab.history.length - 1, tab.hIdx + dir));
    if (idx === tab.hIdx) return;
    const target = tab.history[idx];
    updateTab(paneId, tab.id, { uri: target, hIdx: idx, loading: true, cursor: 0, selected: [], kind: parseUri(target).kind, sessionId: parseUri(target).sessionId });
    fetchInto(paneId, tab.id, target);
  };

  const openUri = (uri: string, newTab = false) => navigate(activePaneRef.current, uri, { newTab });

  const tabOf = (paneId: 'left' | 'right'): TabState | null => {
    const pane = panesRef.current?.[paneId];
    if (!pane) return null;
    return pane.tabs.find((t) => t.id === pane.activeId) || pane.tabs[0] || null;
  };

  const viewOf = (paneId: 'left' | 'right'): Entry[] => {
    const tab = tabOf(paneId);
    return tab ? computeView(tab, settingsRef.current) : [];
  };

  const selectionOf = (paneId: 'left' | 'right'): Entry[] => {
    const tab = tabOf(paneId);
    if (!tab) return [];
    const view = computeView(tab, settingsRef.current);
    const sel = new Set(tab.selected);
    const selected = view.filter((e) => sel.has(e.uri) && !e.synthetic);
    if (selected.length) return selected;
    const cur = view[tab.cursor];
    return cur && !cur.synthetic ? [cur] : [];
  };

  const sudoSessions = useMemo(() => {
    const set = new Set<string>();
    if (!panes) return set;
    for (const p of [panes.left, panes.right]) for (const t of p.tabs) if (t.sudo && t.sessionId) set.add(t.sessionId);
    return set;
  }, [panes]);

  /* ---------------------------------- boot ---------------------------------- */
  useEffect(() => {
    (async () => {
      try {
        const [inf, st] = await Promise.all([api.app.info(), api.settings.get()]);
        setInfo(inf);
        setSettings(st);
        collapsedSectionsRef.current = st.ui.collapsedSections || [];
        setTermHeight(st.ui.terminalHeight || 300);
        const home = inf.special.home as string;
        const last = st.lastTabs || {};
        const descToUri = async (d: any): Promise<string | null> => {
          if (!d) return null;
          if (d.kind === 'sftp' && d.connId) {
            try {
              const conn = (st.connections || []).find((c: Connection) => c.id === d.connId);
              if (!conn) return null;
              const r = await api.ssh.sftpConnect(conn);
              const sess: SftpSession = { id: r.id, label: conn.name || conn.host, host: `${conn.user}@${conn.host}`, home: r.home, connId: conn.id };
              sessionsRef.current = [...sessionsRef.current.filter((s) => s.id !== r.id), sess];
              setSessions((s) => [...s.filter((x) => x.id !== r.id), sess]);
              return `sftp://${r.id}${d.path || r.home}`;
            } catch (_) { return null; }
          }
          return d.uri || null;
        };
        const leftDesc = st.ui.restoreTabs && last.left?.length ? last.left : [{ kind: 'local', uri: st.lastPaths?.left || home }];
        const rightDesc = st.ui.restoreTabs && last.right?.length ? last.right : [{ kind: 'local', uri: st.lastPaths?.right || home }];
        const builds: { left: TabState[]; right: TabState[] } = { left: [], right: [] };
        for (const d of leftDesc.slice(0, 8)) {
          const u = (await descToUri(d)) || home;
          builds.left.push(makeTab(u));
        }
        for (const d of rightDesc.slice(0, 8)) {
          const u = (await descToUri(d)) || home;
          builds.right.push(makeTab(u));
        }
        if (!builds.left.length) builds.left.push(makeTab(home));
        if (!builds.right.length) builds.right.push(makeTab(home));
        const lastActiveL = st.lastTabs?.activeLeft;
        const lastActiveR = st.lastTabs?.activeRight;
        const leftPane: PaneState = { id: 'left', tabs: builds.left, activeId: builds.left.find((t) => t.uri === lastActiveL)?.id || builds.left[0].id };
        const rightPane: PaneState = { id: 'right', tabs: builds.right, activeId: builds.right.find((t) => t.uri === lastActiveR)?.id || builds.right[0].id };
        setPanes({ left: leftPane, right: rightPane });
        await Promise.all([
          ...builds.left.map((t) => fetchInto('left', t.id, t.uri)),
          ...builds.right.map((t) => fetchInto('right', t.id, t.uri))
        ]);
        await refreshDrives();

        // восстановление терминалов — фоном, не задерживая старт приложения
        const savedTerms = st.terminal?.restore ? (st.terminal.sessions || []) : [];
        if (savedTerms.length) {
          setTimeout(() => {
            void (async () => {
              const slots = await Promise.all(savedTerms.slice(0, 8).map(async (d: any) => {
                try {
                  if (d.kind === 'local') {
                    const r = await api.local.start({ cwd: d.cwd });
                    return { id: r.id, connId: 'local', title: r.shellName || d.title || 'Терминал', kind: 'local' as const, alive: true, shellName: r.shellName, flavor: r.flavor, cwd: (r as any).cwd || d.cwd };
                  }
                  if (d.connId) {
                    const c = (st.connections || []).find((x: Connection) => x.id === d.connId);
                    if (!c) return null;
                    const r = await api.ssh.shellOpen(c);
                    return { id: r.id, connId: c.id, title: c.name || c.host, connection: c, alive: true };
                  }
                } catch (_) {}
                return null;
              }));
              const restored = slots.filter(Boolean) as TerminalSession[];
              if (restored.length) {
                setTerminals(restored);
                const idx = Number.isFinite(st.terminal.activeSession) ? Math.min(st.terminal.activeSession, restored.length - 1) : restored.length - 1;
                setActiveTerm(restored[Math.max(0, idx)].id);
                ensureTerminalShown();
              }
              termsReadyRef.current = true;
            })();
          }, 60);
        } else {
          termsReadyRef.current = true;
        }
      } catch (e) {
        toast('error', errText(e));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* persist terminal sessions (только описания, процессы перезапускаются) */
  useEffect(() => {
    if (!termsReadyRef.current) return;
    if (!settings.terminal?.restore) return;
    const desc = terminals.map((t) => ({
      kind: t.kind || 'ssh',
      connId: t.connId,
      title: t.title,
      cwd: t.cwd,
      shellName: t.shellName,
      flavor: t.flavor
    }));
    const activeSession = terminals.findIndex((t) => t.id === activeTerm);
    const key = JSON.stringify({ desc, activeSession });
    if (key === lastTermsRef.current) return;
    lastTermsRef.current = key;
    api.settings.patch({ terminal: { sessions: desc, activeSession } }).catch(() => {});
  }, [terminals, activeTerm, settings.terminal?.restore]);

  /* обновления: проверка при старте (можно отключить в настройках) */
  useEffect(() => {
    if (!info || updateChecked.current) return;
    if (settings.updates?.enabled === false || settings.updates?.checkOnStart === false) return;
    updateChecked.current = true;
    api.updater.check()
      .then((r: any) => { if (r && r.available) setUpdateInfo(r); })
      .catch(() => {});
  }, [info, settings.updates?.enabled, settings.updates?.checkOnStart]);

  useEffect(() => api.events.updaterEvent((p: any) => setUpdateEvent(p)), []);

  const refreshDrives = async () => {
    try {
      const [d, n] = await Promise.all([api.fs.drives(), api.net.list()]);
      const net = (n.network || []).map((x: any) => ({ letter: x.letter, path: `${x.letter}:\\`, label: x.unc, unc: x.unc, total: 0, free: 0, kind: 'network' }));
      setDrives([...(d || []), ...net]);
    } catch (_) {}
  };

  /* persist last local paths (used when tab restore is off) */
  useEffect(() => {
    if (!panes) return;
    const t = setTimeout(() => {
      const localOnly = (u?: string) => (u && !u.startsWith('sftp://') && !u.startsWith('arc://') ? u : undefined);
      const lt = panes.left.tabs.find((x) => x.id === panes.left.activeId);
      const rt = panes.right.tabs.find((x) => x.id === panes.right.activeId);
      api.settings.patch({ lastPaths: { left: localOnly(lt?.uri), right: localOnly(rt?.uri) } }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [panes]);

  /* persist last tabs */
  useEffect(() => {
    if (!panes || !settings.ui.restoreTabs) return;
    const t = setTimeout(() => {
      const serialize = (pane: PaneState) => pane.tabs.map((tab) => {
        if (tab.kind === 'sftp' && tab.connId) return { kind: 'sftp', connId: tab.connId, path: parseUri(tab.uri).path };
        if (tab.kind === 'local') return { kind: 'local', uri: tab.uri };
        return null;
      }).filter(Boolean);
      const left = panes.left.tabs.find((x) => x.id === panes.left.activeId);
      const right = panes.right.tabs.find((x) => x.id === panes.right.activeId);
      api.settings.patch({ lastTabs: { left: serialize(panes.left), right: serialize(panes.right), activeLeft: left?.uri, activeRight: right?.uri } }).catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, [panes, settings.ui.restoreTabs]);

  /* ---------------------------------- events ---------------------------------- */
  useEffect(() => {
    const offTopic = api.events.opProgress((p: any) => {
      setProgress((cur) => (cur && cur.opId === p.opId ? { ...cur, name: p.name || cur.name, bytes: p.bytes || 0, totalBytes: p.totalBytes || 0, files: p.files || 0, filesTotal: p.filesTotal || cur.filesTotal } : cur));
    });
    const offTerm = api.events.termClosed((p: any) => setTerminals((ts) => ts.map((t) => (t.id === p.id ? { ...t, alive: false } : t))));
    const offSftp = api.events.sftpClosed((p: any) => setSessions((s) => s.filter((x) => x.id !== p.id)));
    const offWin = api.events.winState((p: any) => setMaximized(!!p.maximized));
    api.app.isMaximized().then(setMaximized).catch(() => {});
    return () => { offTopic(); offTerm(); offSftp(); offWin(); };
  }, []);

  /* syncthing */
  useEffect(() => {
    const cfg = settings.syncthing || ({} as any);
    if (!cfg.enabled) { setSyncthing({ enabled: false }); return; }
    let alive = true;
    const tick = async () => {
      try {
        const data = await api.syncthing.status();
        if (alive) setSyncthing({ enabled: true, data });
      } catch (e) {
        if (alive) setSyncthing({ enabled: true, error: errText(e) });
      }
    };
    tick();
    const iv = setInterval(tick, Math.max(2, cfg.refreshSec || 5) * 1000);
    return () => { alive = false; clearInterval(iv); };
  }, [settings.syncthing?.enabled, settings.syncthing?.url, settings.syncthing?.apiKey, settings.syncthing?.refreshSec]);

  /* ---------------------------------- sessions ---------------------------------- */
  const ensureSession = async (connId: string): Promise<string> => {
    const existing = sessionsRef.current.find((s) => s.connId === connId);
    if (existing) return existing.id;
    const conn = settingsRef.current.connections.find((c) => c.id === connId);
    if (!conn) throw new Error('Профиль подключения не найден');
    const r = await api.ssh.sftpConnect(conn);
    const sess: SftpSession = { id: r.id, label: conn.name || conn.host, host: `${conn.user}@${conn.host}`, home: r.home, connId: conn.id };
    sessionsRef.current = [...sessionsRef.current.filter((x) => x.id !== r.id), sess];
    setSessions((s) => [...s.filter((x) => x.id !== r.id), sess]);
    return r.id;
  };

  const openSftp = async (c: Connection, paneId?: 'left' | 'right', atPath?: string) => {
    const pid = paneId || activePaneRef.current;
    const canCancel = typeof (window.api.ssh as any)?.cancelConnect === 'function';
    setBusy('Подключение к ' + c.host + '…'); setBusyCancel(canCancel);
    try {
      const id = await ensureSession(c.id);
      const sess = sessionsRef.current.find((s) => s.id === id)!;
      let start = c.defaultPath ? (c.defaultPath.startsWith('/') ? c.defaultPath : sess.home + '/' + c.defaultPath) : sess.home;
      if (atPath) {
        const p = String(atPath);
        start = p === '~' ? sess.home : p.startsWith('~/') ? sess.home.replace(/\/$/, '') + '/' + p.slice(2) : (p.startsWith('/') ? p : sess.home.replace(/\/$/, '') + '/' + p);
      }
      navigate(pid, `sftp://${id}${start}`, { newTab: true });
      toast('ok', `${c.user}@${c.host} подключён`, 'SFTP');
    } catch (err) {
      const msg = errText(err);
      if (/отмен/i.test(msg)) toast('info', 'Подключение отменено', 'SFTP');
      else toast('error', msg, 'SFTP: ошибка подключения');
    } finally { setBusy(null); setBusyCancel(false); }
  };

  const closeSession = async (id: string) => {
    await api.ssh.sftpClose(id).catch(() => {});
    setSessions((s) => s.filter((x) => x.id !== id));
    setPanes((prev) => {
      if (!prev) return prev;
      const patch: any = {};
      for (const k of ['left', 'right'] as const) {
        patch[k] = { ...prev[k], tabs: prev[k].tabs.map((t) => (t.sessionId === id ? { ...t, error: 'SFTP-сессия закрыта', loading: false } : t)) };
      }
      return patch;
    });
  };

  const toggleGroup = (id: string, scope: 'bm' | 'conn' = 'conn') => {
    const ui: any = settingsRef.current.ui || {};
    const field = scope === 'bm' ? 'collapsedBookmarkGroups' : 'collapsedConnGroups';
    const cur = new Set<string>(ui[field] ?? ui.collapsedGroups ?? []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    patchSettings({ ui: { [field]: [...cur] } });
  };

  const deleteGroup = async (id: string, scope: 'bm' | 'conn' = 'conn') => {
    if (!window.confirm('Удалить группу? Элементы останутся, но без группы.')) return;
    if (scope === 'bm') {
      const all = settingsRef.current.bookmarkGroups || [];
      const doomed = new Set<string>([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const g of all) if (g.parentId && doomed.has(g.parentId) && !doomed.has(g.id)) { doomed.add(g.id); grew = true; }
      }
      const groups = all.filter((g) => !doomed.has(g.id));
      const bookmarks = settingsRef.current.bookmarks.map((b) => (b.groupId && doomed.has(b.groupId) ? { ...b, groupId: '' } : b));
      await patchSettings({ bookmarkGroups: groups, bookmarks });
      toast('info', 'Группа избранного удалена, закладки перенесены в общий список');
      return;
    }
    const groups = (settingsRef.current.connectionGroups || []).filter((g) => g.id !== id);
    const connections = settingsRef.current.connections.map((c) => (c.groupId === id ? { ...c, groupId: '' } : c));
    await patchSettings({ connectionGroups: groups, connections });
    toast('info', 'Группа удалена, подключения перенесены в общий список');
  };

  const reorderGroups = (ids: string[], scope: 'bm' | 'conn' = 'conn') => {
    const src = scope === 'bm' ? (settingsRef.current.bookmarkGroups || []) : (settingsRef.current.connectionGroups || []);
    const byId = new Map(src.map((g) => [g.id, g]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const g of src) if (!ids.includes(g.id)) next.push(g);
    patchSettings(scope === 'bm' ? { bookmarkGroups: next } : { connectionGroups: next });
  };

  const moveBookmarkToGroup = (bookmarkId: string, groupId: string) => {
    patchSettings({ bookmarks: settingsRef.current.bookmarks.map((b) => (b.id === bookmarkId ? { ...b, groupId } : b)) });
    toast('ok', 'Закладка перемещена');
  };

  const reorderConnections = (ids: string[]) => {
    const byId = new Map((settingsRef.current.connections || []).map((c) => [c.id, c]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const c of settingsRef.current.connections || []) if (!ids.includes(c.id)) next.push(c);
    patchSettings({ connections: next });
  };

  const reorderBookmarks = async (ids: string[]) => {
    const byId = new Map(settings.bookmarks.map((b: any) => [b.id, b]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const b of settings.bookmarks) if (!ids.includes(b.id)) next.push(b);
    patchSettings({ bookmarks: next });
  };

  /* ---------------------------------- terminals ---------------------------------- */
  const activateTerm = (id: string | null) => {
    const prev = activeTermRef.current;
    if (prev && prev !== id) termPrevRef.current = [prev, ...termPrevRef.current.filter((x) => x !== prev && x !== id)].slice(0, 30);
    setActiveTerm(id);
  };
  const openTerminal = async (c: Connection | null, atPath?: string) => {
    if (!c) { setDialog({ type: 'conn' }); ensureTerminalShown(); return; }
    const nativeApi: any = window.api;
    const canCancel = typeof nativeApi?.ssh?.cancelConnect === 'function';
    setBusy('SSH-сессия…'); setBusyCancel(canCancel);
    try {
      const r = await api.ssh.shellOpen(c);
      const sess: TerminalSession = { id: r.id, connId: c.id, title: c.name || c.host, connection: c, alive: true, cwd: atPath };
      setTerminals((t) => [...t, sess]);
      activateTerm(r.id);
      ensureTerminalShown();
      if (atPath) {
        const p = String(atPath);
        const q = (x: string) => "'" + x.replace(/'/g, "'" + String.fromCharCode(92) + "''") + "'";
        const cd = p === '~' ? 'cd ~' : p.startsWith('~/') ? 'cd ~/' + q(p.slice(2)) : 'cd -- ' + q(p);
        setTimeout(() => { api.ssh.shellWrite(r.id, cd + String.fromCharCode(13)).catch(() => {}); }, 700);
      }
    } catch (e) {
      const msg = errText(e);
      if (/отмен/i.test(msg)) toast('info', 'Подключение отменено', 'SSH');
      else toast('error', msg, 'SSH: ошибка подключения');
    } finally { setBusy(null); setBusyCancel(false); }
  };

  const openLocalTerminal = async (atPath?: string) => {
    try {
      const at = typeof atPath === 'string' ? atPath : '';
      const tab = tabOf(activePaneRef.current);
      const cwd = at || (tab && tab.kind === 'local' ? parseUri(tab.uri).path : info?.special?.home);
      const r = await api.local.start({ cwd });
      const sess: TerminalSession = { id: r.id, connId: 'local', title: r.shellName || info?.supports?.shellName || 'Терминал', kind: 'local', alive: true, shellName: r.shellName, flavor: r.flavor, cwd: (r as any).cwd };
      setTerminals((t) => [...t, sess]);
      activateTerm(r.id);
      ensureTerminalShown();
    } catch (e) {
      toast('error', errText(e), 'PowerShell');
    }
  };

  const focusTerminal = () => {
    if (!terminalsRef.current.length) {
      if (settingsRef.current.connections.length) openTerminal(settingsRef.current.connections[0]);
      else openLocalTerminal();
      return;
    }
    const id = activeTermRef.current || terminalsRef.current.find((t) => t.alive)?.id || terminalsRef.current[0].id;
    activateTerm(id);
    ensureTerminalShown();
    setTimeout(() => {
      const pane = document.querySelector('.dock-term-pane.active') || document.querySelector('.dock');
      const ta = pane ? (pane.querySelector('.xterm-helper-textarea') as HTMLElement | null) : null;
      ta?.focus();
    }, 80);
  };

  const focusFileManager = () => {
    const pane = document.querySelector('.pane:not(.inactive) .list-body, .pane .list-body');
    (pane as HTMLElement | null)?.focus();
  };

  const openTerminalHere = async (uri?: string) => {
    const tab = tabOf(activePaneRef.current);
    if (!tab) return;
    if (resolveViewMode(settingsRef.current) === 'files') patchSettings({ ui: { viewMode: 'both' } });
    const target = uri || tab.uri;
    if (tab.kind === 'sftp') {
      const sess = sessions.find((s) => s.id === tab.sessionId);
      const conn = settings.connections.find((c) => c.id === sess?.connId);
      if (conn) await openTerminal(conn, parseUri(target).path);
      return;
    }
    if (tab.kind === 'local') await openLocalTerminal(parseUri(target).path);
  };

  const closeTerminal = async (id: string) => {
    const list = terminalsRef.current;
    const idx = list.findIndex((x) => x.id === id);
    const remaining = list.filter((x) => x.id !== id);
    const closingActive = activeTermRef.current === id;
    termPrevRef.current = termPrevRef.current.filter((x) => x !== id);
    await api.ssh.shellClose(id).catch(() => {});
    setTerminals(remaining);
    if (!closingActive) return;
    // Переключаемся на предыдущую активную вкладку, иначе на предыдущую по списку.
    let next: string | null = null;
    for (const h of termPrevRef.current) {
      if (remaining.some((x) => x.id === h)) { next = h; break; }
    }
    if (!next && idx > 0 && remaining[idx - 1]) next = remaining[idx - 1].id;
    if (!next && idx >= 0) {
      const after = remaining[idx] || remaining[remaining.length - 1] || null;
      next = after ? after.id : null;
    }
    termPrevRef.current = termPrevRef.current.filter((x) => x !== next);
    setActiveTerm(next);
    if (next) {
      setTimeout(() => { (document.querySelector('.dock-term-pane.active .xterm-helper-textarea') as HTMLElement | null)?.focus(); }, 80);
    } else {
      ensureTerminalShown();
    }
  };

  const localTemplates: ScopedTemplate[] = useMemo(() => {
    const glob = (settings.templates || []).map((t) => ({ ...t, scope: 'global' as const }));
    const loc = (settings.localTemplates || []).map((t) => ({ ...t, scope: 'local' as const }));
    return [...glob, ...loc];
  }, [settings.templates, settings.localTemplates]);
  useEffect(() => {
    setTerminals((ts) => ts.map((t) => {
      const fresh = (settings.connections || []).find((c) => c.id === t.connId);
      return fresh && fresh !== t.connection ? { ...t, connection: fresh } : t;
    }));
  }, [settings.connections]);

  const activeTermConn = terminals.find((t) => t.id === activeTerm)?.connection;
  const mergedTemplates: ScopedTemplate[] = useMemo(() => {
    const glob = (settings.templates || []).map((t) => ({ ...t, scope: 'global' as const }));
    const prof = (activeTermConn?.templates || []).map((t) => ({ ...t, scope: 'profile' as const, connectionId: activeTermConn.id }));
    return [...glob, ...prof];
  }, [settings.templates, activeTermConn]);

  /* ---------------------------------- file ops ---------------------------------- */
  const mkdir = async (name: string) => {
    const tab = tabOf(activePane);
    if (!tab) return;
    try {
      if (tab.kind === 'sftp' && tab.sudo) await api.ssh.sudoMkdir({ sessionId: tab.sessionId, path: (parseUri(tab.uri).path + '/' + name).replace(/\/+/g, '/') });
      else await api.fs.mkdir(tab.uri, name);
      refreshTab(activePane);
      setDialog(null);
    } catch (e) { toast('error', errText(e)); }
  };

  const rename = async (item: Entry, name: string) => {
    const tab = tabOf(activePane);
    try {
      if (tab && tab.kind === 'sftp' && tab.sudo) {
        const dir = parseUri(item.uri).path.replace(/\/[^/]+$/, '');
        await api.ssh.sudoRename({ sessionId: tab.sessionId, from: parseUri(item.uri).path, to: dir + '/' + name });
      } else {
        await api.fs.rename(item.uri, name);
      }
      refreshTab(activePane);
      setDialog(null);
    } catch (e) { toast('error', errText(e)); }
  };

  const newFile = async (name: string) => {
    const tab = tabOf(activePane);
    if (!tab) return;
    try {
      const uri = await api.fs.join(tab.uri, name);
      await api.fs.writeText(uri, '');
      setDialog(null);
      refreshTab(activePane);
      setTimeout(() => setEditor({ uri, name, size: 0 }), 250);
    } catch (e) { toast('error', errText(e)); }
  };

  const doDelete = async (items: Entry[], trash: boolean, remember = false) => {
    setDialog(null);
    if (remember) sessionDeleteRef.current = { trash };
    const tab = tabOf(activePaneRef.current);
    try {
      if (tab && tab.kind === 'sftp' && tab.sudo) {
        await api.ssh.sudoRemove({ sessionId: tab.sessionId, paths: items.map((i) => parseUri(i.uri).path) });
        toast('ok', `Удалено (sudo): ${items.length}`);
      } else {
        const r = await api.fs.remove(items.map((i) => i.uri), { trash });
        if (r.errors && r.errors.length) toast('warn', r.errors[0].error, 'Часть файлов не удалена');
        else toast('ok', `Удалено: ${r.removed}`);
      }
      refreshBoth();
    } catch (e) { toast('error', errText(e)); }
  };
  const askDelete = (items: Entry[]) => {
    if (!items.length) return;
    if (sessionDeleteRef.current) { void doDelete(items, sessionDeleteRef.current.trash, false); return; }
    setDialog({ type: 'delete', items });
  };

  const runTransfer = async (mode: 'copy' | 'move', items: Entry[], destUri: string, policy: string, newName?: string) => {
    setDialog(null);
    const target = destUri;
    const clean = (newName || '').trim();
    const destName = items.length === 1 && clean && clean !== items[0].name ? clean : undefined;
    const opId = 'op_' + uid();
    const effPolicy = policy === 'ask' && sessionPolicyRef.current ? sessionPolicyRef.current : policy;
    setProgress({ opId, title: mode === 'copy' ? 'Копирование' : 'Перемещение', name: '', bytes: 0, totalBytes: 0, files: 0, filesTotal: items.length });
    try {
      const r = await api.fs.transfer({ uris: items.map((i) => i.uri), destUri: target, mode, policy: effPolicy, opId, destName });
      if (r && r.needsDecision) { setProgress(null); setDialog({ type: 'conflicts', pending: { mode, items, destUri, newName: clean, destName } }); return; }
      if (r && r.errors && r.errors.length) toast('warn', r.errors[0].error, 'Ошибки при переносе');
      else toast('ok', mode === 'copy' ? `Скопировано: ${r?.copied ?? items.length}` : `Перемещено: ${r?.moved ?? items.length}`);
      refreshBoth();
    } catch (e) {
      toast('error', errText(e), mode === 'copy' ? 'Ошибка копирования' : 'Ошибка перемещения');
    } finally { setProgress(null); }
  };

  const doPasteFiles = async (files: string[], destUri: string, destLabel: string, policy: 'rename' | 'replace' | 'skip') => {
    setDialog(null);
    const opId = 'op_' + uid();
    setProgress({ opId, title: 'Вставка файлов', name: '', bytes: 0, totalBytes: 0, files: 0, filesTotal: files.length });
    try {
      const r = await api.fs.transfer({ uris: files, destUri, mode: 'copy', policy, opId });
      if (r?.errors?.length) toast('warn', r.errors[0].error, 'Вставка файлов');
      else toast('ok', `Вставлено файлов: ${r?.copied ?? files.length}`, destLabel);
      const destNorm = String(destUri || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      (['left', 'right'] as const).forEach((pid) => {
        const t = tabOf(pid);
        if (t && String(t.uri || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === destNorm) refreshTab(pid);
      });
    } catch (e) {
      toast('error', errText(e), 'Ошибка вставки');
    } finally { setProgress(null); }
  };

  const copyFilesToClipboard = async (items: Entry[], label = '') => {
    const usable = (items || []).filter((e) => e && !e.synthetic && !String(e.uri || '').startsWith('arc://'));
    if (!usable.length) { toast('info', 'Нечего копировать в буфер обмена'); return; }
    fileClipboardRef.current = { uris: usable.map((e) => e.uri) };
    const localPaths: string[] = [];
    for (const e of usable) {
      const u = String(e.uri || '');
      if (/^(?:sftp|arc):/i.test(u)) continue;
      let path = String(e.path || u);
      if (path.startsWith('file://')) { path = path.slice(7); if (path.startsWith('/') && path[2] === ':') path = path.slice(1); }
      if (path) localPaths.push(path);
    }
    try {
      if (localPaths.length && (window.api as any)?.app?.setClipboardFiles) await (window.api as any).app.setClipboardFiles(localPaths);
      toast('ok', localPaths.length ? `Скопировано в буфер обмена: ${usable.length}` : `Скопировано в буфер приложения: ${usable.length}`, label || undefined);
    } catch (e) { toast('error', errText(e), 'Буфер обмена'); }
  };

  const askPasteSelection = async (destUri: string, destLabel: string) => {
    if (String(destUri).startsWith('arc://')) { toast('info', 'Вставка файлов в архив недоступна — распакуйте архив'); return; }
    const anyApi: any = window.api;
    try {
      let files: string[] = [];
      if (anyApi?.app?.clipboardFiles) {
        try { files = (await anyApi.app.clipboardFiles()) || []; } catch (_) { files = []; }
      }
      if ((!files || !files.length) && fileClipboardRef.current?.uris?.length) files = fileClipboardRef.current.uris.slice();
      if (!files || !files.length) { toast('info', 'В буфере обмена нет файлов'); return; }
      setDialog({ type: 'pasteFiles', files, destUri, destLabel });
    } catch (e) { toast('error', errText(e), 'Буфер обмена'); }
  };

  const doArchive = async (items: Entry[], name: string, format: string, password: string, level: number) => {
    const tab = tabOf(activePane);
    if (!tab || tab.kind !== 'local') { toast('error', 'Создавать архивы можно только в локальной папке'); return; }
    setDialog(null);
    const ext = format === 'tar.gz' ? '.tar.gz' : format === 'tar.bz2' ? '.tar.bz2' : '.' + format;
    const destUri = await api.fs.join(tab.uri, name + ext);
    setBusy('Создание архива…');
    try {
      await api.arc.create({ destUri, uris: items.map((i) => i.uri), format, password, level });
      toast('ok', 'Архив создан: ' + name + ext);
      refreshTab(activePane);
    } catch (e) { toast('error', errText(e), 'Ошибка создания архива'); } finally { setBusy(null); }
  };

  const unlockArchive = async (archiveUri: string, password: string): Promise<string | null> => {
    try {
      await api.arc.setPassword({ archiveUri, password });
      return null;
    } catch (e: any) {
      const m = errText(e);
      return /неверн|wrong password|парол/i.test(m) ? 'Неверный пароль' : m;
    }
  };

  const doExtract = async (archiveUri: string, entries: string[], destUri: string, password: string) => {
    setDialog(null);
    setBusy('Распаковка…');
    try {
      await api.arc.extract({ archiveUri, entries, destUri, password });
      toast('ok', 'Распаковано в ' + destUri);
      refreshBoth();
    } catch (e) { toast('error', errText(e), 'Ошибка распаковки'); } finally { setBusy(null); }
  };

  const uploadToPane = () => {
    const tab = tabOf(activePane);
    if (!tab || tab.kind !== 'sftp') return;
    api.dialog.openFile({ title: 'Загрузить файлы на сервер', multi: true }).then(async (files: string[] | string | null) => {
      if (!files) return;
      const list = Array.isArray(files) ? files : [files];
      const opId = 'op_' + uid();
      setProgress({ opId, title: 'Загрузка на сервер', name: '', bytes: 0, totalBytes: 0, files: 0, filesTotal: list.length });
      try {
        const r = await api.fs.transfer({ uris: list, destUri: tab.uri, mode: 'copy', policy: 'rename', opId });
        if (r?.errors?.length) toast('warn', r.errors[0].error);
        else toast('ok', `Загружено файлов: ${r?.copied ?? list.length}`);
        refreshTab(activePane);
      } catch (e) { toast('error', errText(e)); } finally { setProgress(null); }
    });
  };

  const downloadFromPane = () => {
    const tab = tabOf(activePane);
    if (!tab || tab.kind !== 'sftp') return;
    const items = selectionOf(activePane);
    api.dialog.openFolder({ title: 'Скачать в папку' }).then(async (dir: string | null) => {
      if (!dir) return;
      const opId = 'op_' + uid();
      setProgress({ opId, title: 'Скачивание с сервера', name: '', bytes: 0, totalBytes: 0, files: 0, filesTotal: items.length });
      try {
        const r = await api.fs.transfer({ uris: items.map((i) => i.uri), destUri: dir, mode: 'copy', policy: 'rename', opId });
        if (r?.errors?.length) toast('warn', r.errors[0].error);
        else toast('ok', `Скачано файлов: ${r?.copied ?? items.length}`);
      } catch (e) { toast('error', errText(e)); } finally { setProgress(null); }
    });
  };

  const saveEditorFile = async (uri: string, text: string, encoding = 'utf-8') => {
    const d = parseUri(uri);
    if (d.kind === 'sftp' && sudoSessions.has(d.sessionId!)) {
      await api.ssh.sudoWrite({ sessionId: d.sessionId, path: d.path, text, encoding });
      return;
    }
    await api.fs.writeText(uri, text, encoding);
  };

  /* ---------------------------------- selection ---------------------------------- */
  const rangeUris = (view: Entry[], a: number, b: number) => {
    const [s, e] = a <= b ? [a, b] : [b, a];
    return view.slice(s, e + 1).filter((x) => !x.synthetic).map((x) => x.uri);
  };

  const shiftSelRef = useRef<{ paneId: string; tabId: string; anchor: number; base: string[] } | null>(null);
  const setCursor = (paneId: 'left' | 'right', i: number, mods?: { shift?: boolean; ctrl?: boolean; keepSelection?: boolean }) => {
    const tab = tabOf(paneId);
    if (!tab) return;
    const view = viewOf(paneId);
    const idx = Math.max(0, Math.min(view.length - 1, i));
    const entry = view[idx];
    if (!entry) return;
    if (entry.synthetic) { updateTab(paneId, tab.id, { cursor: idx, ...((mods?.keepSelection || mods?.shift) ? {} : { anchor: idx, selected: [] }) }); return; }
    if (mods?.shift) {
      // Shift+перемещение: инвертируем выделение в диапазоне от опорного файла
      // (того, где указатель был в начале Shift-серии) до текущего положения.
      // Повторное прохождение снимает выделение, обратное — возвращает.
      const old = tab.cursor ?? idx;
      let st = shiftSelRef.current;
      if (!st || st.paneId !== paneId || st.tabId !== tab.id) {
        st = { paneId, tabId: tab.id, anchor: old, base: [...tab.selected] };
        shiftSelRef.current = st;
      }
      const sel = new Set(st.base);
      const lo = Math.min(st.anchor, idx), hi = Math.max(st.anchor, idx);
      for (let k = lo; k <= hi; k++) {
        const e = view[k];
        if (!e || e.synthetic) continue;
        if (sel.has(e.uri)) sel.delete(e.uri); else sel.add(e.uri);
      }
      updateTab(paneId, tab.id, { cursor: idx, anchor: idx, selected: [...sel] });
      return;
    }
    shiftSelRef.current = null;
    if (mods?.keepSelection && !mods.shift && !mods.ctrl) {
      // просто перемещение указателя — выделение сохраняется
      updateTab(paneId, tab.id, { cursor: idx, anchor: idx });
      return;
    }
    if (mods?.ctrl) {
      const sel = new Set(tab.selected);
      sel.has(entry.uri) ? sel.delete(entry.uri) : sel.add(entry.uri);
      updateTab(paneId, tab.id, { cursor: idx, anchor: idx, selected: [...sel] });
      return;
    }
    updateTab(paneId, tab.id, { cursor: idx, anchor: idx, selected: [entry.uri] });
  };

  const moveCursor = (delta: number, extend = false) => {
    const paneNow = activePaneRef.current;
    const tab = tabOf(paneNow);
    if (!tab) return;
    const view = viewOf(paneNow);
    setCursor(paneNow, tab.cursor + delta, { shift: extend, keepSelection: !extend });
    if (delta === 0) return;
    // keep cursor visible handled by FileList
    void view;
  };

  const toggleSelect = (paneId: 'left' | 'right', i?: number) => {
    const tab = tabOf(paneId);
    if (!tab) return;
    const view = viewOf(paneId);
    const idx = i ?? tab.cursor;
    const entry = view[idx];
    if (!entry || entry.synthetic) return;
    const sel = new Set(tab.selected);
    sel.has(entry.uri) ? sel.delete(entry.uri) : sel.add(entry.uri);
    updateTab(paneId, tab.id, { selected: [...sel], cursor: Math.min(view.length - 1, idx + 1), anchor: Math.min(view.length - 1, idx + 1) });
  };

  const selectAll = () => {
    const tab = tabOf(activePane);
    if (!tab) return;
    updateTab(activePane, tab.id, { selected: viewOf(activePane).filter((e) => !e.synthetic).map((e) => e.uri) });
  };

  /* ---------------------------------- bookmarks ---------------------------------- */
  const currentLoc = (paneId: 'left' | 'right'): Loc => {
    const tab = tabOf(paneId)!;
    const sess = sessionsRef.current.find((s) => s.id === tab.sessionId);
    return {
      kind: tab.kind === 'sftp' ? 'sftp' : 'local',
      uri: tab.uri,
      connId: sess?.connId,
      path: tab.kind === 'sftp' ? parseUri(tab.uri).path : undefined,
      label: tab.kind === 'sftp' ? `${sess?.label || 'sftp'}:${parseUri(tab.uri).path}` : tab.uri
    };
  };

  const openBookmark = async (b: Bookmark) => {
    try {
      const resolveLoc = async (p: any): Promise<string> => {
        if (p.kind === 'sftp') {
          const sid = await ensureSession(p.connId);
          return `sftp://${sid}${p.path || '/'}`;
        }
        return p.uri;
      };
      if (b.kind === 'group' && b.panes?.length) {
        const l = await resolveLoc(b.panes[0]);
        navigate('left', l);
        if (b.panes[1]) {
          const r = await resolveLoc(b.panes[1]);
          navigate('right', r);
        }
        return;
      }
      if (b.kind === 'sftp') {
        if (!b.connId) { toast('error', 'Закладка без профиля — пересоздайте её'); return; }
        const sid = await ensureSession(b.connId);
        navigate(activePaneRef.current, `sftp://${sid}${b.path || '/'}`);
        return;
      }
      navigate(activePaneRef.current, b.uri || '');
    } catch (e) {
      toast('error', errText(e), 'Не удалось открыть закладку');
    }
  };

  const saveBookmark = async (patch: Partial<Bookmark>) => {
    const initial = dialog?.type === 'bookmark' ? dialog.initial : null;
    if (initial) await api.bookmark.update(initial.id, patch);
    else await api.bookmark.add(patch as any);
    setSettings(await api.settings.get());
    setDialog(null);
    toast('ok', 'Закладка сохранена');
  };

  /* ---------------------------------- sudo ---------------------------------- */
  const toggleSudo = async (tab: TabState) => {
    if (tab.sudo) {
      await api.ssh.sudoDrop(tab.sessionId).catch(() => {});
      updateTab(activePane, tab.id, { sudo: false });
      setTimeout(refreshBoth, 40);
      toast('info', 'sudo выключен');
      return;
    }
    const sess = sessions.find((s) => s.id === tab.sessionId);
    const conn = settings.connections.find((c) => c.id === sess?.connId);
    if (conn?.sudoPassword) {
      await api.ssh.sudoSet({ sessionId: tab.sessionId, password: conn.sudoPassword });
      updateTab(activePane, tab.id, { sudo: true });
      setTimeout(refreshBoth, 40);
      toast('ok', 'sudo включён (пароль из профиля)', 'sudo');
      return;
    }
    setDialog({ type: 'sudo', tab });
  };

  const enableSudo = async (tab: TabState, password: string) => {
    try {
      await api.ssh.sudoSet({ sessionId: tab.sessionId, password });
      updateTab(activePane, tab.id, { sudo: true });
      setDialog(null);
      setTimeout(refreshBoth, 40);
      toast('ok', 'sudo включён — чтение каталогов, запись и команды идут через root', 'sudo');
    } catch (e) {
      toast('error', errText(e));
    }
  };

  /* ---------------------------------- dialogs helpers ---------------------------------- */
  const openTransferDialog = (mode: 'copy' | 'move') => {
    const paneId = activePaneRef.current;
    const items = selectionOf(paneId);
    if (!items.length) return;
    const other = paneId === 'left' ? 'right' : 'left';
    const otherTab = tabOf(other);
    if (!otherTab) return;
    setDialog({ type: 'transfer', mode, items, destUri: otherTab.uri, initialName: items.length === 1 ? items[0].name : undefined });
  };

  const extractTarget = () => {
    const other = activePane === 'left' ? 'right' : 'left';
    const t = tabOf(other);
    return t ? t.uri : (info?.special?.home || '');
  };

  const openExtractDialog = (archiveUri?: string, entries: string[] = []) => {
    let aUri = archiveUri;
    if (!aUri) {
      const tab = tabOf(activePaneRef.current);
      if (tab?.kind === 'arc') aUri = fromB64url((tab.uri.match(/^arc:\/\/([^!]+)!/) || [])[1] || '');
      else {
        const items = selectionOf(activePane).filter((i) => i.archive || /\.(zip|7z|rar|tar|gz|tgz|bz2|xz)$/i.test(i.name));
        if (items[0]) aUri = items[0].uri;
      }
    }
    if (!aUri) { toast('info', 'Выберите архив'); return; }
    setDialog({ type: 'extract', archiveUri: aUri, entries });
  };

  const saveConnection = async (c: Connection) => {
    const saved = await api.conn.save(c);
    setSettings(await api.settings.get());
    setTerminals((ts) => ts.map((t) => (t.connId === saved.id ? { ...t, connection: saved, title: saved.name || saved.host } : t)));
    return saved;
  };
  const saveConnectionFavorite = async (name: string, path: string) => {
    if (dialog?.type !== 'favorite') return;
    const conn = settingsRef.current.connections.find((c) => c.id === dialog.connectionId);
    if (!conn) { setDialog(null); return; }
    const clean = path.trim().replace(/\/+$/, '') || '/';
    const fav: ConnectionFavorite = { id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim() || clean.split('/').filter(Boolean).pop() || '/', path: clean };
    await saveConnection({ ...conn, favorites: [...(conn.favorites || []), fav] });
    setDialog(null);
    toast('ok', fav.name, 'Избранный путь сохранён');
  };

  const removeConnectionFavorite = async (c: Connection, f: ConnectionFavorite) => {
    await saveConnection({ ...c, favorites: (c.favorites || []).filter((x) => x.id !== f.id) });
    toast('info', f.name, 'Удалено из избранного подключения');
  };

  const openAddFavorite = (c: Connection) => {
    let path = '';
    const tab = tabOf(activePaneRef.current);
    const ftSess = sessionsRef.current.find((x) => x.id === tab?.sessionId);
    if (tab?.kind === 'sftp' && ftSess?.connId === c.id) path = parseUri(tab.uri).path || '/';
    if (!path) {
      const at = terminalsRef.current.find((t) => t.id === activeTermRef.current && t.connId === c.id);
      if (at?.cwd && at.cwd !== '~') path = at.cwd;
    }
    if (!path) path = c.defaultPath || '/';
    setDialog({ type: 'favorite', connectionId: c.id, initialPath: path, initialName: path.split('/').filter(Boolean).pop() || 'Корень' });
  };

  const sshToolbarClick = () => {
    const mode = resolveViewMode(settingsRef.current);
    const activeSess = terminalsRef.current.find((t) => t.id === activeTermRef.current);
    if (mode !== 'terminal') {
      const tab = tabOf(activePaneRef.current);
      if (tab?.kind === 'sftp') {
        const sess = sessionsRef.current.find((s) => s.id === tab.sessionId);
        const conn = settingsRef.current.connections.find((c) => c.id === sess?.connId);
        if (conn) { void openTerminal(conn, parseUri(tab.uri).path); return; }
      }
    }
    if (activeSess && activeSess.kind !== 'local' && activeSess.connection) {
      const at = activeSess.cwd && activeSess.cwd !== '~' ? activeSess.cwd : undefined;
      void openTerminal(activeSess.connection, at);
      return;
    }
    const tab = tabOf(activePaneRef.current);
    if (tab?.kind === 'sftp') {
      const sess = sessionsRef.current.find((s) => s.id === tab.sessionId);
      const conn = settingsRef.current.connections.find((c) => c.id === sess?.connId);
      if (conn) { void openTerminal(conn, parseUri(tab.uri).path); return; }
    }
    setDialog({ type: 'sshChooser' });
  };

  const importFromConfig = async (hosts: any[]) => {
    const all = await api.conn.list();
    for (const h of hosts) {
      const low = (v: any) => String(v || '').toLowerCase();
      const existing = (all || []).find((c: any) =>
        (low(c.configAlias) && low(c.configAlias) === low(h.alias)) ||
        (low(c.host) && (low(c.host) === low(h.alias) || low(c.host) === low(h.host)) && (!c.user || !h.user || low(c.user) === low(h.user)))
      );
      if (existing) {
        await api.conn.save({ ...existing, id: existing.id, keyPath: h.keyPath || existing.keyPath || '', configAlias: h.alias, proxyJump: existing.proxyJump || h.proxyJump || '', auth: h.keyPath ? 'key' : existing.auth });
      } else {
        await api.conn.save({ id: '', name: h.alias, host: h.host, port: h.port || 22, user: h.user || '', auth: 'key', keyPath: h.keyPath || '', configAlias: h.alias, proxyJump: h.proxyJump || '', color: '#5b9dff', templates: [] } as any);
      }
    }
    setSettings(await api.settings.get());
    toast('ok', `Импортировано профилей: ${hosts.length}`);
  };

  /* ---------------------------------- open/edit ---------------------------------- */
  const openEntry = async (paneId: 'left' | 'right', e: Entry) => {
    if (e.synthetic) { navigate(paneId, '..'); return; }
    if (e.isDir) { navigate(paneId, e.uri); return; }
    if (e.archive) {
      const target = arcRoot(e.uri);
      try {
        await api.fs.list(target);
        navigate(paneId, target);
      } catch (err: any) {
        const msg = errText(err);
        if (/ARCHIVE_PASSWORD_REQUIRED|парол|password|шифр|encrypted/i.test(msg)) {
          setDialog({ type: 'arcpass', archiveUri: e.uri, paneId, name: e.name });
        } else navigate(paneId, target);
      }
      return;
    }
    const extCfg = settingsRef.current.external;
    if (extCfg?.enabled) {
      const ext = (e.name.split('.').pop() || '').toLowerCase();
      const parseList = (v: string) => String(v || '').split(/[,\s]+/).map((x) => x.trim().replace(/^\./, '').toLowerCase()).filter(Boolean);
      const rules = (extCfg.rules && extCfg.rules.length) ? extCfg.rules : [{ extensions: extCfg.extensions, command: extCfg.command }];
      for (const rule of rules) {
        if (!rule.command) continue;
        const list = parseList(rule.extensions);
        if (list.includes('*') || list.includes(ext)) {
          try { await api.fs.openWith(e.uri, rule.command); return; }
          catch (err) { toast('error', errText(err), 'Внешний редактор'); }
        }
      }
    }
    try { await api.fs.open(e.uri); } catch (err) { toast('error', errText(err), 'Не удалось открыть файл'); }
  };

  const openEditor = (entry: { uri: string; name: string; size?: number; mtime?: number }) => {
    if (isMedia(entry.name)) { openViewer(entry); return; }
    const limit = (settings.editor.maxSizeMb || 12) * MB;
    if ((entry.size || 0) > limit) {
      setBigEditor({ uri: entry.uri, name: entry.name, size: entry.size || 0, offset: 0 });
      return;
    }
    setEditor({ uri: entry.uri, name: entry.name, size: entry.size || 0 });
  };

  const openViewer = (entry: { uri: string; name: string; size?: number; mtime?: number }) => {
    setViewer({ uri: entry.uri, name: entry.name, size: entry.size || 0, mtime: entry.mtime || 0 });
  };

  /* ---------------------------------- context menu ---------------------------------- */
  const showContext = (e: React.MouseEvent, entry: Entry | null) => {
    const items: CtxItem[] = [];
    const tab = tabOf(activePane);
    if (entry) {
      if (!entry.synthetic && !tab?.selected.includes(entry.uri)) {
        if (tab) updateTab(activePane, tab.id, { selected: [entry.uri], anchor: tab.cursor });
      }
      if (entry.synthetic) {
        items.push({ label: 'Перейти на уровень выше', icon: 'arrow-up', key: 'Backspace', action: () => navigate(activePane, '..') });
      } else {
        items.push({ label: entry.isDir ? 'Открыть папку' : entry.archive ? 'Открыть архив' : 'Открыть', icon: entry.isDir ? 'folder-open' : 'external', action: () => openEntry(activePane, entry) });
        if (!entry.isDir && !entry.archive) {
          items.push({ label: 'Просмотр', icon: 'eye', key: 'F3', action: () => openViewer(entry) });
          items.push({ label: 'Редактировать', icon: 'edit', key: 'F4', action: () => openEditor(entry) });
        }
        items.push({ sep: true });
        items.push({ label: 'Копировать в другую панель', icon: 'copy', key: 'F5', action: () => openTransferDialog('copy') });
        items.push({ label: 'Переместить в другую панель', icon: 'move', key: 'F6', action: () => openTransferDialog('move') });
        items.push({ label: 'Переименовать', icon: 'edit', key: 'F2', action: () => setDialog({ type: 'rename', item: entry }), disabled: tab?.kind === 'arc' });
        items.push({ label: 'Удалить', icon: 'trash', key: 'F8', danger: true, action: () => askDelete(selectionOf(activePane)) });
        items.push({ sep: true });
        items.push({ label: 'Копировать в буфер обмена', icon: 'copy', key: 'Ctrl+C', action: () => { void copyFilesToClipboard(selectionOf(activePane)); } });
        items.push({ label: 'Вставить из буфера обмена', icon: 'download', key: 'Ctrl+V', action: () => { void askPasteSelection(tab.uri, tab.label || tab.uri); } });
        if (entry.archive) items.push({ label: 'Распаковать…', icon: 'archive', action: () => openExtractDialog(entry.uri) });
        items.push({ label: 'Создать архив из выделенного', icon: 'archive', action: () => setDialog({ type: 'archive', items: selectionOf(activePane) }) });
        items.push({ label: 'Открыть терминал в этой папке', icon: 'terminal', action: () => openTerminalHere(entry.isDir ? entry.uri : tab?.uri) });
        if (tab?.kind === 'sftp') {
          items.push({ sep: true });
          items.push({ label: 'Права доступа (chmod)…', icon: 'lock', action: () => setDialog({ type: 'perm', kind: 'chmod', items: selectionOf(activePane) }) });
          items.push({ label: 'Владелец (chown)…', icon: 'shieldkey', action: () => setDialog({ type: 'perm', kind: 'chown', items: selectionOf(activePane) }) });
          items.push({ sep: true });
          items.push({ label: 'Скачать…', icon: 'download', action: downloadFromPane });
          items.push({ label: 'Загрузить файлы…', icon: 'upload', action: uploadToPane });
          items.push({ label: tab.sudo ? 'Выключить sudo' : 'Работать через sudo…', icon: 'shieldkey', action: () => toggleSudo(tab) });
        }
        items.push({ sep: true });
        items.push({ label: 'Свойства', icon: 'info', action: () => openViewer(entry) });
      }
    } else {
      items.push({ label: 'Создать папку', icon: 'folder', key: 'F7', action: () => setDialog({ type: 'mkdir' }) });
      items.push({ label: 'Создать файл', icon: 'file', key: 'Shift+F4', action: () => setDialog({ type: 'newfile' }) });
      items.push({ sep: true });
      items.push({ label: 'Обновить', icon: 'refresh', key: 'Ctrl+R', action: () => refreshTab(activePane) });
      items.push({ label: 'Показать скрытые', icon: 'eye', action: () => patchSettings({ ui: { showHidden: !settings.ui.showHidden } }) });
      items.push({ label: 'Поиск…', icon: 'search', key: 'Alt+F7', action: () => setDialog({ type: 'search' }) });
      items.push({ label: 'Открыть терминал в этой папке', icon: 'terminal', action: () => openTerminalHere() });
      if (tab?.kind === 'sftp') {
        items.push({ sep: true });
        items.push({ label: 'Загрузить файлы…', icon: 'upload', action: uploadToPane });
        items.push({ label: tab.sudo ? 'Выключить sudo' : 'sudo…', icon: 'shieldkey', action: () => toggleSudo(tab) });
        const sess = sessions.find((s) => s.id === tab.sessionId);
        const c = settings.connections.find((x) => x.id === sess?.connId);
        if (c) items.push({ label: 'SSH-терминал', icon: 'terminal', action: () => openTerminal(c) });
      }
    }
    setCtx({ x: e.clientX, y: e.clientY, items });
  };

  const doPerm = async (kind: 'chmod' | 'chown', items: Entry[], value: string, recursive: boolean) => {
    const tab = tabOf(activePane);
    if (!tab || tab.kind !== 'sftp') throw new Error('Только для SFTP');
    const paths = items.map((i) => parseUri(i.uri).path);
    if (kind === 'chmod') {
      await api.ssh.chmod({ sessionId: tab.sessionId, paths, mode: (recursive ? '-R ' : '') + value, sudo: !!tab.sudo });
    } else {
      await api.ssh.chown({ sessionId: tab.sessionId, paths, owner: (recursive ? '-R ' : '') + value, sudo: !!tab.sudo });
    }
    refreshTab(activePane);
    toast('ok', `${items.length} → ${value}`, kind === 'chmod' ? 'chmod' : 'chown');
  };

  /* ---------------------------------- settings ---------------------------------- */
  const patchSettings = async (p: any) => {
    const next = await api.settings.patch(p);
    setSettings(next);
  };

  /* ------------------------ экспорт/импорт общих команд ------------------------ */
  const exportCommonCommands = async () => {
    try {
      const st = await api.settings.get();
      const payload = {
        type: 'rootpane-common-commands',
        version: 1,
        exportedAt: new Date().toISOString(),
        templates: st.templates || [],
        templateGroupColors: st.templateGroupColors || {}
      };
      const p = await api.dialog.saveFile({ title: 'Экспорт общих команд', defaultPath: 'rootpane-commands.json' });
      if (!p) return;
      await api.fs.writeText(p, JSON.stringify(payload, null, 2), 'utf-8');
      toast('ok', `Экспортировано команд: ${(st.templates || []).length}`, p);
    } catch (e) { toast('error', errText(e), 'Экспорт команд'); }
  };
  const importCommonCommands = async () => {
    try {
      const p = await api.dialog.openFile({ title: 'Импорт общих команд' });
      if (!p) return;
      const rr: any = await api.fs.readText(p, 5 * MB);
      const txt = typeof rr === 'string' ? rr : (rr && typeof rr.text === 'string' ? rr.text : '');
      const data = JSON.parse(String(txt || ''));
      const incoming: any[] = Array.isArray(data) ? data : (Array.isArray(data?.templates) ? data.templates : []);
      if (!incoming.length) { toast('warn', 'В файле нет общих команд'); return; }
      const st = await api.settings.get();
      const cur: any[] = Array.isArray(st.templates) ? st.templates : [];
      const merged = [...cur];
      let added = 0, updated = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object' || !String(raw.command || '').trim()) continue;
        const cmd = String(raw.command).trim();
        const item = {
          id: raw.id || 't_' + uid(),
          name: String(raw.name || cmd.slice(0, 30)).trim(),
          command: cmd,
          autoSend: raw.autoSend !== false,
          hotkey: raw.hotkey || '',
          group: raw.group || '',
          emoji: raw.emoji || ''
        };
        const byId = merged.findIndex((t) => t.id === item.id);
        const byCmd = merged.findIndex((t) => String(t.command || '').trim() === cmd);
        const idx = byId >= 0 ? byId : byCmd;
        if (idx >= 0) {
          if (String(merged[idx].command || '').trim() === cmd && merged[idx].name === item.name && (merged[idx].group || '') === item.group && (merged[idx].hotkey || '') === item.hotkey) continue;
          merged[idx] = { ...merged[idx], ...item, id: merged[idx].id || item.id };
          updated++;
        } else {
          if (merged.some((t) => t.id === item.id)) item.id = 't_' + uid();
          merged.push(item); added++;
        }
      }
      const colors = { ...(st.templateGroupColors || {}) };
      if (data && data.templateGroupColors && typeof data.templateGroupColors === 'object') {
        for (const [g, c] of Object.entries(data.templateGroupColors)) if (!colors[g] && typeof c === 'string') colors[g] = c;
      }
      await patchSettings({ templates: merged, templateGroupColors: colors });
      toast('ok', `Импортировано: добавлено ${added}, обновлено ${updated}`, 'Общие команды');
    } catch (e) { toast('error', errText(e), 'Импорт команд'); }
  };

  const saveButtonHotkey = async (key: string, label: string, spec: string) => {
    try {
      const raw: Record<string, string> = { ...(settingsRef.current.keys || {}) };
      if (spec) raw[key] = spec; else delete raw[key];
      await patchSettings({ keys: raw });
      try {
        const labels = JSON.parse(localStorage.getItem('fzssh.btnLabels') || '{}');
        if (spec) labels[key] = label; else delete labels[key];
        localStorage.setItem('fzssh.btnLabels', JSON.stringify(labels));
      } catch (_) {}
      setHotkeyEdit(null);
      toast('ok', spec ? `Горячая клавиша: ${formatSpec(spec)}` : 'Горячая клавиша снята', label);
    } catch (e) { toast('error', errText(e), 'Горячая клавиша'); }
  };

  /* Правая кнопка мыши на любой кнопке интерфейса — назначение горячей клавиши */
  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target && typeof target.closest === 'function' ? (target.closest('button') as HTMLElement | null) : null;
      if (!btn || btn.closest('.ctxmenu')) return;
      if ((btn as HTMLButtonElement).disabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof (e as any).stopImmediatePropagation === 'function') (e as any).stopImmediatePropagation();
      const sel = cssPathFor(btn);
      const key = 'btn:' + sel;
      const label = String(btn.getAttribute('aria-label') || btn.getAttribute('title') || btn.textContent || 'Кнопка').trim().replace(/\s+/g, ' ').slice(0, 64) || 'Кнопка';
      const rawKeys = settingsRef.current.keys || {};
      const curSpec = rawKeys[key] || '';
      const items: CtxItem[] = [
        { label: label || 'Кнопка' },
        { label: curSpec ? `Изменить горячую клавишу (${formatSpec(curSpec)})…` : 'Назначить горячую клавишу…', icon: 'key', action: () => setHotkeyEdit({ key, label, current: curSpec }) }
      ];
      if (curSpec) {
        items.push({ label: 'Сбросить горячую клавишу', icon: 'refresh', action: () => { void saveButtonHotkey(key, label, ''); } });
      }
      setCtx({ x: e.clientX, y: e.clientY, items });
    };
    window.addEventListener('contextmenu', onCtx, true);
    return () => window.removeEventListener('contextmenu', onCtx, true);
  }, []);

  /* Горячие клавиши, назначенные кнопкам через контекстное меню */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (window as any).__keyCapture) return;
      const keys = settingsRef.current.keys || {};
      const custom = Object.keys(keys).filter((k) => k.startsWith('btn:'));
      if (!custom.length) return;
      const target = e.target as HTMLElement | null;
      const typing = !!(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable));
      for (const k of custom) {
        const spec = keys[k];
        if (!spec || !matchSpec(e, spec)) continue;
        const hasMod = /Ctrl|Alt|Shift|Cmd/i.test(spec) || /^F\d{1,2}$/i.test(spec.trim());
        if (typing && !hasMod) continue;
        let el: HTMLElement | null = null;
        try { el = document.querySelector(k.slice(4)) as HTMLElement | null; } catch (_) { el = null; }
        if (!el || (el as HTMLButtonElement).disabled) continue;
        if (dialogRef.current && !el.closest('.modal')) continue;
        if (overlayRef.current && !el.closest('.modal, .editor-overlay, .viewer-overlay')) continue;
        e.preventDefault();
        e.stopPropagation();
        if (typeof (e as any).stopImmediatePropagation === 'function') (e as any).stopImmediatePropagation();
        el.click();
        return;
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const closeTab = (paneId: 'left' | 'right', tabId: string) => {
    setPanes((prev) => {
      if (!prev) return prev;
      const pane = prev[paneId];
      if (pane.tabs.length === 1) return { ...prev, [paneId]: { ...pane, tabs: [], activeId: '' } };
      const idx = pane.tabs.findIndex((t) => t.id === tabId);
      const tabs = pane.tabs.filter((t) => t.id !== tabId);
      const active = pane.activeId === tabId ? tabs[Math.max(0, idx - 1)].id : pane.activeId;
      return { ...prev, [paneId]: { ...pane, tabs, activeId: active } };
    });
  };

  const ensureTerminalShown = () => {
    if (resolveViewMode(settingsRef.current) === 'files') patchSettings({ ui: { viewMode: 'both' } });
  };
  const cycleViewMode = () => {
    const modes = allowedViewModes(settingsRef.current);
    const cur = resolveViewMode(settingsRef.current);
    const idx = modes.indexOf(cur);
    const next = modes[(idx + 1) % modes.length];
    patchSettings({ ui: { viewMode: next } });
    if (next !== 'files') {
      const t = terminalsRef.current.find((x) => x.alive);
      if (t && !activeTermRef.current) setActiveTerm(t.id);
    }
    // В «Только терминал» фокус уходит в терминал, в «Только файлы» — в файловый менеджер.
    setTimeout(() => {
      if (next === 'terminal') {
        const pane = document.querySelector('.dock-term-pane.active') || document.querySelector('.dock');
        const ta = pane ? (pane.querySelector('.xterm-helper-textarea') as HTMLElement | null) : null;
        if (ta) ta.focus();
        else {
          const dock = document.querySelector('.dock') as HTMLElement | null;
          if (dock) { dock.setAttribute('tabindex', '-1'); dock.focus(); }
        }
      } else if (next === 'files') {
        const body = document.querySelector('.pane .list-body') as HTMLElement | null;
        body?.focus();
      }
    }, 90);
  };
  const toggleTerminal = () => cycleViewMode();

  const swapPanes = () => {
    setPanes((prev) => (prev ? { left: { ...prev.right, id: 'left' }, right: { ...prev.left, id: 'right' } } : prev));
  };

  /* ---------------------------------- keyboard ---------------------------------- */
  const dialogRef = useRef<DialogState>(null);
  const fileClipboardRef = useRef<{ uris: string[] } | null>(null);
  dialogRef.current = dialog;
  const overlayRef = useRef<any>(null);
  overlayRef.current = editor || viewer;
  const keysRef = useRef<Record<string, string>>(currentKeys(settings.keys));
  keysRef.current = currentKeys(settings.keys);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (dialogRef.current || overlayRef.current) return;
      const el = target as HTMLElement | null;
      const inTerminal = !!(el && typeof el.closest === 'function' && el.closest('.dock, .xterm'));
      // в терминале не считаем сортировку/фильтр панели на каждое нажатие — это главный тормоз ввода
      if (inTerminal) {
        if (e.key === 'Tab' && !e.shiftKey) return; // обычный Tab — дополнение пути
        // Ctrl+O (режим вида) должен работать и когда фокус в терминале
        if (matchSpec(e, keysRef.current.terminal)) { e.preventDefault(); toggleTerminal(); }
        return;
      }
      if (typing) return;
      if (!panesRef.current) return;
      const paneId = activePaneRef.current;
      const tab = tabOf(paneId);
      if (!tab) return;
      const view = viewOf(paneId);
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyC' || (e.key || '').toLowerCase() === 'c')) {
        const items = selectionOf(paneId);
        if (items.length) {
          e.preventDefault();
          const label = tab.kind === 'sftp' ? `${tab.connName || 'sftp'}:${parseUri(tab.uri).path}` : tab.uri;
          void copyFilesToClipboard(items, label);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyV' || (e.key || '').toLowerCase() === 'v')) {
        e.preventDefault();
        const label = tab.kind === 'sftp' ? `${tab.connName || 'sftp'}:${parseUri(tab.uri).path}` : tab.uri;
        void askPasteSelection(tab.uri, label);
        return;
      }
      const action = resolveAction(e, keysRef.current);
      if (e.key === 'Tab') {
        e.preventDefault();
        setActivePane(paneId === 'left' ? 'right' : 'left');
        return;
      }

      if (e.key === 'Backspace' && tab.filter) { e.preventDefault(); updateTab(paneId, tab.id, { filter: tab.filter.slice(0, -1) }); return; }
      if (e.key === 'Delete' && !e.shiftKey) {
        e.preventDefault();
        if (tab.selected.length || (view[tab.cursor] && !view[tab.cursor].synthetic)) askDelete(selectionOf(paneId));
        return;
      }

      if (action) {
        e.preventDefault();
        const cur = view[tab.cursor];
        switch (action) {
          case 'open': if (cur) openEntry(paneId, cur); break;
          case 'parent': navigate(paneId, '..'); break;
          case 'refresh': refreshTab(paneId); break;
          case 'selectAll': selectAll(); break;
          case 'toggleHidden': patchSettings({ ui: { showHidden: !settingsRef.current.ui.showHidden } }); break;
          case 'swapPanes': swapPanes(); break;
          case 'toggleLayout': patchSettings({ ui: { layout: settingsRef.current.ui.layout === 'single' ? 'dual' : 'single' } }); break;
          case 'newTab': navigate(paneId, tab.uri, { newTab: true }); break;
          case 'closeTab': closeTab(paneId, tab.id); break;
          case 'view': if (cur && !cur.isDir && !cur.synthetic) openViewer(cur); break;
          case 'edit':
            if (e.shiftKey) setDialog({ type: 'newfile' });
            else if (cur && !cur.isDir && !cur.synthetic) openEditor(cur);
            break;
          case 'newFile': setDialog({ type: 'newfile' }); break;
          case 'copy': openTransferDialog('copy'); break;
          case 'move': openTransferDialog('move'); break;
          case 'mkdir': setDialog({ type: 'mkdir' }); break;
          case 'rename': if (cur && !cur.synthetic) setDialog({ type: 'rename', item: cur }); break;
          case 'delete': if (tab.selected.length || (cur && !cur.synthetic)) askDelete(selectionOf(paneId)); break;
          case 'archive': setDialog({ type: 'archive', items: selectionOf(paneId) }); break;
          case 'extract': openExtractDialog(); break;
          case 'bookmark': setDialog({ type: 'bookmark' }); break;
          case 'search': setDialog({ type: 'search' }); break;
          case 'terminal': toggleTerminal(); break;
          case 'settings': setDialog({ type: 'settings' }); break;
          case 'help': setDialog({ type: 'help' }); break;
        }
        return;
      }

      if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(1, e.shiftKey); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(-1, e.shiftKey); return; }
      if (e.key === 'PageDown') { e.preventDefault(); moveCursor(18, e.shiftKey); return; }
      if (e.key === 'PageUp') { e.preventDefault(); moveCursor(-18, e.shiftKey); return; }
      if (e.key === 'Home') { e.preventDefault(); setCursor(paneId, 0, { shift: e.shiftKey, keepSelection: !e.shiftKey }); return; }
      if (e.key === 'End') { e.preventDefault(); setCursor(paneId, view.length - 1, { shift: e.shiftKey, keepSelection: !e.shiftKey }); return; }
      if (e.key === 'Insert' || e.key === ' ') { e.preventDefault(); shiftSelRef.current = null; toggleSelect(paneId); return; }
      if (e.key === 'Escape') {
        shiftSelRef.current = null;
        if (tab.filter) { updateTab(paneId, tab.id, { filter: '' }); return; }
        if (tab.selected.length) { updateTab(paneId, tab.id, { selected: [], anchor: tab.cursor }); return; }
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goHistory(paneId, -1); return; }
      if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); goHistory(paneId, 1); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        updateTab(paneId, tab.id, { filter: tab.filter + e.key });
        e.preventDefault();
      }
    };
    // Shift+Tab toggles focus: file manager <-> terminal (Tab itself is untouched)
    const tabCapture = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !e.shiftKey) return;
      if (dialogRef.current || overlayRef.current) return;
      const t = e.target as HTMLElement | null;
      const inTerminal = !!(t && typeof t.closest === 'function' && t.closest('.dock, .xterm'));
      if (!inTerminal && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      const flash = (text: string) => {
        setFocusFlash(text);
        if (focusFlashTimer.current) clearTimeout(focusFlashTimer.current);
        focusFlashTimer.current = setTimeout(() => setFocusFlash(''), 650);
      };
      if (inTerminal) { focusFileManager(); flash('Файловый менеджер'); } else { focusTerminal(); flash('Терминал'); }
    };
    // Ctrl+1..9 — switch tabs: pane tabs in the file manager, sessions inside the terminal
    const digitCapture = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const m = /^Digit([1-9])$/.exec(e.code || '');
      if (!m) return;
      if (dialogRef.current || overlayRef.current) return;
      const t = e.target as HTMLElement | null;
      const inTerminal = !!(t && typeof t.closest === 'function' && t.closest('.dock, .xterm'));
      const idx = Number(m[1]) - 1;

      if (inTerminal) {
        const target = terminalsRef.current[idx];
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        ensureTerminalShown();
        activateTerm(target.id);
        setTimeout(() => { (document.querySelector('.dock-term-pane.active .xterm-helper-textarea') as HTMLElement | null)?.focus(); }, 80);
        return;
      }

      const paneId = activePaneRef.current;
      const pane = panesRef.current && panesRef.current[paneId];
      if (!pane) return;
      const tab = pane.tabs[idx];
      if (!tab) return;
      e.preventDefault();
      e.stopPropagation();
      setPanes((prev) => (prev ? { ...prev, [paneId]: { ...prev[paneId], activeId: tab.id } } : prev));
      setTimeout(() => {
        const panes = document.querySelectorAll('.pane');
        const el = (paneId === 'left' ? panes[0] : panes[1])?.querySelector('.list-body') as HTMLElement | null;
        el?.focus();
      }, 50);
    };
    // Ctrl+O в терминале перехватываем до xterm, чтобы он не отправлял ^O в оболочку
    const viewCapture = (e: KeyboardEvent) => {
      if (e.repeat || dialogRef.current || overlayRef.current) return;
      const t = e.target as HTMLElement | null;
      const inTerminal = !!(t && typeof t.closest === 'function' && t.closest('.dock, .xterm'));
      if (!inTerminal) return;
      if (!matchSpec(e, keysRef.current.terminal)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      toggleTerminal();
    };
    // Ctrl+C anywhere with a text selection copies it (native copy stays for inputs/CodeMirror)
    const copyCapture = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (!(e.code === 'KeyC' || (e.key || '').toLowerCase() === 'c')) return;
      const t = e.target as HTMLElement | null;
      // терминал сам управляет выделением xterm: Ctrl+C с выделением копирует и сбрасывает его,
      // без выделения — отправляет ^C в оболочку.
      if (t && typeof t.closest === 'function' && t.closest('.dock, .xterm, .term-wrap')) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const sel = window.getSelection()?.toString() || '';
      if (!sel.trim()) return;
      e.preventDefault();
      e.stopPropagation();
      navigator.clipboard.writeText(sel).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = sel; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (_) {}
        ta.remove();
      });
    };
    window.addEventListener('keydown', viewCapture, true);
    window.addEventListener('keydown', copyCapture, true);
    window.addEventListener('keydown', digitCapture, true);
    window.addEventListener('keydown', tabCapture, true);

    window.addEventListener('keydown', handler);
    return () => { window.removeEventListener('keydown', handler); window.removeEventListener('keydown', tabCapture, true); window.removeEventListener('keydown', digitCapture, true); window.removeEventListener('keydown', copyCapture, true); window.removeEventListener('keydown', viewCapture, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl+V с файлами из буфера в терминале: открываем модальное подтверждение вставки в cwd терминала
  useEffect(() => {
    const onPasteFiles = async (ev: any) => {
      const d = ev && ev.detail;
      if (!d || !Array.isArray(d.files) || !d.files.length) return;
      if (d.kind === 'ssh' && d.connection) {
        try {
          const sid = await ensureSession(d.connection.id);
          const savedSftp = sessionsRef.current.find((x: any) => x.id === sid);
          const termSess = terminalsRef.current.find((t) => t.id === d.sessionId);
          const home = savedSftp?.home || termSess?.homePath || d.homePath || '/';
          let cwd = String(d.cwd || '');
          if (!cwd || cwd === '~') cwd = home;
          else if (cwd.startsWith('~/')) cwd = home.replace(/\/$/, '') + cwd.slice(1);
          if (!cwd.startsWith('/')) cwd = '/' + cwd;
          setDialog({ type: 'pasteFiles', files: d.files, destUri: `sftp://${sid}${cwd}`, destLabel: `${d.connection.user || ''}@${d.connection.host}:${cwd}` });
        } catch (e) {
          toast('error', errText(e), 'SFTP для вставки');
        }
        return;
      }
      let cwd = String(d.cwd || d.label || '');
      if (!cwd) { try { const inf = await api.app.info(); cwd = inf.special.home; } catch (_) {} }
      if (cwd) setDialog({ type: 'pasteFiles', files: d.files, destUri: cwd, destLabel: cwd });
    };
    window.addEventListener('rp-paste-files', onPasteFiles as any);
    return () => window.removeEventListener('rp-paste-files', onPasteFiles as any);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Возврат фокуса после Alt+Tab / переключения окна: WebView2 может оставить activeElement = body
  useEffect(() => {
    let last: HTMLElement | null = null;
    const remember = () => {
      const a = document.activeElement as HTMLElement | null;
      if (a && a !== document.body && a !== document.documentElement) last = a;
    };
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t !== document.body) last = t;
    };
    const onWinFocus = () => {
      setTimeout(() => {
        const a = document.activeElement as HTMLElement | null;
        if (a && a !== document.body && a !== document.documentElement && document.contains(a)) return;
        const target = (last && document.contains(last))
          ? last
          : (document.querySelector('.dock-term-pane.active .xterm-helper-textarea, .pane .list-body') as HTMLElement | null);
        if (target && typeof target.focus === 'function') {
          try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
        }
      }, 30);
    };
    window.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('blur', remember, true);
    window.addEventListener('focus', onWinFocus);
    const onVis = () => { if (!document.hidden) onWinFocus(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('blur', remember, true);
      window.removeEventListener('focus', onWinFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  /* ---------------------------------- layout ---------------------------------- */
  const splitRatio = settings.ui.splitRatio || 0.5;
  const [ratio, setRatio] = useState(splitRatio);
  useEffect(() => { setRatio(splitRatio); }, [splitRatio]);

  const startSplitDrag = (e: React.PointerEvent) => {
    const container = (e.currentTarget as HTMLElement).parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const move = (ev: PointerEvent) => setRatio(Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / rect.width)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setRatio((r) => { api.settings.patch({ ui: { splitRatio: r } }).then(setSettings).catch(() => {}); return r; });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------------------------------- render ---------------------------------- */
  if (!panes || !info) {
    return (
      <div className="app">
        <TitleBar theme={theme} onToggleTheme={() => {}} onToggleSidebar={() => {}} onSettings={() => {}} onNetwork={() => {}} onSearch={() => {}} onMinimize={() => api.app.minimize()} onMaximize={() => api.app.maximize()} onCloseClosed={() => api.app.close()} maximized={false} />
        <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <div className="flex" style={{ flexDirection: 'column', gap: 14, color: 'var(--muted)' }}>
            <div className="spinner" style={{ width: 26, height: 26 }} />
            <div>Загрузка RootPane…</div>
          </div>
        </div>
      </div>
    );
  }

  const activeTab = tabOf(activePane);
  const single = settings.ui.layout === 'single';
  const viewModes = allowedViewModes(settings);
  const viewMode = resolveViewMode(settings);
  const filesHidden = viewMode === 'terminal';
  const termOpen = viewMode !== 'files';
  const viewModeMeta: Record<ViewMode, { icon: string; title: string }> = {
    both: { icon: 'layout-both', title: 'Файлы + терминал' },
    terminal: { icon: 'terminal', title: 'Только терминал' },
    files: { icon: 'layout-dual', title: 'Только файлы' }
  };
  const places = [
    { name: 'Домашняя папка', uri: info.special.home, icon: 'home' },
    { name: 'Рабочий стол', uri: info.special.desktop, icon: 'drive' },
    { name: 'Документы', uri: info.special.documents, icon: 'file' },
    { name: 'Загрузки', uri: info.special.downloads, icon: 'download' }
  ];
  const sidebarSettings = { ...settings, __places: places } as any;
  const selCount = activeTab?.selected.length || 0;

  const duplicateTab = (paneId: 'left' | 'right', tabId: string) => {
    setPanes((prev) => {
      if (!prev) return prev;
      const pane = prev[paneId];
      const idx = pane.tabs.findIndex((t) => t.id === tabId);
      if (idx < 0) return prev;
      const src = pane.tabs[idx];
      const copyTab: TabState = {
        ...src,
        id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        entries: [...src.entries],
        selected: [...src.selected],
        history: [...src.history]
      };
      const tabs = [...pane.tabs];
      tabs.splice(idx + 1, 0, copyTab);
      return { ...prev, [paneId]: { ...pane, tabs, activeId: copyTab.id } };
    });
  };

  const closeOtherTabs = (paneId: 'left' | 'right', tabId: string) => {
    setPanes((prev) => {
      if (!prev) return prev;
      const pane = prev[paneId];
      const keep = pane.tabs.find((t) => t.id === tabId);
      if (!keep) return prev;
      return { ...prev, [paneId]: { ...pane, tabs: [keep], activeId: keep.id } };
    });
  };

  const moveTabToPane = (from: 'left' | 'right', tabId: string, to: 'left' | 'right') => {
    if (from === to) return;
    setPanes((prev) => {
      if (!prev) return prev;
      const srcPane = prev[from];
      const idx = srcPane.tabs.findIndex((t) => t.id === tabId);
      if (idx < 0) return prev;
      const moved = srcPane.tabs[idx];
      let srcTabs = srcPane.tabs.filter((t) => t.id !== tabId);
      // панель не должна остаться без вкладок: оставляем копию текущего каталога
      if (!srcTabs.length) {
        srcTabs = [{ ...moved, id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), selected: [], filter: '', cursor: 0, history: [moved.uri], hIdx: 0 }];
      }
      const srcActive = srcPane.activeId === tabId ? (srcTabs[Math.min(idx, srcTabs.length - 1)]?.id || srcTabs[0].id) : srcPane.activeId;
      const dstPane = prev[to];
      const dstTabs = [...dstPane.tabs, moved];
      return {
        ...prev,
        [from]: { ...srcPane, tabs: srcTabs, activeId: srcActive },
        [to]: { ...dstPane, tabs: dstTabs, activeId: moved.id }
      };
    });
    setActivePane(to);
  };

  const moveTabToOther = (paneId: 'left' | 'right', tabId: string) => moveTabToPane(paneId, tabId, paneId === 'left' ? 'right' : 'left');

  const openTerminalInFiles = async (sess: TerminalSession) => {
    if (resolveViewMode(settingsRef.current) === 'terminal') patchSettings({ ui: { viewMode: 'both' } });
    const focusPaneSoon = () => setTimeout(() => {
      const body = document.querySelector('.pane .list-body') as HTMLElement | null;
      body?.focus();
    }, 180);
    if (sess.kind === 'local') {
      const p = sess.cwd || info?.special?.home;
      if (p) { navigate(activePaneRef.current, p, { newTab: true }); focusPaneSoon(); }
      return;
    }
    const conn = settingsRef.current.connections.find((c) => c.id === sess.connId);
    if (!conn) { toast('error', 'Профиль подключения не найден'); return; }
    try {
      const id = await ensureSession(conn.id);
      const saved = sessionsRef.current.find((x) => x.id === id);
      const cwd = sess.cwd && sess.cwd.startsWith('/') ? sess.cwd : (saved?.home || conn.defaultPath || '/');
      navigate(activePaneRef.current, `sftp://${id}${cwd}`, { newTab: true });
      focusPaneSoon();
    } catch (e) {
      toast('error', errText(e), 'SFTP: ошибка подключения');
    }
  };

  const toggleSidebarSection = (id: string) => {
    const cur = new Set<string>(collapsedSectionsRef.current || []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    const next = [...cur];
    collapsedSectionsRef.current = next;
    patchSettings({ ui: { collapsedSections: next } });
  };

  const paneProps = (id: 'left' | 'right') => ({
    pane: panes[id],
    active: activePane === id,
    settings,
    onActivate: () => setActivePane(id),
    onSelectTab: (tid: string) => setPanes((p) => (p ? { ...p, [id]: { ...p[id], activeId: tid } } : p)),
    onCloseTab: (tid: string) => closeTab(id, tid),
    onNewTab: () => openChooserTab(id),
    onChooserPick: (pick: any) => {
      const t = tabOf(id);
      if (t) closeTab(id, t.id);
      if (pick.connection) openSftp(pick.connection, id);
      else if (pick.bookmark) openBookmark(pick.bookmark);
    },
    onNavigate: (u: string) => navigate(id, u),
    onRefresh: () => refreshTab(id),
    onCursor: (i: number, mods?: { shift: boolean; ctrl: boolean }) => setCursor(id, i, mods),
    onSelect: (i: number) => toggleSelect(id, i),
    onSelectAll: selectAll,
    onOpenEntry: (e: Entry) => openEntry(id, e),
    onContext: (ev: React.MouseEvent, e: Entry | null) => showContext(ev, e),
    onSort: (k: any) => { const t = tabOf(id)!; updateTab(id, t.id, { sortBy: k, sortDir: t.sortBy === k && t.sortDir === 'asc' ? 'desc' : 'asc' }); },
    onFilter: (v: string) => { const t = tabOf(id)!; updateTab(id, t.id, { filter: v }); },
    onBookmark: () => setDialog({ type: 'bookmark' }),
    onCommand: () => {},
    onEditEntry: (e: Entry) => openEditor(e),
    onViewEntry: (e: Entry) => openViewer(e),
    onTerminal: () => {},
    onTransfer: (m: 'upload' | 'download') => (m === 'upload' ? uploadToPane() : downloadFromPane()),
    onExtract: () => openExtractDialog(),
    onToggleSudo: (t: TabState) => toggleSudo(t),
    paneId: id,
    onDuplicateTab: (tid: string) => duplicateTab(id, tid),
    onCloseOtherTabs: (tid: string) => closeOtherTabs(id, tid),
    onMoveTabToOther: (tid: string) => moveTabToOther(id, tid),
    onDropTab: (from: 'left' | 'right', tid: string) => moveTabToPane(from, tid, id),
    onCloseAllTabs: () => setPanes((prev) => (prev ? { ...prev, [id]: { ...prev[id], tabs: [], activeId: '' } } : prev)),
    onReconnectTab: async (t: TabState) => { const c = settings.connections.find((x) => x.id === t.connId); if (!c) return; const path = parseUri(t.uri).path; const sid = await ensureSession(c.id); navigate(activePaneRef.current, `sftp://${sid}${path}`, { newTab: true }); }
  });

  return (
    <div className="app">
      <TitleBar
        theme={theme}
        onToggleTheme={() => patchSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
        onToggleSidebar={() => patchSettings({ ui: { showSidebar: !settings.ui.showSidebar } })}
        onSettings={() => setDialog({ type: 'settings' })}
        onNetwork={() => setDialog({ type: 'network' })}
        onSearch={() => setDialog({ type: 'search' })}
        connLabel={activeTab?.kind === 'sftp' ? `${activeTab.connName || 'sftp'}: ${parseUri(activeTab.uri).path}` : undefined}
        onMinimize={() => api.app.minimize()}
        onMaximize={() => api.app.maximize()}
        onCloseClosed={() => api.app.close()}
        maximized={maximized}
      />

      <div className="workspace">
        {settings.ui.showSidebar && (
          <Sidebar
            settings={sidebarSettings}
            drives={drives}
            allowNetDrive={!!info?.supports?.netDrive}
            sessions={sessions.map((s) => ({ id: s.id, label: s.label, host: s.host }))}
            activeUri={activeTab?.uri || ''}
            syncthing={syncthing}
            onOpenUri={(u) => openUri(u)}
            onOpenBookmark={openBookmark}
            onEditBookmark={(b) => setDialog({ type: 'bookmark', initial: b })}
            onRemoveBookmark={async (id) => { if (!window.confirm('Удалить закладку из избранного?')) return; await api.bookmark.remove(id); setSettings(await api.settings.get()); }}
            onAddBookmark={() => setDialog({ type: 'bookmark' })}
            onOpenConnection={(c) => openSftp(c)}
            onOpenTerminal={(c) => openTerminal(c)}
            onOpenFavoriteFiles={(c, f) => { void openSftp(c, undefined, f.path); }}
            onOpenFavoriteTerminal={(c, f) => { void openTerminal(c, f.path); }}
            onAddFavorite={openAddFavorite}
            onRemoveFavorite={(c, f) => { void removeConnectionFavorite(c, f); }}
            onEditConnection={(c) => setDialog({ type: 'conn', initial: c })}
            onNewConnection={() => setDialog({ type: 'conn' })}
            onCloseSession={closeSession}
            onReconnectDrive={(d) => setDialog({ type: 'netauth', drive: d })}
            onUnmap={async (l) => { await api.net.unmap(l); refreshDrives(); }}
            onMapDialog={() => setDialog({ type: 'network' })}
            onRefreshDrives={refreshDrives}
            onOpenConfig={() => api.app.openLogs()}
            onReorderBookmarks={reorderBookmarks}
            onToggleGroup={toggleGroup}
            onToggleSessions={() => patchSettings({ ui: { sessionsCollapsed: !settings.ui.sessionsCollapsed } })}
            onDeleteGroup={deleteGroup}
            onEditGroup={(g, scope) => setDialog({ type: 'group', initial: g, scope })}
            onReorderConnections={reorderConnections}
            collapsedSections={settings.ui.collapsedSections || []}
            onToggleSection={toggleSidebarSection}
            onReorderGroups={reorderGroups}
            onCreateGroup={(scope) => setDialog({ type: 'group', scope })}
            onCreateSubgroup={(parentId, scope) => setDialog({ type: 'group', scope, parentId })}
            onMoveBookmarkToGroup={moveBookmarkToGroup}
            width={settings.ui.sidebarWidth || 236}
            onResize={(w) => patchSettings({ ui: { sidebarWidth: w } })}
          />
        )}

        <div className={'main-col' + (filesHidden ? ' files-hidden' : '')}>
          <div className="toolbar">
            <button data-hotkey="toolbar.view" className="fkey" onClick={() => { const it = selectionOf(activePane)[0]; if (it && !it.isDir) openViewer(it); }} title="Просмотр"><kbd>F3</kbd>Просмотр</button>
            <button data-hotkey="toolbar.edit" className="fkey" onClick={() => { const it = selectionOf(activePane)[0]; if (it) openEditor(it); }} title="Редактор"><kbd>F4</kbd>Правка</button>
            <button data-hotkey="toolbar.copy" className="fkey" onClick={() => openTransferDialog('copy')} title="Копировать в другую панель"><kbd>F5</kbd>Копировать</button>
            <button data-hotkey="toolbar.move" className="fkey" onClick={() => openTransferDialog('move')} title="Переместить"><kbd>F6</kbd>Переместить</button>
            <button data-hotkey="toolbar.mkdir" className="fkey" onClick={() => setDialog({ type: 'mkdir' })} title="Новая папка"><kbd>F7</kbd>Папка</button>
            <button data-hotkey="toolbar.delete" className="fkey" onClick={() => askDelete(selectionOf(activePane))} title="Удалить"><kbd>F8</kbd>Удалить</button>
            <span className="sep" />
            <button data-hotkey="toolbar.extract" className="fkey" onClick={() => openExtractDialog()} title="Распаковать"><Icon name="archive" size={14} />Архив</button>
            <button data-hotkey="toolbar.ssh" className="fkey" onClick={sshToolbarClick} data-tip-name="SSH" data-tip-desc="Дублировать текущее подключение и каталог или выбрать новое подключение" title="SSH-терминал">
              <Icon name="terminal" size={14} />SSH
            </button>
            <button data-hotkey="toolbar.localterm" className="fkey" onClick={() => openLocalTerminal()} title={'Локальный терминал: ' + (info?.supports?.shellName || 'системный')}>
              <Icon name="terminal" size={14} />{info?.supports?.shellName || 'Терминал'}
            </button>
            <span className="grow" />
            {selCount > 0 && <span className="badge accent">{selCount} выбрано</span>}
            <button
              data-hotkey="view.mode"
              className={'icon-btn view-mode-btn' + (viewMode !== 'both' ? ' active' : '')}
              title={`Вид: ${viewModeMeta[viewMode].title}. Следующий режим — Ctrl+O`}
              aria-label={`Режим вида: ${viewModeMeta[viewMode].title}`}
              onClick={cycleViewMode}
            >
              <Icon name={viewModeMeta[viewMode].icon} size={15} />
              <span className="vm-dots">{[...ALL_VIEW_MODES].map((m) => <i key={m} className={viewModes.includes(m) ? (m === viewMode ? 'on' : '') : 'off'} />)}</span>
            </button>
            <button data-hotkey="pane.single" className={'icon-btn' + (single ? ' active' : '')} title={single ? 'Показать вторую панель (Ctrl+Shift+L)' : 'Одна панель на всю ширину (Ctrl+Shift+L)'} onClick={() => patchSettings({ ui: { layout: single ? 'dual' : 'single' } })}>
              <Icon name={single ? 'layout-dual' : 'layout-single'} size={15} />
            </button>
            <button data-hotkey="pane.swap" className="icon-btn" title="Обмен панелями (Ctrl+U)" onClick={swapPanes}><Icon name="swap-horizontal" size={15} /></button>
            <button data-hotkey="files.hidden" className={'icon-btn' + (settings.ui.showHidden ? ' active' : '')} title="Скрытые файлы (Ctrl+H)" onClick={() => patchSettings({ ui: { showHidden: !settings.ui.showHidden } })}><Icon name="eye" size={15} /></button>
            <button data-hotkey="files.refresh" className="icon-btn" title="Обновить (Ctrl+R)" onClick={() => refreshBoth()}><Icon name="refresh" size={15} /></button>
            <button data-hotkey="files.search" className="icon-btn" title="Поиск (Alt+F7)" onClick={() => setDialog({ type: 'search' })}><Icon name="search" size={15} /></button>
            <button className="icon-btn" title="Горячие клавиши (F1)" onClick={() => setDialog({ type: 'help' })}><Icon name="book" size={15} /></button>
          </div>

          <div className="panes" style={{ position: 'relative' }}>
            {(!single || activePane === 'left') && (
              <div style={{ flex: single ? '1 1 0' : `${ratio} 1 0`, minWidth: 260, display: 'flex' }} className={activePane === 'left' ? 'pane-active' : ''}>
                {panes.left.tabs.length ? <Pane {...(paneProps('left') as any)} /> : (
                  <div className="empty-pane">
                    <div className="section-title">Выберите, что открыть</div>
                    <div className="empty-pane-cols">
                      <div>
                        <div className="field-hint">Диски</div>
                        {drives.filter((d) => !d.unc).map((d) => <button className="btn sm" key={d.path} onClick={() => navigate('left', d.path, { newTab: true })}><Icon name="drive" size={12} />{d.label || d.path}</button>)}
                      </div>
                      <div>
                        <div className="field-hint">Подключения</div>
                        {settings.connections.map((c) => <button className="btn sm" key={c.id} onClick={() => openSftp(c, 'left')}><Icon name="server" size={12} />{c.name || c.host}</button>)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {!single && <div className="splitter" onPointerDown={startSplitDrag} title="Потяните для изменения размера" />}
            {(!single || activePane === 'right') && (
              <div style={{ flex: single ? '1 1 0' : `${1 - ratio} 1 0`, minWidth: 260, display: 'flex' }} className={activePane === 'right' ? 'pane-active' : ''}>
                {panes.right.tabs.length ? <Pane {...(paneProps('right') as any)} /> : (
                  <div className="empty-pane">
                    <div className="section-title">Выберите, что открыть</div>
                    <div className="empty-pane-cols">
                      <div>
                        <div className="field-hint">Диски</div>
                        {drives.filter((d) => !d.unc).map((d) => <button className="btn sm" key={d.path} onClick={() => navigate('right', d.path, { newTab: true })}><Icon name="drive" size={12} />{d.label || d.path}</button>)}
                      </div>
                      <div>
                        <div className="field-hint">Подключения</div>
                        {settings.connections.map((c) => <button className="btn sm" key={c.id} onClick={() => openSftp(c, 'right')}><Icon name="server" size={12} />{c.name || c.host}</button>)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {single && (
              <button className="single-exit" onClick={() => patchSettings({ ui: { layout: 'dual' } })} title="Вернуть две панели">
                <Icon name="layout-dual" size={14} />Две панели
              </button>
            )}
          </div>

          {(terminals.length > 0 || termOpen) && (
            <div style={{ display: termOpen ? 'flex' : 'none', flexDirection: 'column', minHeight: 0, flex: filesHidden ? '1 1 auto' : undefined }}>
            <TerminalDock
              sessions={terminals}
              activeId={activeTerm}
              onActivate={activateTerm}
              onClose={closeTerminal}
              onNew={(c) => openTerminal(c)}
              onNewLocal={openLocalTerminal}
              height={termHeight}
              onResize={(h) => { setTermHeight(h); api.settings.patch({ ui: { terminalHeight: h } }).catch(() => {}); }}
              settings={settings}
              theme={theme}
              templates={mergedTemplates}
              shellName={info?.supports?.shellName}
              globalTemplates={(settings.templates || []).map((t) => ({ ...t, scope: 'global' as const }))}
              localTemplates={localTemplates}
              onManageTemplates={(c) => setDialog({ type: 'templates', connection: c })}
              onManageLocalTemplates={() => setDialog({ type: 'settings', tab: 'templates' })}
              onOpenInFiles={(sess) => { void openTerminalInFiles(sess); }}
              quickWidth={(settings.ui as any).quickPanelWidth || 236}
              onQuickResize={(w) => patchSettings({ ui: { quickPanelWidth: w } })}
              groupColors={settings.templateGroupColors || {}}
              onEditTemplate={(t) => setDialog({ type: 'templateEdit', template: t })}
              onCwd={(id, p) => setTerminals((ts) => ts.map((t) => (t.id === id && t.cwd !== p ? { ...t, cwd: p } : t)))}
              quickOpen={!!(settings.ui as any).quickPanelOpen}
              onToggleQuick={() => patchSettings({ ui: { quickPanelOpen: !(settings.ui as any).quickPanelOpen } })}
              onCollapse={() => patchSettings({ ui: { viewMode: 'files' } })}
              onDuplicate={(sess) => { if (sess.kind === 'local') void openLocalTerminal(sess.cwd); else if (sess.connection) void openTerminal(sess.connection, sess.cwd); }}
              onReconnect={(sess) => { closeTerminal(sess.id); if (sess.kind === 'local') void openLocalTerminal(sess.cwd); else if (sess.connection) void openTerminal(sess.connection, sess.cwd); }}
            />
            </div>
          )}

          <div className="statusbar">
            <span className="sb-item"><Icon name="dot" size={10} style={{ color: 'var(--ok)' }} />{activeTab?.kind === 'sftp' ? 'SFTP ' + (activeTab.connName || '') : activeTab?.kind === 'arc' ? 'Архив (только чтение)' : 'Локальные файлы'}</span>
            <span className="sb-item">{activeTab ? `${computeView(activeTab, settings).length} объектов` : ''}</span>
            {selCount > 0 && <span className="sb-item">выбрано {selCount}</span>}
            <span className="grow" />
            {info && <span className="sb-item">RootPane {info.version}</span>}
            <span className="sb-item">Данные: {info?.dataDir?.split('\\').slice(-1)[0]}</span>
          </div>
        </div>
      </div>

      {/* ---------------- overlays ---------------- */}
      {editor && (
        <EditorOverlay
          uri={editor.uri}
          name={editor.name}
          settings={settings}
          theme={theme}
          onClose={() => setEditor(null)}
          onSaved={() => refreshTab(activePane)}
          onSave={(text, enc) => saveEditorFile(editor.uri, text, enc)}
        />
      )}
      {bigEditor && (
        <BigEditorOverlay
          uri={bigEditor.uri}
          name={bigEditor.name}
          size={bigEditor.size}
          startOffset={bigEditor.offset}
          settings={settings}
          theme={theme}
          onClose={() => setBigEditor(null)}
          onSaved={() => refreshTab(activePane)}
        />
      )}
      {viewer && (
        <ViewerOverlay
          uri={viewer.uri}
          name={viewer.name}
          size={viewer.size}
          mtime={viewer.mtime}
          settings={settings}
          theme={theme}
          onClose={() => setViewer(null)}
          onEditPage={(off) => { setBigEditor({ uri: viewer.uri, name: viewer.name, size: viewer.size, offset: off }); setViewer(null); }}
          onEdit={() => { setViewer(null); openEditor({ uri: viewer.uri, name: viewer.name, size: viewer.size }); }}
        />
      )}

      {/* ---------------- dialogs ---------------- */}
      {dialog?.type === 'transfer' && (
        <TransferDialog mode={dialog.mode} items={dialog.items} destUri={dialog.destUri} initialName={dialog.initialName} onClose={() => setDialog(null)} onConfirm={(dest, policy, name) => runTransfer(dialog.mode, dialog.items, dest, policy, name)} />
      )}
      {dialog?.type === 'conflicts' && (() => {
        const pending = dialog.pending;
        return (
          <ConflictDialog
            mode={pending.mode}
            onClose={() => setDialog(null)}
            onApply={(policy, remember) => {
              if (remember) sessionPolicyRef.current = policy;
              void runTransfer(pending.mode, pending.items, pending.destUri, policy, pending.newName);
            }}
          />
        );
      })()}
      {dialog?.type === 'mkdir' && <MkdirDialog onClose={() => setDialog(null)} onConfirm={mkdir} />}
      {dialog?.type === 'newfile' && <NewFileDialog onClose={() => setDialog(null)} onConfirm={newFile} />}
      {dialog?.type === 'rename' && <RenameDialog current={dialog.item.name} onClose={() => setDialog(null)} onConfirm={(n) => rename(dialog.item, n)} />}
      {dialog?.type === 'delete' && <DeleteDialog items={dialog.items} useTrash={settings.ui.useTrash} onClose={() => setDialog(null)} onConfirm={(trash, remember) => doDelete(dialog.items, trash, !!remember)} />}
      {dialog?.type === 'archive' && <ArchiveDialog items={dialog.items} targetDir={tabOf(activePane)?.uri || ''} onClose={() => setDialog(null)} onConfirm={(o) => doArchive(dialog.items, o.name, o.format, o.password, o.level)} />}
      {dialog?.type === 'extract' && (
        <ExtractDialog archiveUri={dialog.archiveUri} entries={dialog.entries} defaultDest={extractTarget()} onClose={() => setDialog(null)} onConfirm={(dest, pwd) => doExtract(dialog.archiveUri, dialog.entries, dest, pwd)} />
      )}
      {dialog?.type === 'arcpass' && (
        <ArchivePasswordDialog
          name={dialog.name}
          onClose={() => setDialog(null)}
          onSubmit={async (pwd) => {
            const err = await unlockArchive(dialog.archiveUri, pwd);
            if (err) return err;
            const paneId = dialog.paneId;
            const arUri = dialog.archiveUri;
            setDialog(null);
            navigate(paneId, arcRoot(arUri));
            return null;
          }}
        />
      )}
      {dialog?.type === 'group' && (
        <GroupDialog
          initial={dialog.initial}
          scope={dialog.scope || 'conn'}
          parentId={dialog.parentId}
          groups={dialog.scope === 'bm' ? (settings.bookmarkGroups || []) : []}
          onClose={() => setDialog(null)}
          onSave={async (name, color, parentId, emoji) => {
            const isBm = (dialog.scope || 'conn') === 'bm';
            const list: any[] = isBm ? (settings.bookmarkGroups || []) : (settings.connectionGroups || []);
            const item = { ...(dialog.initial || {}), name, color, emoji, parentId: isBm ? (parentId || '') : undefined };
            if (dialog.initial?.id) {
              const next = list.map((g) => (g.id === dialog.initial!.id ? { ...g, ...item } : g));
              await patchSettings(isBm ? { bookmarkGroups: next } : { connectionGroups: next });
              setDialog(null);
              toast('ok', name, 'Группа обновлена');
            } else {
              const created = { id: 'g' + Date.now().toString(36), ...item };
              await patchSettings(isBm ? { bookmarkGroups: [...list, created] } : { connectionGroups: [...list, created] });
              setDialog(null);
              toast('ok', name, 'Группа создана');
            }
          }}
        />
      )}
      {dialog?.type === 'templateEdit' && (
        <TemplateEditDialog
          template={dialog.template}
          groups={allTemplateGroups(settings, [dialog.template?.group || ''])}
          onClose={() => setDialog(null)}
          onSave={async (t: any) => {
            await api.template.save(t, t.scope === 'local' ? 'local' : (t.scope === 'profile' && t.connectionId ? { connectionId: t.connectionId } : null));
            setSettings(await api.settings.get());
            setDialog(null);
            toast('ok', 'Команда сохранена');
          }}
        />
      )}
      {dialog?.type === 'perm' && (
        <PermDialog kind={dialog.kind} items={dialog.items} onClose={() => setDialog(null)} onConfirm={(v, r) => doPerm(dialog.kind, dialog.items, v, r)} />
      )}
      {dialog?.type === 'pasteFiles' && (
        <PasteFilesDialog
          files={dialog.files}
          destLabel={dialog.destLabel}
          onClose={() => setDialog(null)}
          onConfirm={(policy) => doPasteFiles(dialog.files, dialog.destUri, dialog.destLabel, policy)}
        />
      )}
      {dialog?.type === 'network' && <NetworkDialog onClose={() => setDialog(null)} onChanged={refreshDrives} />}
      {dialog?.type === 'netauth' && (
        <NetAuthDialog drive={dialog.drive} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refreshDrives(); toast('ok', 'Сетевой диск переподключён'); }} />
      )}
      {dialog?.type === 'conn' && (
        <ConnectionDialog
          initial={dialog.initial}
          groups={settings.connectionGroups || []}
          templateGroups={allTemplateGroups(settings)}
          onSave={async (c) => { await saveConnection(c); }}
          onDelete={(id) => { api.conn.remove(id).then(async () => setSettings(await api.settings.get())); }}
          onOpenSftp={(c) => openSftp(c)}
          onOpenTerminal={(c) => openTerminal(c)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'sshconfig' && <SshConfigDialog onImport={importFromConfig} onClose={() => setDialog(null)} />}
      {dialog?.type === 'connections' && (
        <ConnectionListDialog settings={settings} onEdit={(c) => setDialog({ type: 'conn', initial: c })} onNew={() => setDialog({ type: 'conn' })} onImport={() => setDialog({ type: 'sshconfig' })} onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'settings' && (
        <SettingsDialog
          settings={settings}
          info={info}
          initialTab={dialog.tab}
          onPatch={patchSettings}
          onDataDir={async () => {
            const r = await api.settings.setDataDir();
            if (!r) return;
            const i = await api.app.info();
            setInfo(i);
            const st = await api.settings.get();
            setSettings(st);
            toast('ok', r.imported
              ? `Настройки импортированы из Syncthing (профилей: ${r.connections}). Локальная копия сохранена рядом.`
              : 'Папка данных изменена: настройки и ключи теперь синхронизируются.');
          }}
          onExport={async () => { const r = await api.settings.exportBundle(); if (r) toast('ok', 'Экспортировано: ' + r.path); }}
          onImport={async () => { const st = await api.settings.importBundle(); if (st) { setSettings(st); toast('ok', 'Настройки импортированы'); } }}
          onExportCommands={exportCommonCommands}
          onImportCommands={importCommonCommands}
          onManageConnections={() => setDialog({ type: 'connections' })}
          onShowHelp={() => setDialog({ type: 'help' })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'search' && (
        <SearchDialog root={activeTab?.uri || info.special.home} onClose={() => setDialog(null)}
          onOpen={(r: any) => { const parent = parentUri(r.uri || r.path); if (parent) navigate(activePane, parent); setDialog(null); }} />
      )}
      {dialog?.type === 'bookmark' && (
        <BookmarkDialog
          initial={dialog.initial}
          current={currentLoc(activePane)}
          other={currentLoc(activePane === 'left' ? 'right' : 'left')}
          groups={settings.bookmarkGroups || []}
          onSave={saveBookmark}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'help' && <HelpDialog settings={settings} onClose={() => setDialog(null)} />}
      {dialog?.type === 'sudo' && <SudoDialog host={dialog.tab.connName || 'сервер'} onSubmit={(pw) => enableSudo(dialog.tab, pw)} onClose={() => setDialog(null)} />}
      {dialog?.type === 'templates' && (
        <ProfileTemplatesDialog
          connection={dialog.connection}
          settings={settings}
          onClose={async () => {
            const st = await api.settings.get();
            setSettings(st);
            const fresh = st.connections.find((c) => c.id === dialog.connection.id);
            if (fresh) setTerminals((ts) => ts.map((t) => (t.connId === fresh.id ? { ...t, connection: fresh } : t)));
            setDialog(null);
          }}
        />
      )}

      {dialog?.type === 'favorite' && (() => {
        const conn = settings.connections.find((c) => c.id === dialog.connectionId);
        if (!conn) return null;
        return (
          <FavoritePathDialog
            connection={conn}
            initialPath={dialog.initialPath}
            initialName={dialog.initialName}
            onSave={(name, path) => void saveConnectionFavorite(name, path)}
            onClose={() => setDialog(null)}
          />
        );
      })()}
      {dialog?.type === 'sshChooser' && (
        <SshChooserDialog
          connections={settings.connections}
          shellName={info?.supports?.shellName || 'Терминал'}
          onPick={(c) => { setDialog(null); void openTerminal(c); }}
          onNewProfile={() => setDialog({ type: 'conn' })}
          onLocal={() => { setDialog(null); void openLocalTerminal(); }}
          onClose={() => setDialog(null)}
        />
      )}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} />}
      {hotkeyEdit && (
        <ButtonHotkeyDialog
          label={hotkeyEdit.label}
          current={hotkeyEdit.current}
          onClose={() => setHotkeyEdit(null)}
          onSave={(spec) => { void saveButtonHotkey(hotkeyEdit.key, hotkeyEdit.label, spec); }}
          onClear={() => { void saveButtonHotkey(hotkeyEdit.key, hotkeyEdit.label, ''); }}
        />
      )}
      {progress && (
        <ProgressOverlay title={progress.title} name={progress.name} bytes={progress.bytes} totalBytes={progress.totalBytes} files={progress.files} filesTotal={progress.filesTotal} onCancel={() => api.fs.cancel(progress.opId)} />
      )}
      {busy && (
        <div className="overlay-progress" style={{ width: 380 }}>
          <div className="row1">
            <div className="spinner" /><span className="nm">{busy}</span>
            {busyCancel && (
              <button className="btn sm" onClick={() => api.ssh.cancelConnect().catch(() => {})}>Отмена</button>
            )}
          </div>
        </div>
      )}
      {updateInfo && (
        <div className="update-toast">
          <div className="ut-head">
            <Icon name="download" size={16} />
            <b>Доступно обновление {updateInfo.version}</b>
            <button className="icon-btn sm" title="Скрыть" onClick={() => setUpdateInfo(null)}><Icon name="x" size={12} /></button>
          </div>
          <div className="ut-sub">Установлена {updateInfo.current}. Файл: {updateInfo.asset?.name}</div>
          {updateEvent?.status === 'downloading' && (
            <div className="ut-progress">
              <div className="ut-bar"><span style={{ width: Math.round(((updateEvent.loaded || 0) / Math.max(1, updateEvent.total || 1)) * 100) + '%' }} /></div>
              <span className="mono">{Math.round(((updateEvent.loaded || 0) / Math.max(1, updateEvent.total || 1)) * 100)}%</span>
            </div>
          )}
          {updateEvent?.status === 'error' && <div className="field-error">{updateEvent.error}</div>}
          <div className="ut-actions">
            <button
              className="btn sm primary"
              disabled={updateEvent?.status === 'downloading' || updateEvent?.status === 'installing'}
              onClick={() => { setUpdateEvent({ status: 'downloading', loaded: 0, total: updateInfo.asset?.size || 0 }); api.updater.install(updateInfo); }}
            >
              {updateEvent?.status === 'downloading' || updateEvent?.status === 'installing' ? <div className="spinner" /> : <Icon name="download" size={12} />}
              Установить
            </button>
            <button className="btn sm" onClick={() => { api.app.openExternal('https://github.com/CarrotM/RootPane/releases/tag/v' + String(updateInfo.version).replace(/^v/, '')); }}>Что изменилось?</button>
            <button className="btn sm" onClick={() => setUpdateInfo(null)}>Позже</button>
          </div>
        </div>
      )}
      {externalAsk && (
        <Modal title="Файл изменён во внешнем редакторе" icon="save" width={480} onClose={() => setExternalAsk(null)}
          footer={<>
            <button className="btn" onClick={() => setExternalAsk(null)}>Позже</button>
            <button className="btn primary" onClick={async () => {
              const ask = externalAsk;
              setExternalAsk(null);
              try {
                await api.fs.externalApply(ask.uri, ask.temp);
                toast('ok', 'Файл загружен: ' + ask.name, 'Внешний редактор');
                const tab = tabOf(activePaneRef.current);
                if (tab) fetchInto(activePaneRef.current, tab.id, tab.uri);
              } catch (e) { toast('error', errText(e), 'Внешний редактор'); }
            }}><Icon name="upload" size={13} />Загрузить на сервер</button>
          </>}>
          <div style={{ lineHeight: 1.55 }}>
            Файл <b>{externalAsk.name}</b> сохранён во внешнем редакторе.<br />
            Загрузить обновлённое содержимое обратно?
          </div>
        </Modal>
      )}
      {focusFlash && <div className="focus-flash">{focusFlash}</div>}
      <TooltipLayer settings={settings} />
      <Toasts toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}

function NetAuthDialog({ drive, onClose, onDone }: { drive: any; onClose: () => void; onDone: () => void }) {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={'Переподключить ' + (drive.letter ? drive.letter + ':' : drive.unc)}
      icon="network"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={busy} onClick={async () => {
            setBusy(true); setErr('');
            try {
              const r = await api.net.reconnect({ unc: drive.unc, letter: drive.letter, user, password: pass });
              if (!r.ok) setErr(r.error); else onDone();
            } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
          }}>{busy ? <div className="spinner" /> : <Icon name="sync" size={14} />}Подключить</button>
        </>
      }
    >
      <div className="field-hint" style={{ marginBottom: 10 }}>{drive.unc}</div>
      <div className="grid2">
        <Field label="Пользователь (DOMAIN\user)"><input className="input" value={user} onChange={(e) => setUser(e.target.value)} autoFocus placeholder="оставьте пустым для текущего" /></Field>
        <Field label="Пароль"><input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
      </div>
      {err && <div className="field-error" style={{ whiteSpace: 'pre-wrap' }}>{err}</div>}
    </Modal>
  );
}

function ConnectionListDialog({ settings, onEdit, onNew, onImport, onClose }: { settings: Settings; onEdit: (c: Connection) => void; onNew: () => void; onImport: () => void; onClose: () => void }) {
  return (
    <Modal title="Подключения" icon="server" width={640} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onImport}><Icon name="download" size={14} />Импорт из ~/.ssh/config</button>
        <button className="btn" onClick={onClose}>Закрыть</button>
        <button className="btn primary" onClick={onNew}><Icon name="plus" size={14} />Новый профиль</button>
      </>}>
      <div className="list-box" style={{ maxHeight: 380 }}>
        {settings.connections.length === 0 && <div className="lb-item"><span className="sub">Профилей пока нет</span></div>}
        {settings.connections.map((c) => (
          <div className="lb-item" key={c.id} style={{ cursor: 'pointer' }} onClick={() => onEdit(c)}>
            <span style={{ color: c.color || 'var(--accent)' }}><Icon name="server" size={14} /></span>
            <span className="grow">{c.name || c.host}</span>
            <span className="sub">{c.user}@{c.host}:{c.port}</span>
            <span className="badge">{c.auth === 'key' ? 'ключ' : c.auth === 'agent' ? 'агент' : 'пароль'}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function ButtonHotkeyDialog({ label, current, onSave, onClear, onClose }: {
  label: string;
  current: string;
  onSave: (spec: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [spec, setSpec] = useState(current || '');
  return (
    <Modal
      title="Горячая клавиша кнопки"
      icon="key"
      width={520}
      onClose={onClose}
      footer={<>
        {spec && <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={onClear}><Icon name="trash" size={13} />Сбросить</button>}
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" onClick={() => onSave(spec)} disabled={!spec}><Icon name="save" size={13} />Сохранить</button>
      </>}
    >
      <div className="field-hint" style={{ marginBottom: 10 }}>
        Нажмите нужное сочетание клавиш для кнопки <b>{label}</b>. Delete/Backspace — очистить, Esc — отменить захват.
      </div>
      <Field label="Сочетание клавиш">
        <HotkeyInput value={spec} onChange={setSpec} autoFocus />
      </Field>
      <div className="field-hint" style={{ marginTop: 8 }}>
        Кнопку можно активировать правым кликом в любой момент. Если сочетание уже занято обычной командой, сначала сработает привязка кнопки.
      </div>
    </Modal>
  );
}
