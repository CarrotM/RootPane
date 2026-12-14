import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { Pane } from './components/Pane';
import { EditorOverlay } from './components/Editor';
import { ViewerOverlay } from './components/Viewer';
import { TerminalDock, TerminalSession } from './components/TerminalDock';
import { ContextMenu, CtxItem, Modal, ProgressOverlay, Toast, Toasts, Field } from './components/ui';
import {
  ArchiveDialog, ConnectionDialog, DeleteDialog, ExtractDialog, MkdirDialog, NetworkDialog, PermDialog, RenameDialog,
  SearchDialog, SshConfigDialog, TransferDialog, NewFileDialog
} from './components/Dialogs';
import { SettingsDialog } from './components/SettingsDialog';
import { BigEditorOverlay } from './components/BigEditor';
import { BookmarkDialog, GroupDialog, HelpDialog, ProfileTemplatesDialog, SudoDialog, TemplateEditDialog } from './components/ExtraDialogs';
import { ScopedTemplate } from './components/TemplatesMenu';
import { Icon } from './lib/icons';
import { api, errText } from './api';
import { Bookmark, Connection, Entry, PaneState, Settings, TabState } from './types';
import { basename, fromB64url, arcRoot, parseUri, parentUri, resolveRemote } from './lib/uri';
import { computeView } from './lib/view';
import { fmtSize } from './lib/format';
import { currentKeys, resolveAction } from './lib/keys';
import { isMedia } from './lib/lang';

const uid = () => Math.random().toString(36).slice(2, 10);
const MB = 1024 * 1024;

const DEFAULT_SETTINGS: any = {
  theme: 'dark', accent: '#5b9dff',
  ui: { showHidden: false, dirsFirst: true, sortBy: 'name', sortDir: 'asc', fontSize: 13, rowHeight: 28, showIcons: true, confirmDelete: true, useTrash: true, splitRatio: 0.5, showSidebar: true, terminalHeight: 300, dateFormat: 'short', layout: 'dual', restoreTabs: false, sidebarWidth: 236 },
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
  | { type: 'perm'; kind: 'chmod' | 'chown'; items: Entry[] }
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
  const [rememberConflict, setRememberConflict] = useState(false);
  const [focusFlash, setFocusFlash] = useState('');
  const [filesHidden, setFilesHidden] = useState(false);
  const [externalAsk, setExternalAsk] = useState<{ uri: string; temp: string; name: string } | null>(null);
  const focusFlashTimer = useRef<any>(null);
  const collapsedSectionsRef = useRef<string[]>([]);
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [updateEvent, setUpdateEvent] = useState<any>(null);
  const updateChecked = useRef(false);
  const termsReadyRef = useRef(false);
  const lastTermsRef = useRef('');
  const [termOpen, setTermOpen] = useState(false);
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
  const [maximized, setMaximized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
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
                setTermOpen(true);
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

  const openSftp = async (c: Connection, paneId?: 'left' | 'right') => {
    const pid = paneId || activePaneRef.current;
    setBusy('Подключение к ' + c.host + '…');
    try {
      const id = await ensureSession(c.id);
      const sess = sessionsRef.current.find((s) => s.id === id)!;
      const start = c.defaultPath ? (c.defaultPath.startsWith('/') ? c.defaultPath : sess.home + '/' + c.defaultPath) : sess.home;
      navigate(pid, `sftp://${id}${start}`, { newTab: true });
      toast('ok', `${c.user}@${c.host} подключён`, 'SFTP');
    } catch (err) {
      toast('error', errText(err), 'SFTP: ошибка подключения');
    } finally { setBusy(null); }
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
  const openTerminal = async (c: Connection | null, atPath?: string) => {
    if (!c) { setDialog({ type: 'conn' }); setTermOpen(true); return; }
    setBusy('SSH-сессия…');
    try {
      const r = await api.ssh.shellOpen(c);
      const sess: TerminalSession = { id: r.id, connId: c.id, title: c.name || c.host, connection: c, alive: true };
      setTerminals((t) => [...t, sess]);
      setActiveTerm(r.id);
      setTermOpen(true);
      if (atPath) {
        const safe = String(atPath).replace(/'/g, "'" + String.fromCharCode(92, 92) + "''");
        setTimeout(() => { api.ssh.shellWrite(r.id, `cd '${safe}'` + String.fromCharCode(13)).catch(() => {}); }, 700);
      }
    } catch (e) {
      toast('error', errText(e), 'SSH: ошибка подключения');
    } finally { setBusy(null); }
  };

  const openLocalTerminal = async (atPath?: string) => {
    try {
      const at = typeof atPath === 'string' ? atPath : '';
      const tab = tabOf(activePaneRef.current);
      const cwd = at || (tab && tab.kind === 'local' ? parseUri(tab.uri).path : info?.special?.home);
      const r = await api.local.start({ cwd });
      const sess: TerminalSession = { id: r.id, connId: 'local', title: r.shellName || info?.supports?.shellName || 'Терминал', kind: 'local', alive: true, shellName: r.shellName, flavor: r.flavor, cwd: (r as any).cwd };
      setTerminals((t) => [...t, sess]);
      setActiveTerm(r.id);
      setTermOpen(true);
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
    setTermOpen(true);
    const id = activeTermRef.current || terminalsRef.current.find((t) => t.alive)?.id || terminalsRef.current[0].id;
    setActiveTerm(id);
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
    await api.ssh.shellClose(id).catch(() => {});
    setTerminals((t) => t.filter((x) => x.id !== id));
    setActiveTerm((cur) => (cur === id ? null : cur));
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

  const doDelete = async (items: Entry[], trash: boolean) => {
    setDialog(null);
    const tab = tabOf(activePane);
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
      if (r && r.needsDecision) { setProgress(null); setRememberConflict(false); setDialog({ type: 'conflicts', pending: { mode, items, destUri, newName: clean, destName } }); return; }
      if (r && r.errors && r.errors.length) toast('warn', r.errors[0].error, 'Ошибки при переносе');
      else toast('ok', mode === 'copy' ? `Скопировано: ${r?.copied ?? items.length}` : `Перемещено: ${r?.moved ?? items.length}`);
      refreshBoth();
    } catch (e) {
      toast('error', errText(e), mode === 'copy' ? 'Ошибка копирования' : 'Ошибка перемещения');
    } finally { setProgress(null); }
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

  const setCursor = (paneId: 'left' | 'right', i: number, mods?: { shift?: boolean; ctrl?: boolean; keepSelection?: boolean }) => {
    const tab = tabOf(paneId);
    if (!tab) return;
    const view = viewOf(paneId);
    const idx = Math.max(0, Math.min(view.length - 1, i));
    const entry = view[idx];
    if (!entry) return;
    if (entry.synthetic) { updateTab(paneId, tab.id, { cursor: idx, ...(mods?.keepSelection ? {} : { anchor: idx, selected: [] }) }); return; }
    const anchor = tab.anchor ?? tab.cursor ?? idx;
    if (mods?.shift) {
      // MC-логика: Shift добавляет только файл под фокусом, не пересчитывая диапазон
      const sel = new Set(tab.selected);
      sel.add(entry.uri);
      updateTab(paneId, tab.id, { cursor: idx, anchor: idx, selected: [...sel] });
      return;
    }
    if (mods?.keepSelection && !mods.shift && !mods.ctrl) {
      updateTab(paneId, tab.id, { cursor: idx });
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

  const importFromConfig = async (hosts: any[]) => {
    for (const h of hosts) {
      await api.conn.save({ id: '', name: h.alias, host: h.host, port: h.port || 22, user: h.user || '', auth: 'key', keyPath: h.keyPath || '', configAlias: h.alias, color: '#5b9dff', templates: [] } as any);
    }
    setSettings(await api.settings.get());
    toast('ok', `Импортировано профилей: ${hosts.length}`);
  };

  /* ---------------------------------- open/edit ---------------------------------- */
  const openEntry = async (paneId: 'left' | 'right', e: Entry) => {
    if (e.synthetic) { navigate(paneId, '..'); return; }
    if (e.isDir) { navigate(paneId, e.uri); return; }
    if (e.archive) { navigate(paneId, arcRoot(e.uri)); return; }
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
        items.push({ label: 'Удалить', icon: 'trash', key: 'F8', danger: true, action: () => setDialog({ type: 'delete', items: selectionOf(activePane) }) });
        items.push({ sep: true });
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

  const termOpenRef = useRef(false);
  termOpenRef.current = termOpen;
  const toggleTerminal = () => {
    if (termOpenRef.current) { setTermOpen(false); return; }
    setTermOpen(true);
    const tab = tabOf(activePaneRef.current);
    if (tab?.kind !== 'sftp') return;
    const sess = sessionsRef.current.find((s) => s.id === tab.sessionId);
    const conn = settingsRef.current.connections.find((c) => c.id === sess?.connId);
    if (!conn) return;
    const existing = terminalsRef.current.find((t) => t.connId === conn.id);
    if (existing) { setActiveTerm(existing.id); return; }
    openTerminal(conn, parseUri(tab.uri).path);
  };

  const swapPanes = () => {
    setPanes((prev) => (prev ? { left: { ...prev.right, id: 'left' }, right: { ...prev.left, id: 'right' } } : prev));
  };

  /* ---------------------------------- keyboard ---------------------------------- */
  const dialogRef = useRef<DialogState>(null);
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
        return;
      }
      if (typing) return;
      if (!panesRef.current) return;
      const paneId = activePaneRef.current;
      const tab = tabOf(paneId);
      if (!tab) return;
      const view = viewOf(paneId);
      const action = resolveAction(e, keysRef.current);
      if (e.key === 'Tab') {
        e.preventDefault();
        setActivePane(paneId === 'left' ? 'right' : 'left');
        return;
      }

      if (e.key === 'Backspace' && tab.filter) { e.preventDefault(); updateTab(paneId, tab.id, { filter: tab.filter.slice(0, -1) }); return; }
      if (e.key === 'Delete' && !e.shiftKey) {
        e.preventDefault();
        if (tab.selected.length || (view[tab.cursor] && !view[tab.cursor].synthetic)) setDialog({ type: 'delete', items: selectionOf(paneId) });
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
          case 'delete': if (tab.selected.length || (cur && !cur.synthetic)) setDialog({ type: 'delete', items: selectionOf(paneId) }); break;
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
      if (e.key === 'Insert' || e.key === ' ') { e.preventDefault(); toggleSelect(paneId); return; }
      if (e.key === 'Escape') {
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
        setTermOpen(true);
        setActiveTerm(target.id);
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
    // Ctrl+C anywhere with a text selection copies it (native copy stays for inputs/CodeMirror)
    const copyCapture = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key || '').toLowerCase() !== 'c') return;
      const t = e.target as HTMLElement | null;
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
    window.addEventListener('keydown', copyCapture, true);
    window.addEventListener('keydown', digitCapture, true);
    window.addEventListener('keydown', tabCapture, true);

    window.addEventListener('keydown', handler);
    return () => { window.removeEventListener('keydown', handler); window.removeEventListener('keydown', tabCapture, true); window.removeEventListener('keydown', digitCapture, true); window.removeEventListener('keydown', copyCapture, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (sess.kind === 'local') {
      const p = sess.cwd || info?.special?.home;
      if (p) navigate(activePaneRef.current, p, { newTab: true });
      return;
    }
    const conn = settingsRef.current.connections.find((c) => c.id === sess.connId);
    if (!conn) { toast('error', 'Профиль подключения не найден'); return; }
    try {
      const id = await ensureSession(conn.id);
      const saved = sessionsRef.current.find((x) => x.id === id);
      const cwd = sess.cwd && sess.cwd.startsWith('/') ? sess.cwd : (saved?.home || conn.defaultPath || '/');
      navigate(activePaneRef.current, `sftp://${id}${cwd}`, { newTab: true });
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
        {settings.ui.showSidebar && !filesHidden && (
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
            <button className="fkey" onClick={() => { const it = selectionOf(activePane)[0]; if (it && !it.isDir) openViewer(it); }} title="Просмотр"><kbd>F3</kbd>Просмотр</button>
            <button className="fkey" onClick={() => { const it = selectionOf(activePane)[0]; if (it) openEditor(it); }} title="Редактор"><kbd>F4</kbd>Правка</button>
            <button className="fkey" onClick={() => openTransferDialog('copy')} title="Копировать в другую панель"><kbd>F5</kbd>Копировать</button>
            <button className="fkey" onClick={() => openTransferDialog('move')} title="Переместить"><kbd>F6</kbd>Переместить</button>
            <button className="fkey" onClick={() => setDialog({ type: 'mkdir' })} title="Новая папка"><kbd>F7</kbd>Папка</button>
            <button className="fkey" onClick={() => { const items = selectionOf(activePane); if (items.length) setDialog({ type: 'delete', items }); }} title="Удалить"><kbd>F8</kbd>Удалить</button>
            <span className="sep" />
            <button className="fkey" onClick={() => openExtractDialog()} title="Распаковать"><Icon name="archive" size={14} />Архив</button>
            <button className="fkey" onClick={() => openTerminal(settings.connections.find((c) => c.id === sessions.find((s) => s.id === activeTab?.sessionId)?.connId) || settings.connections[0])} title="SSH-терминал (Ctrl+O)">
              <Icon name="terminal" size={14} />SSH
            </button>
            <button className="fkey" onClick={() => openLocalTerminal()} title={'Локальный терминал: ' + (info?.supports?.shellName || 'системный')}>
              <Icon name="terminal" size={14} />{info?.supports?.shellName || 'Терминал'}
            </button>
            <span className="grow" />
            {selCount > 0 && <span className="badge accent">{selCount} выбрано</span>}
            <button className={'icon-btn' + (filesHidden ? ' active' : '')} title={filesHidden ? 'Показать проводник' : 'Только терминал (скрыть проводник)'} onClick={() => { setFilesHidden((v) => !v); if (!filesHidden && !termOpen) setTermOpen(true); }}><Icon name="terminal" size={15} /></button>
            <button className={'icon-btn' + (single ? ' active' : '')} title={single ? 'Показать вторую панель (Ctrl+Shift+L)' : 'Одна панель на всю ширину (Ctrl+Shift+L)'} onClick={() => patchSettings({ ui: { layout: single ? 'dual' : 'single' } })}>
              <Icon name={single ? 'layout-dual' : 'layout-single'} size={15} />
            </button>
            <button className="icon-btn" title="Обмен панелями (Ctrl+U)" onClick={swapPanes}><Icon name="move" size={15} /></button>
            <button className={'icon-btn' + (settings.ui.showHidden ? ' active' : '')} title="Скрытые файлы (Ctrl+H)" onClick={() => patchSettings({ ui: { showHidden: !settings.ui.showHidden } })}><Icon name="eye" size={15} /></button>
            <button className="icon-btn" title="Обновить (Ctrl+R)" onClick={() => refreshBoth()}><Icon name="refresh" size={15} /></button>
            <button className="icon-btn" title="Поиск (Alt+F7)" onClick={() => setDialog({ type: 'search' })}><Icon name="search" size={15} /></button>
            <button className={'icon-btn' + (termOpen ? ' active' : '')} title="Терминал (Ctrl+O)" onClick={toggleTerminal}><Icon name="terminal" size={15} /></button>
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
              onActivate={setActiveTerm}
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
              onCollapse={() => setTermOpen(false)}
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
        const choose = (policy: string) => {
          if (rememberConflict) sessionPolicyRef.current = policy;
          runTransfer(pending.mode, pending.items, pending.destUri, policy, pending.newName);
        };
        return (
          <Modal title="Конфликты имён" icon="warning" onClose={() => setDialog(null)}
            footer={
              <>
                <button className="btn" onClick={() => setDialog(null)}>Отмена</button>
                <button className="btn" onClick={() => choose('skip')}>Пропустить</button>
                <button className="btn" onClick={() => choose('rename')}>Переименовать</button>
                <button className="btn primary" onClick={() => choose('overwrite')}>Перезаписать</button>
              </>
            }>
            <div>Некоторые файлы уже существуют в папке назначения. Выберите действие для всех конфликтов.</div>
            <label className="checkbox" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={rememberConflict} onChange={(e) => setRememberConflict(e.target.checked)} />
              Не спрашивать в рамках текущей сессии (применять выбранное действие)
            </label>
          </Modal>
        );
      })()}
      {dialog?.type === 'mkdir' && <MkdirDialog onClose={() => setDialog(null)} onConfirm={mkdir} />}
      {dialog?.type === 'newfile' && <NewFileDialog onClose={() => setDialog(null)} onConfirm={newFile} />}
      {dialog?.type === 'rename' && <RenameDialog current={dialog.item.name} onClose={() => setDialog(null)} onConfirm={(n) => rename(dialog.item, n)} />}
      {dialog?.type === 'delete' && <DeleteDialog items={dialog.items} useTrash={settings.ui.useTrash} onClose={() => setDialog(null)} onConfirm={(trash) => doDelete(dialog.items, trash)} />}
      {dialog?.type === 'archive' && <ArchiveDialog items={dialog.items} targetDir={tabOf(activePane)?.uri || ''} onClose={() => setDialog(null)} onConfirm={(o) => doArchive(dialog.items, o.name, o.format, o.password, o.level)} />}
      {dialog?.type === 'extract' && (
        <ExtractDialog archiveUri={dialog.archiveUri} entries={dialog.entries} defaultDest={extractTarget()} onClose={() => setDialog(null)} onConfirm={(dest, pwd) => doExtract(dialog.archiveUri, dialog.entries, dest, pwd)} />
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
          groups={[...new Set([...(settings.templates || []), ...(settings.localTemplates || [])].map((t: any) => t.group).filter(Boolean))]}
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
      {dialog?.type === 'network' && <NetworkDialog onClose={() => setDialog(null)} onChanged={refreshDrives} />}
      {dialog?.type === 'netauth' && (
        <NetAuthDialog drive={dialog.drive} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refreshDrives(); toast('ok', 'Сетевой диск переподключён'); }} />
      )}
      {dialog?.type === 'conn' && (
        <ConnectionDialog
          initial={dialog.initial}
          groups={settings.connectionGroups || []}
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

      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} />}
      {progress && (
        <ProgressOverlay title={progress.title} name={progress.name} bytes={progress.bytes} totalBytes={progress.totalBytes} files={progress.files} filesTotal={progress.filesTotal} onCancel={() => api.fs.cancel(progress.opId)} />
      )}
      {busy && (
        <div className="overlay-progress" style={{ width: 380 }}>
          <div className="row1"><div className="spinner" /><span className="nm">{busy}</span></div>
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
