import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Field, HotkeyInput, GroupSelect } from './ui';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { Settings, Template } from '../types';
import { ACTIONS, ActionId, currentKeys, eventSpec, formatSpec, conflicts } from '../lib/keys';
import { allTemplateGroups } from '../lib/templates';
import { TemplateEditDialog } from './ExtraDialogs';

const ACCENTS = ['#5b9dff', '#4f8cff', '#46d39a', '#f2b544', '#ff7b7b', '#c084fc', '#5eead4', '#ff9ac0'];

export function SettingsDialog({
  settings,
  info,
  onPatch,
  onDataDir,
  onExport,
  onImport,
  onExportCommands,
  onImportCommands,
  onManageConnections,
  onShowHelp,
  initialTab,
  onClose
}: {
  settings: Settings;
  info: any;
  onPatch: (p: any) => Promise<void>;
  onDataDir: () => Promise<void>;
  onExport: () => Promise<void>;
  onImport: () => Promise<void>;
  onExportCommands?: () => Promise<void>;
  onImportCommands?: () => Promise<void>;
  onManageConnections: () => void;
  onShowHelp: () => void;
  initialTab?: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'ui' | 'behavior' | 'editor' | 'terminal' | 'keys' | 'templates' | 'syncthing' | 'data'>((initialTab as any) || 'ui');
  const [dataDir, setDataDir] = useState(info?.dataDir || '');
  const [updMsg, setUpdMsg] = useState('');
  const [apps, setApps] = useState<{ name: string; path: string }[]>([]);
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [appQ, setAppQ] = useState('');
  const [tplScope, setTplScope] = useState<string>('global');
  const patch = (p: any) => onPatch(p);
  const keys = currentKeys(settings.keys);
  const [capturing, setCapturing] = useState<ActionId | null>(null);
  const conflicting = useMemo(() => conflicts(keys), [settings.keys]);
  const mapRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (!capturing) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { setCapturing(null); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const next = { ...settingsRef.current.keys };
        delete next[capturing];
        patch({ keys: next });
        setCapturing(null);
        return;
      }
      // modifier-only keydowns must not finish the capture: with Ctrl+Shift+M the first
      // event is Control itself, which used to bind the action to "Ctrl+Control"
      const MODIFIERS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph', 'CapsLock', 'Fn', 'Dead', 'Unidentified', 'ContextMenu']);
      if (MODIFIERS.has(e.key) || e.repeat) return;
      if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.key === 'Enter') return;
      const spec = eventSpec(e);
      if (!spec) return;
      patch({ keys: { [capturing]: spec } });
      setCapturing(null);
    };
    (window as any).__keyCapture = true;
    window.addEventListener('keydown', handler, true);
    return () => {
      (window as any).__keyCapture = false;
      window.removeEventListener('keydown', handler, true);
    };
  }, [capturing]);

  return (
    <Modal
      title="Настройки"
      icon="settings"
      width={880}
      onClose={onClose}
      footer={
        <>
          <span className="hint">Изменения применяются сразу</span>
          <button className="btn" onClick={onShowHelp}><Icon name="book" size={14} />Горячие клавиши</button>
          <button className="btn primary" onClick={onClose}>Готово</button>
        </>
      }
    >
      <div className="tabsline">
        <button className={tab === 'ui' ? 'active' : ''} onClick={() => setTab('ui')}><Icon name="sun" size={13} />Интерфейс</button>
        <button className={tab === 'behavior' ? 'active' : ''} onClick={() => setTab('behavior')}><Icon name="settings" size={13} />Поведение</button>
        <button className={tab === 'editor' ? 'active' : ''} onClick={() => setTab('editor')}><Icon name="edit" size={13} />Редактор</button>
        <button className={tab === 'terminal' ? 'active' : ''} onClick={() => setTab('terminal')}><Icon name="terminal" size={13} />Терминал</button>
        <button className={tab === 'keys' ? 'active' : ''} onClick={() => setTab('keys')}><Icon name="key" size={13} />Клавиши</button>
        <button className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}><Icon name="sparkles" size={13} />Шаблоны</button>
        <button className={tab === 'syncthing' ? 'active' : ''} onClick={() => setTab('syncthing')}><Icon name="sync" size={13} />Syncthing</button>
        <button className={tab === 'data' ? 'active' : ''} onClick={() => setTab('data')}><Icon name="save" size={13} />Данные</button>
      </div>

      {tab === 'ui' && (
        <>
          <div className="section-title">Тема</div>
          <div className="segmented" style={{ marginBottom: 14 }}>
            {(['dark', 'light', 'system'] as const).map((t) => (
              <button key={t} className={settings.theme === t ? 'active' : ''} onClick={() => patch({ theme: t })}>
                <Icon name={t === 'dark' ? 'moon' : t === 'light' ? 'sun' : 'settings'} size={13} />
                {t === 'dark' ? 'Тёмная' : t === 'light' ? 'Светлая' : 'Системная'}
              </button>
            ))}
          </div>
          <div className="section-title">Акцент</div>
          <div className="flex" style={{ marginBottom: 16 }}>
            {ACCENTS.map((c) => (
              <button key={c} onClick={() => patch({ accent: c })} style={{ width: 26, height: 26, borderRadius: 8, background: c, border: settings.accent === c ? '2px solid var(--text)' : '1px solid var(--border)', cursor: 'pointer' }} />
            ))}
          </div>
          <div className="grid2">
            <Field label={`Размер шрифта: ${settings.ui.fontSize}px`}>
              <input type="range" min={11} max={16} value={settings.ui.fontSize} onChange={(e) => patch({ ui: { fontSize: Number(e.target.value) } })} style={{ width: '100%' }} />
            </Field>
            <Field label={`Высота строки: ${settings.ui.rowHeight}px`}>
              <input type="range" min={22} max={38} value={settings.ui.rowHeight} onChange={(e) => patch({ ui: { rowHeight: Number(e.target.value) } })} style={{ width: '100%' }} />
            </Field>
          </div>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.showIcons} onChange={(e) => patch({ ui: { showIcons: e.target.checked } })} />Показывать иконки типов файлов</label>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.showSidebar} onChange={(e) => patch({ ui: { showSidebar: e.target.checked } })} />Показывать боковую панель</label>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.restoreTabs} onChange={(e) => patch({ ui: { restoreTabs: e.target.checked } })} />Восстанавливать вкладки при запуске</label>
          <div className="section-title">Режимы кнопки вида (Ctrl+O)</div>
          <div className="field-hint" style={{ marginBottom: 8 }}>Оставьте только нужные положения — например «Файлы + терминал» и «Только файлы», чтобы отключить режим «Только терминал». Недоступные режимы пропускаются при переключении.</div>
          {(() => {
            const all: ('both' | 'terminal' | 'files')[] = ['both', 'terminal', 'files'];
            const modes: ('both' | 'terminal' | 'files')[] = ((settings.ui.viewModes || all) as any[]).filter((m) => all.includes(m));
            const cur = (settings.ui.viewMode || 'both') as any;
            const toggle = (m: 'both' | 'terminal' | 'files', on: boolean) => {
              let next = on ? [...modes, m] : modes.filter((x) => x !== m);
              next = all.filter((x) => next.includes(x));
              if (!next.length) return;
              const vm = next.includes(cur) ? cur : next[0];
              patch({ ui: { viewModes: next, viewMode: vm } });
            };
            return (
              <div className="flex" style={{ flexDirection: 'column', gap: 5, marginBottom: 12 }}>
                <label className="checkbox"><input type="checkbox" checked={modes.includes('both')} onChange={(e) => toggle('both', e.target.checked)} />Файловый менеджер и терминал (основной режим)</label>
                <label className="checkbox"><input type="checkbox" checked={modes.includes('terminal')} onChange={(e) => toggle('terminal', e.target.checked)} />Только терминал</label>
                <label className="checkbox"><input type="checkbox" checked={modes.includes('files')} onChange={(e) => toggle('files', e.target.checked)} />Только файловый менеджер</label>
              </div>
            );
          })()}
          <div className="grid2" style={{ marginTop: 10 }}>
            <Field label="Режим панелей по умолчанию">
              <select className="input" value={settings.ui.layout} onChange={(e) => patch({ ui: { layout: e.target.value } })}>
                <option value="dual">Две панели</option>
                <option value="single">Одна панель</option>
              </select>
            </Field>
            <Field label="Формат даты">
              <select className="input" value={settings.ui.dateFormat} onChange={(e) => patch({ ui: { dateFormat: e.target.value } })}>
                <option value="short">Короткий (12 дек 18:30)</option>
                <option value="long">Длинный (12 декабря 2026, 18:30)</option>
                <option value="iso">ISO (2026-12-12 18:30)</option>
              </select>
            </Field>
          </div>
        </>
      )}

      {tab === 'behavior' && (
        <>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.showHidden} onChange={(e) => patch({ ui: { showHidden: e.target.checked } })} />Показывать скрытые файлы</label>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.dirsFirst} onChange={(e) => patch({ ui: { dirsFirst: e.target.checked } })} />Папки сначала</label>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.confirmDelete} onChange={(e) => patch({ ui: { confirmDelete: e.target.checked } })} />Подтверждать удаление</label>
          <label className="checkbox"><input type="checkbox" checked={settings.ui.useTrash} onChange={(e) => patch({ ui: { useTrash: e.target.checked } })} />Удалять локальные файлы в корзину</label>
          <div className="section-title">Обновления</div>
          <label className="checkbox"><input type="checkbox" checked={settings.updates?.enabled !== false} onChange={(e) => patch({ updates: { enabled: e.target.checked } })} />Следить за обновлениями</label>
          <label className="checkbox"><input type="checkbox" checked={settings.updates?.checkOnStart !== false} onChange={(e) => patch({ updates: { checkOnStart: e.target.checked } })} />Проверять при каждом запуске</label>
          <div className="section-title">Внешний редактор</div>
          <label className="checkbox"><input type="checkbox" checked={!!settings.external?.enabled} onChange={(e) => patch({ external: { enabled: e.target.checked } })} />Открывать файлы по Enter во внешнем редакторе</label>
          {(() => {
            const legacy = { extensions: settings.external?.extensions || '', command: settings.external?.command || '' };
            const rules = (settings.external?.rules && settings.external.rules.length) ? settings.external.rules : (legacy.command ? [legacy] : []);
            const setRules = (next: any[]) => patch({ external: { rules: next } });
            return (
              <>
                {rules.map((r, i) => (
                  <div className="flex" key={i} style={{ marginBottom: 6, alignItems: 'center' }}>
                    <input className="input mono" style={{ width: 180 }} value={r.extensions} placeholder="txt,md,conf" onChange={(e) => { const n = [...rules]; n[i] = { ...r, extensions: e.target.value }; setRules(n); }} />
                    <input className="input mono" style={{ flex: 1 }} value={r.command} placeholder="code --wait" onChange={(e) => { const n = [...rules]; n[i] = { ...r, command: e.target.value }; setRules(n); }} />
                    <button className="btn sm" title="Список установленных программ" onClick={async () => { try { setApps(await api.app.installedApps()); setAppQ(''); setPickFor(i); } catch (e) { setUpdMsg(errText(e)); } }}><Icon name="search" size={12} />Программы</button>
                    <button className="btn sm" title="Выбрать исполняемый файл" onClick={async () => { const p = await api.app.pickApp(); if (p) { const n = [...rules]; n[i] = { ...r, command: p }; setRules(n); } }}><Icon name="folder" size={12} />Обзор…</button>
                    <button className="icon-btn sm danger" title="Удалить правило" onClick={() => setRules(rules.filter((_, k) => k !== i))}><Icon name="trash" size={12} /></button>
                  </div>
                ))}
                <button className="btn sm" onClick={() => setRules([...rules, { extensions: '', command: '' }])}><Icon name="plus" size={12} />Добавить формат</button>
                {pickFor !== null && (
                  <Modal title="Выбор программы" icon="terminal" width={640} onClose={() => setPickFor(null)} footer={<button className="btn primary" onClick={() => setPickFor(null)}>Закрыть</button>}>
                    <input className="input" autoFocus placeholder="Поиск программы…" value={appQ} onChange={(e) => setAppQ(e.target.value)} style={{ marginBottom: 8 }} />
                    <div className="list-box" style={{ maxHeight: 380 }}>
                      {apps.filter((a) => !appQ || a.name.toLowerCase().includes(appQ.toLowerCase())).map((a) => (
                        <div className="lb-item" key={a.path} style={{ cursor: 'pointer' }} onClick={() => { const rs = (settings.external?.rules && settings.external.rules.length) ? settings.external.rules : rules; const n = [...rs]; n[pickFor] = { ...n[pickFor], command: a.path }; setRules(n); setPickFor(null); }}>
                          <Icon name="terminal" size={13} /><span className="grow">{a.name}</span><span className="sub">{a.path}</span>
                        </div>
                      ))}
                    </div>
                  </Modal>
                )}
              </>
            );
          })()}

          <div className="grid2" style={{ marginTop: 12 }}>
            <Field label="Проверка ключа сервера">
              <select className="input" value={settings.knownHostsPolicy} onChange={(e) => patch({ knownHostsPolicy: e.target.value })}>
                <option value="accept">Доверять и записывать в known_hosts</option>
                <option value="strict">Строгая проверка</option>
              </select>
            </Field>
            <Field label="Страница больших файлов, КБ">
              <select className="input" value={settings.viewer.pageSizeKb} onChange={(e) => patch({ viewer: { pageSizeKb: Number(e.target.value) } })}>
                {[64, 128, 256, 512, 1024].map((n) => <option key={n} value={n}>{n} КБ</option>)}
              </select>
            </Field>
          </div>
        </>
      )}

      {tab === 'editor' && (
        <>
          <div className="grid2">
            <Field label={`Размер шрифта: ${settings.editor.fontSize}px`}>
              <input type="range" min={11} max={20} value={settings.editor.fontSize} onChange={(e) => patch({ editor: { fontSize: Number(e.target.value) } })} style={{ width: '100%' }} />
            </Field>
            <Field label="Ширина табуляции">
              <select className="input" value={settings.editor.tabSize} onChange={(e) => patch({ editor: { tabSize: Number(e.target.value) } })}>
                {[2, 4, 8].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Field>
          </div>
          <label className="checkbox"><input type="checkbox" checked={settings.editor.wordWrap} onChange={(e) => patch({ editor: { wordWrap: e.target.checked } })} />Перенос длинных строк</label>
          <Field label="Максимальный размер файла для редактора, МБ">
            <select className="input" value={settings.editor.maxSizeMb} onChange={(e) => patch({ editor: { maxSizeMb: Number(e.target.value) } })}>
              {[4, 8, 12, 24, 48].map((n) => <option key={n} value={n}>{n} МБ</option>)}
            </select>
          </Field>
          <div className="field-hint">Для файлов больше лимита откроется построчный просмотр по страницам (CSV — таблицей, JSON — с подсветкой).</div>
        </>
      )}

      {tab === 'terminal' && (
        <>
          <div className="grid2">
            <Field label={`Размер шрифта: ${settings.terminal.fontSize}px`}>
              <input type="range" min={10} max={20} value={settings.terminal.fontSize} onChange={(e) => patch({ terminal: { fontSize: Number(e.target.value) } })} style={{ width: '100%' }} />
            </Field>
            <Field label="Шрифт">
              <input className="input mono" value={settings.terminal.fontFamily} onChange={(e) => patch({ terminal: { fontFamily: e.target.value } })} />
            </Field>
          </div>
          <label className="checkbox"><input type="checkbox" checked={settings.terminal.cursorBlink} onChange={(e) => patch({ terminal: { cursorBlink: e.target.checked } })} />Мигающий курсор</label>
          <label className="checkbox"><input type="checkbox" checked={settings.terminal.restore !== false} onChange={(e) => patch({ terminal: { restore: e.target.checked } })} />Запоминать открытые терминалы и восстанавливать при запуске</label>
          <div className="field-hint" style={{ marginTop: 10 }}>Подсказки в стиле zsh: серое продолжение команды после курсора, вставка по Tab или →. Учитываются введённые символы, история и частота ваших команд (память хранится локально). Поддерживаются PHP, Laravel/artisan, Composer, Python, MySQL, psql, ClickHouse, Docker, Supervisor, Apache, Nginx, systemctl, git и выученные вами команды.</div>
        </>
      )}

      {tab === 'keys' && (
        <>
          <div className="field-hint" style={{ marginBottom: 10 }}>
            Нажмите «Изменить» и введите новую комбинацию. Esc — отмена, Delete — сбросить к значению по умолчанию.
          </div>
          <div ref={mapRef} className="keys-grid">
            {ACTIONS.map((a) => {
              const spec = keys[a.id];
              const isConf = conflicting[spec] && conflicting[spec].length > 1;
              return (
                <div className="keys-row" key={a.id}>
                  <span className="keys-label">{a.label}<span className="keys-group">{a.group}</span></span>
                  <button
                    className={'btn sm keycap' + (capturing === a.id ? ' primary' : '') + (isConf ? ' conflict' : '')}
                    onClick={() => setCapturing(capturing === a.id ? null : a.id)}
                    title={isConf ? 'Конфликт с другой командой' : 'Нажмите, чтобы изменить'}
                  >
                    {capturing === a.id ? 'Нажмите клавиши…' : formatSpec(spec).replace(/\+/g, ' + ')}
                  </button>
                  <button className="icon-btn sm" title="Сбросить" onClick={() => { const next = { ...settings.keys }; delete next[a.id]; patch({ keys: next }); }}>
                    <Icon name="refresh" size={12} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex" style={{ marginTop: 12 }}>
            <button className="btn sm" onClick={() => patch({ keys: {} })}><Icon name="refresh" size={12} />Сбросить всё</button>
          </div>
          {(() => {
            const btnKeys = Object.entries(settings.keys || {}).filter(([k]) => k.startsWith('btn:'));
            if (!btnKeys.length) return <div className="field-hint" style={{ marginTop: 12 }}>Правый клик по любой кнопке интерфейса → «Назначить горячую клавишу…». Здесь появятся назначенные кнопкам сочетания.</div>;
            let labels: Record<string, string> = {};
            try { labels = JSON.parse(localStorage.getItem('fzssh.btnLabels') || '{}'); } catch (_) {}
            return (
              <>
                <div className="section-title" style={{ marginTop: 16 }}>Горячие клавиши кнопок интерфейса</div>
                <div className="field-hint" style={{ marginBottom: 8 }}>Изменить или сбросить можно правым кликом по самой кнопке.</div>
                {btnKeys.map(([k, spec]) => (
                  <div className="keys-row" key={k}>
                    <span className="keys-label">{labels[k] || k.slice(4)}<span className="keys-group">кнопка</span></span>
                    <span className="btn sm keycap">{formatSpec(String(spec)).replace(/\+/g, ' + ')}</span>
                    <button className="icon-btn sm" title="Сбросить" onClick={() => { const next = { ...(settings.keys || {}) }; delete next[k]; patch({ keys: next }); }}><Icon name="refresh" size={12} /></button>
                  </div>
                ))}
              </>
            );
          })()}
        </>
      )}

      {tab === 'templates' && (
        <>
          <div className="flex" style={{ marginBottom: 10 }}>
            <button className="btn" onClick={() => onExportCommands?.()} disabled={!onExportCommands}><Icon name="download" size={14} />Экспорт общих команд</button>
            <button className="btn" onClick={() => onImportCommands?.()} disabled={!onImportCommands}><Icon name="upload" size={14} />Импорт общих команд</button>
            <span className="badge">{(settings.templates || []).length} общих</span>
          </div>
          <div className="field-hint" style={{ marginBottom: 10 }}>Экспорт сохраняет только общие команды (с группами и цветами) в JSON — этим файлом можно поделиться и импортировать на другом компьютере.</div>
          <Field label="Расположение шаблонов">
            <select className="input" value={tplScope} onChange={(e) => setTplScope(e.target.value)}>
              <option value="global">Общие (все SSH/SFTP)</option>
              <option value="local">Локальный терминал</option>
              {settings.connections.map((c) => <option key={c.id} value={'conn:' + c.id}>Сервер: {c.name || c.host}</option>)}
            </select>
          </Field>
          <GlobalTemplates key={tplScope} settings={settings} onPatch={patch} scope={tplScope === 'local' ? 'local' : (tplScope.startsWith('conn:') ? { connectionId: tplScope.slice(5) } : null)} />
        </>
      )}

      {tab === 'syncthing' && <SyncthingSettings settings={settings} onPatch={patch} />}

      {tab === 'data' && (
        <>
          <div className="section-title">Папка настроек и ключей</div>
          <div className="code-box" style={{ marginBottom: 8 }}>{dataDir}</div>
          <div className="flex" style={{ marginBottom: 6 }}>
            <button className="btn" onClick={async () => { await onDataDir(); const i = await api.app.info(); setDataDir(i.dataDir); }}>
              <Icon name="folder" size={14} />Выбрать папку (Syncthing)
            </button>
            <button className="btn" onClick={() => api.app.openLogs()}>Открыть</button>
          </div>
          <div className="field-hint" style={{ marginBottom: 14 }}>Укажите папку, синхронизируемую Syncthing — настройки, профили и ключи будут доступны на всех компьютерах. Избранное хранится локально и не переносится через Syncthing.</div>
          <div className="section-title">Перенос данных</div>
          <div className="flex">
            <button className="btn" onClick={onExport}><Icon name="download" size={14} />Экспорт в файл</button>
            <button className="btn" onClick={onImport}><Icon name="upload" size={14} />Импорт из файла</button>
          </div>
          <div className="field-hint" style={{ marginTop: 8 }}>Один файл .json содержит профили, шаблоны, ключи, клавиши и настройки.</div>
          <div className="section-title">Профили</div>
          <button className="btn" onClick={onManageConnections}><Icon name="server" size={14} />Управление подключениями ({settings.connections.length})</button>
          <div className="section-title">Ключи</div>
          <KeyManager />
          <div style={{ marginTop: 16, color: 'var(--muted-2)', fontSize: 11.5 }}>
            RootPane {info?.version} · Electron {info?.electron} · Node {info?.node} · {info?.platform}
          </div>
        </>
      )}
    </Modal>
  );
}

function GlobalTemplates({ settings, onPatch, scope }: { settings: Settings; onPatch: (p: any) => Promise<void>; scope: 'local' | { connectionId: string } | null }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<any | null>(null);
  const all = (scope === 'local' ? (settings.localTemplates || []) : (!!scope && typeof scope === 'object' ? ((settings.connections.find((c) => c.id === scope.connectionId)?.templates) || []) : (settings.templates || [])));
  const colors = settings.templateGroupColors || {};
  // Группы всегда общие для всех шаблонов: общих, локальных и всех профилей.
  const allGroups = allTemplateGroups(settings, all.map((t: any) => t.group || ''));
  const [newGroup, setNewGroup] = useState('');
  const [newColor, setNewColor] = useState('#5b9dff');
  const setGroupColor = (name: string, color: string) => onPatch({ templateGroupColors: { ...colors, [name]: color } });
  const removeGroup = async (name: string) => {
    const wipe = window.confirm('Удалить все шаблоны группы «' + name + '»? OK — удалить шаблоны, Отмена — вынести их в «Без группы».');
    if (wipe) {
      for (const t of all.filter((x) => x.group === name)) await api.template.remove(t.id, scope);
    } else {
      for (const t of all.filter((x) => x.group === name)) await api.template.save({ ...t, group: '' }, scope);
    }
    const st = await api.settings.get();
    const nextColors = { ...(st.templateGroupColors || {}) };
    delete nextColors[name];
    await onPatch(scope === 'local' ? { localTemplates: st.localTemplates, templateGroupColors: nextColors } : (!!scope && typeof scope === 'object' ? { connections: st.connections, templateGroupColors: nextColors } : { templates: st.templates, templateGroupColors: nextColors }));
  };
  const list = all.filter((t) => !q.trim() || (t.name + ' ' + t.command + ' ' + (t.group || '')).toLowerCase().includes(q.trim().toLowerCase()));

  const save = async (t: any) => {
    if (!t.command?.trim()) return;
    await api.template.save(t, scope);
    const st = await api.settings.get();
    await onPatch(scope === 'local' ? { localTemplates: st.localTemplates, templateGroupColors: st.templateGroupColors } : (!!scope && typeof scope === 'object' ? { connections: st.connections, templateGroupColors: st.templateGroupColors } : { templates: st.templates, templateGroupColors: st.templateGroupColors }));
    setEdit(null);
  };
  const remove = async (t: any) => {
    if (!window.confirm('Удалить шаблон?')) return;
    await api.template.remove(t.id, scope);
    const st = await api.settings.get();
    await onPatch(scope === 'local' ? { localTemplates: st.localTemplates } : (!!scope && typeof scope === 'object' ? { connections: st.connections } : { templates: st.templates }));
  };

  return (
    <>
      <div className="field-hint" style={{ marginBottom: 10 }}>
        Общие шаблоны доступны во всех SSH-профилях. Шаблоны профиля добавляются к ним. «Автоотправка» — команда сразу выполняется, иначе только вставляется в строку.
      </div>
      <div className="flex" style={{ marginBottom: 8 }}>
        <input className="input" placeholder="Поиск шаблона…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <span className="badge">{all.length} {scope === 'local' ? 'локальных' : (!!scope && typeof scope === 'object' ? 'на сервере' : 'общих')}</span>
        <button className="btn primary sm" onClick={() => setEdit({ name: '', command: '', autoSend: true, hotkey: '', group: '' })}><Icon name="plus" size={13} />Добавить команду</button>
      </div>
      <div className="list-box" style={{ maxHeight: 280, marginBottom: 10 }}>
        {list.length === 0 && <div className="lb-item"><span className="sub">Шаблонов нет</span></div>}
        {list.map((t) => (
          <div className="lb-item" key={t.id}>
            <span className={'tpl-mode ' + (t.autoSend !== false ? 'auto' : 'insert')}><Icon name={t.autoSend !== false ? 'play' : 'edit'} size={10} /></span>
            <span className="grow">
              <b style={{ fontWeight: 550 }}>{t.name}</b>
              {t.group && <span className="badge tpl-group-badge">{t.group}</span>}
              {t.hotkey && <span className="badge" style={{ marginLeft: 5 }}>{formatSpec(t.hotkey)}</span>}
              <span className="sub" style={{ marginLeft: 8 }}>{t.command}</span>
            </span>
            <button className="icon-btn sm" title="Изменить шаблон" onClick={() => setEdit({ ...t })}><Icon name="edit" size={12} /></button>
            <button className="icon-btn sm danger" title="Удалить шаблон" onClick={() => void remove(t)}><Icon name="trash" size={12} /></button>
          </div>
        ))}
      </div>
      {edit && (
        <TemplateEditDialog
          template={edit}
          groups={allGroups}
          onClose={() => setEdit(null)}
          onSave={(t: any) => void save(t)}
        />
      )}
      <div className="section-title" style={{ marginTop: 16 }}>Группы шаблонов</div>
      {allGroups.length === 0 && <div className="field-hint">Групп пока нет — создайте ниже. Список групп общий для всех шаблонов и профилей.</div>}
      {allGroups.map((g) => (
        <div className="flex" key={g} style={{ marginBottom: 6 }}>
          {['#5b9dff', '#4ee0a8', '#ffb454', '#ff7b7b', '#c58fff', '#8a94a6'].map((c) => (
            <button key={c} title={c} onClick={() => setGroupColor(g, c)} style={{ width: 16, height: 16, borderRadius: 5, padding: 0, background: c, border: (colors[g] || '') === c ? '2px solid var(--text)' : '1px solid var(--border)', cursor: 'pointer' }} />
          ))}
          <input type="color" value={colors[g] || '#5b9dff'} onChange={(e) => setGroupColor(g, e.target.value)} title="Другой цвет" style={{ width: 30, height: 24, border: 0, background: 'transparent' }} />
          <span className="grow">{g}</span>
          <button className="icon-btn sm danger" title="Удалить группу" onClick={() => removeGroup(g)}><Icon name="trash" size={12} /></button>
        </div>
      ))}
      <div className="flex" style={{ marginTop: 6 }}>
        <input className="input" placeholder="Новая группа" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
        <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} style={{ width: 34, height: 28, border: 0, background: 'transparent' }} />
        <button className="btn sm" disabled={!newGroup.trim()} onClick={() => { setGroupColor(newGroup.trim(), newColor); setNewGroup(''); }}><Icon name="plus" size={12} />Группа</button>
      </div>
    </>
  );
}

function SyncthingSettings({ settings, onPatch }: { settings: Settings; onPatch: (p: any) => Promise<void> }) {
  const st = settings.syncthing || { enabled: false, url: '', apiKey: '', refreshSec: 5 };
  const [url, setUrl] = useState(st.url);
  const [apiKey, setApiKey] = useState(st.apiKey);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; text?: string }>({ state: 'idle' });

  useEffect(() => {
    if (window.api) api.syncthing.status().catch(() => {});
  }, []);

  const save = () => onPatch({ syncthing: { ...st, url: url.trim(), apiKey: apiKey.trim() } });

  return (
    <>
      <label className="switch" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={!!st.enabled} onChange={(e) => onPatch({ syncthing: { ...st, enabled: e.target.checked } })} />
        <span>Показывать Syncthing в боковой панели</span>
      </label>
      <div className="grid2">
        <Field label="Адрес REST API" hint="Обычно http://127.0.0.1:8384">
          <input className="input mono" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={save} />
        </Field>
        <Field label="API-ключ" hint="Syncthing → Actions → Settings → API Key">
          <input className="input mono" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} onBlur={save} />
        </Field>
      </div>
      <div className="grid2">
        <Field label={`Частота опроса: ${st.refreshSec} с`}>
          <input type="range" min={2} max={30} value={st.refreshSec} onChange={(e) => onPatch({ syncthing: { ...st, refreshSec: Number(e.target.value) } })} style={{ width: '100%' }} />
        </Field>
        <Field label="Проверка">
          <div className="flex">
            <button className="btn" onClick={async () => {
              setTest({ state: 'busy' });
              try {
                await save();
                const r = await api.syncthing.test({ ...st, url: url.trim(), apiKey: apiKey.trim() });
                setTest({ state: 'ok', text: `Syncthing ${r.version} · ID ${r.id} · устройств: ${r.devices} · папок: ${r.folders}` });
              } catch (e) {
                setTest({ state: 'err', text: errText(e) });
              }
            }}>{test.state === 'busy' ? <div className="spinner" /> : <Icon name="sync" size={13} />}Проверить</button>
          </div>
        </Field>
      </div>
      {test.state !== 'idle' && (
        <div className="code-box" style={{ color: test.state === 'ok' ? 'var(--ok)' : 'var(--danger)' }}>
          {test.text || 'Проверка…'}
        </div>
      )}
      <div className="field-hint" style={{ marginTop: 10 }}>
        Syncthing устанавливается отдельно. RootPane только читает его API: список устройств, статус подключений и прогресс папок.
      </div>
    </>
  );
}

function KeyManager() {
  const [keys, setKeys] = useState<any[]>([]);
  const [name, setName] = useState('id_ed25519');
  const [comment, setComment] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const refresh = () => api.ssh.keys().then(setKeys).catch(() => {});
  useEffect(() => { refresh(); }, []);
  return (
    <>
      <div className="list-box" style={{ marginBottom: 12 }}>
        {keys.length === 0 && <div className="lb-item"><span className="sub">Ключи в ~/.ssh не найдены</span></div>}
        {keys.map((k) => (
          <div className="lb-item" key={k.path}>
            <Icon name="key" size={13} />
            <span className="grow">{k.name}</span>
            <span className="sub">{k.type}</span>
            <button className="btn sm ghost" onClick={async () => { const p = await api.ssh.readPub(k.path); await api.app.copy(p); setMsg('Публичный ключ скопирован в буфер'); }}>Pub</button>
          </div>
        ))}
      </div>
      <div className="grid3">
        <Field label="Имя нового ключа"><input className="input mono" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Комментарий"><input className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="rootpane@work" /></Field>
        <Field label="Парольная фраза"><input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
      </div>
      <div className="flex">
        <button className="btn" disabled={busy} onClick={async () => {
          setBusy(true); setMsg('');
          try { const r = await api.ssh.generateKey({ name, comment, passphrase: pass }); setMsg('Ключ создан: ' + r.path); refresh(); }
          catch (e) { setMsg(errText(e)); } finally { setBusy(false); }
        }}><Icon name="plus" size={13} />Создать ed25519</button>
        <button className="btn" onClick={async () => { const r = await api.ssh.importKey(); if (r) { setMsg('Импортирован: ' + r.path); refresh(); } }}><Icon name="upload" size={13} />Импортировать</button>
      </div>
      {msg && <div className="field-hint" style={{ marginTop: 8 }}>{msg}</div>}
    </>
  );
}
