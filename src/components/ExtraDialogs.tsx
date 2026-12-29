import React, { useMemo, useState } from 'react';
import { Modal, Field, HotkeyInput, EmojiPicker, GroupSelect } from './ui';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { Bookmark, Connection, Template } from '../types';
import { ACTIONS, currentKeys, formatSpec } from '../lib/keys';
import { allTemplateGroups } from '../lib/templates';

/* ---------------------------------- bookmark ---------------------------------- */
export function BookmarkDialog({
  initial,
  current,
  other,
  groups = [],
  onSave,
  onClose
}: {
  groups?: { id: string; name: string; parentId?: string }[];
  initial?: Bookmark | null;
  current: { kind: 'local' | 'sftp'; uri: string; connId?: string; path?: string; label: string };
  other?: { kind: 'local' | 'sftp'; uri: string; connId?: string; path?: string; label: string };
  onSave: (bm: Partial<Bookmark>) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name || current.label || '');
  const [asGroup, setAsGroup] = useState(initial?.kind === 'group');
  const [groupId, setGroupId] = useState(initial?.groupId || '');
  const [color, setColor] = useState(initial?.color || '');
  const [emoji, setEmoji] = useState((initial as any)?.emoji || '');
  const BM_COLORS = ['', '#5b9dff', '#4ee0a8', '#f5c76b', '#ff7b7b', '#c9a2ff', '#66e3d0', '#ff9ac0'];
  return (
    <Modal
      title={initial ? 'Закладка' : 'Добавить в избранное'}
      icon="star"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => onSave({
            name: name.trim(),
            kind: asGroup ? 'group' : ((initial?.kind === 'sftp' || initial?.kind === 'local') ? initial.kind : (current.kind === 'sftp' ? 'sftp' : 'local')),
            uri: initial ? initial.uri : (asGroup ? '' : current.uri),
            connId: initial ? initial.connId : (asGroup ? '' : current.connId),
            path: initial ? initial.path : (asGroup ? '' : current.path),
            groupId: groupId || '',
            color: color || '',
            emoji: emoji || '',
            panes: initial ? (initial.panes || null) : (asGroup && other ? [
              { kind: current.kind, uri: current.uri, connId: current.connId, path: current.path },
              { kind: other.kind, uri: other.uri, connId: other.connId, path: other.path }
            ] : null)
          })}>
            <Icon name="save" size={14} />Сохранить
          </button>
        </>
      }
    >
      <Field label="Название" hint="Как вы будете узнавать это место в списке">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Продакшн /var/www" />
      </Field>
      {groups.length > 0 && (
        <Field label="Группа" hint="Папка в списке избранного">
          <select className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">— без группы —</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{groupPath(groups, g.id)}</option>)}
          </select>
        </Field>
      )}
      {!initial && (
        <div className="field">
          <label>Что сохранить</label>
          <div className="segmented" style={{ width: '100%' }}>
            <button className={!asGroup ? 'active' : ''} onClick={() => setAsGroup(false)} style={{ flex: 1 }}>
              <Icon name="folder" size={13} />Текущая папка
            </button>
            <button className={asGroup ? 'active' : ''} onClick={() => setAsGroup(true)} style={{ flex: 1 }} disabled={!other}>
              <Icon name="group" size={13} />Обе панели
            </button>
          </div>
        </div>
      )}
      <Field label="Эмодзи"><EmojiPicker value={emoji} onChange={setEmoji} /></Field>
      <Field label="Цвет закладки" hint="если не задан — используется цвет группы">
        <div className="flex" style={{ flexWrap: 'wrap' }}>
          {BM_COLORS.map((c) => (
            <button key={c || 'none'} className="icon-btn" title={c || 'без цвета'} onClick={() => setColor(c)}
              style={{ width: 26, height: 26, borderRadius: 8, background: c || 'var(--card)', border: color === c ? '2px solid var(--text)' : '1px solid var(--border)' }}>
              {!c && <Icon name="x" size={11} />}
            </button>
          ))}
          <input type="color" value={color || '#5b9dff'} onChange={(e) => setColor(e.target.value)} style={{ width: 34, height: 26, background: 'transparent', border: 0, cursor: 'pointer' }} />
        </div>
      </Field>
      {!initial && (
        <div className="field">
          <label>Состав</label>
          <div className="list-box">
            <div className="lb-item"><Icon name="folder" size={13} /><span className="grow">{current.label}</span><span className="sub">{current.kind}</span></div>
            {(asGroup || initial?.kind === 'group') && other && (
              <div className="lb-item"><Icon name="folder" size={13} /><span className="grow">{other.label}</span><span className="sub">{other.kind}</span></div>
            )}
          </div>
        </div>
      )}
      {!initial && <div className="field-hint">Для SFTP сохраняется сервер и каталог — при открытии сессия поднимется автоматически.</div>}
    </Modal>
  );
}

/* ---------------------------------- sudo ---------------------------------- */
export function SudoDialog({ host, onSubmit, onClose }: { host: string; onSubmit: (password: string) => void; onClose: () => void }) {
  const [pass, setPass] = useState('');
  return (
    <Modal
      title="Режим sudo"
      icon="shieldkey"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" onClick={() => onSubmit(pass)}><Icon name="lock" size={14} />Включить sudo</button>
        </>
      }
    >
      <div className="field-hint" style={{ marginBottom: 12 }}>
        Пароль используется только для sudo-команд на сервере <b>{host}</b> и хранится в памяти до закрытия сессии.
        Операции записи, удаления и переименования пойдут через <span className="mono">sudo</span>.
      </div>
      <Field label="Пароль пользователя">
        <input className="input" type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(pass); }} />
      </Field>
    </Modal>
  );
}

/* ---------------------------------- profile templates ---------------------------------- */
export function ProfileTemplatesDialog({
  connection,
  settings,
  onClose
}: {
  connection: Connection;
  settings: any;
  onClose: () => void;
}) {
  const [templates, setTemplates] = useState<Template[]>(connection.templates || []);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const groups = allTemplateGroups(settings, templates.map((t) => t.group || ''));

  const list = templates.filter((t) => !q.trim() || (t.name + ' ' + t.command + ' ' + (t.group || '')).toLowerCase().includes(q.trim().toLowerCase()));

  const save = async (t: Template) => {
    try {
      const saved = await api.template.save(t, { connectionId: connection.id });
      setTemplates((prev) => [...prev.filter((x) => x.id !== saved.id), saved]);
      setEdit(null);
      setErr('');
    } catch (e) { setErr(errText(e)); }
  };

  return (
    <Modal
      title={'Шаблоны · ' + (connection.name || connection.host)}
      icon="sparkles"
      width={760}
      onClose={onClose}
      footer={<><span className="hint">Общие шаблоны добавляются автоматически из Настроек → Шаблоны</span><button className="btn primary" onClick={onClose}>Готово</button></>}
    >
      <div className="flex" style={{ marginBottom: 8 }}>
        <input className="input" placeholder="Поиск шаблона…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <span className="badge">{templates.length} в профиле · {(settings.templates || []).length} общих</span>
        <button className="btn primary sm" onClick={() => setEdit({ name: '', command: '', autoSend: true, hotkey: '', group: '' })}><Icon name="plus" size={13} />Добавить команду</button>
      </div>
      <div className="list-box" style={{ maxHeight: 300, marginBottom: 8 }}>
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
            <button className="icon-btn sm danger" title="Удалить шаблон" onClick={async () => {
              await api.template.remove(t.id, { connectionId: connection.id });
              setTemplates((prev) => prev.filter((x) => x.id !== t.id));
            }}><Icon name="trash" size={12} /></button>
          </div>
        ))}
      </div>
      {err && <div className="field-error">{err}</div>}
      {edit && (
        <TemplateEditDialog
          template={edit}
          groups={groups}
          onClose={() => setEdit(null)}
          onSave={(t: any) => void save(t)}
        />
      )}
    </Modal>
  );
}

/* ---------------------------------- help ---------------------------------- */
export function HelpDialog({ settings, onClose }: { settings: any; onClose: () => void }) {
  const keys = currentKeys(settings.keys);
  const groups = useMemo(() => {
    const g: Record<string, typeof ACTIONS> = {};
    for (const a of ACTIONS) { g[a.group] = g[a.group] || []; g[a.group].push(a); }
    return g;
  }, []);
  const tips = [
    ['Печать с клавиатуры', 'быстрый фильтр текущей папки, Backspace стирает'],
    ['Shift + клик / Shift + ↑↓', 'диапазон выделения'],
    ['Ctrl + клик', 'добавить/убрать файл из выделения'],
    ['Insert / Space', 'выделить и перейти вниз'],
    ['Enter', 'подтвердить любой диалог'],
    ['Двойной клик по пути', 'ручной ввод пути'],
    ['В SFTP-панели', 'cd /путь — переход, остальные команды выполняются в текущем каталоге'],
    ['Вкладки', 'Ctrl+1…9 — переключение вкладок панели; в терминале — переключение сессий'],
    ['В терминале', 'Tab — дополнение пути, F1 — подсказки команд, Shift+Tab — сменить панель']
  ];
  return (
    <Modal title="Горячие клавиши" icon="book" width={760} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Понятно</button>}>
      <div className="help-grid">
        {Object.entries(groups).map(([group, list]) => (
          <div key={group}>
            <div className="section-title" style={{ marginTop: 0 }}>{group}</div>
            {list.map((a) => (
              <div className="help-row" key={a.id}>
                <span>{a.label}</span>
                <kbd className="key">{formatSpec(keys[a.id]).replace(/\+/g, ' + ')}</kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="section-title">Приёмы</div>
      <div className="help-grid">
        {tips.map(([k, v]) => (
          <div className="help-tip" key={k}><b>{k}</b><span>{v}</span></div>
        ))}
      </div>
      <div className="field-hint" style={{ marginTop: 10 }}>Все комбинации можно изменить: Настройки → Клавиши.</div>
    </Modal>
  );
}



/** "Родитель / Дочерняя / Внучка" для выпадающих списков групп. */
function groupPath(groups: { id: string; name: string; parentId?: string }[], id: string): string {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const parts: string[] = [];
  let cur = byId.get(id);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    parts.unshift(cur.name);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return parts.join(' / ');
}

const GROUP_COLORS = ['', '#5b9dff', '#4ee0a8', '#f5c76b', '#ff7b7b', '#c9a2ff', '#66e3d0', '#ff9ac0'];

export function GroupDialog({ onSave, onClose, initial, scope = 'conn', parentId = '', groups = [] }: {
  onSave: (name: string, color?: string, parentId?: string, emoji?: string) => void;
  onClose: () => void;
  initial?: { id?: string; name?: string; color?: string; parentId?: string; emoji?: string };
  scope?: 'bm' | 'conn';
  parentId?: string;
  groups?: { id: string; name: string; parentId?: string }[];
}) {
  const [name, setName] = useState(initial?.name || '');
  const [color, setColor] = useState(initial?.color || '');
  const [parent, setParent] = useState(initial?.parentId || parentId || '');
  const [emoji, setEmoji] = useState((initial as any)?.emoji || '');
  const save = () => { if (name.trim()) onSave(name.trim(), color, scope === 'bm' ? parent : undefined, emoji); };
  // нельзя выбрать саму группу или её потомка родителем
  const descendants = new Set<string>([initial?.id || '']);
  if (initial?.id) {
    let grew = true;
    while (grew) {
      grew = false;
      for (const g of groups) if (g.parentId && descendants.has(g.parentId) && !descendants.has(g.id)) { descendants.add(g.id); grew = true; }
    }
  }
  return (
    <Modal
      title={initial?.id ? 'Изменить группу' : (scope === 'bm' ? 'Новая группа избранного' : 'Новая группа SSH/SFTP')}
      icon="group"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim()} onClick={save}>
            <Icon name={initial?.id ? 'save' : 'plus'} size={14} />{initial?.id ? 'Сохранить' : 'Создать'}
          </button>
        </>
      }
    >
      <Field label="Название группы" hint="например: Магазины, Серверы, Клиенты">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder="Магазины" />
      </Field>
      {scope === 'bm' && (
        <Field label="Родительская группа" hint="пусто — группа верхнего уровня; вложенность любая">
          <select className="input" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">— верхний уровень —</option>
            {groups.filter((g) => !descendants.has(g.id)).map((g) => <option key={g.id} value={g.id}>{groupPath(groups, g.id)}</option>)}
          </select>
        </Field>
      )}
      <Field label="Эмодзи группы"><EmojiPicker value={emoji} onChange={setEmoji} /></Field>
      <Field label="Цвет группы" hint="наследуется закладками и подключениями без своего цвета">
        <div className="flex" style={{ flexWrap: 'wrap' }}>
          {GROUP_COLORS.map((c) => (
            <button
              key={c || 'none'}
              className="icon-btn"
              title={c || 'без цвета'}
              onClick={() => setColor(c)}
              style={{ width: 26, height: 26, borderRadius: 8, background: c || 'var(--card)', border: color === c ? '2px solid var(--text)' : '1px solid var(--border)' }}
            >{!c && <Icon name="x" size={11} />}</button>
          ))}
          <input type="color" value={color || '#5b9dff'} onChange={(e) => setColor(e.target.value)} style={{ width: 34, height: 26, background: 'transparent', border: 0, cursor: 'pointer' }} title="Свой цвет" />
        </div>
      </Field>
    </Modal>
  );

}

/* ------------------------- quick command editor ------------------------- */
export function TemplateEditDialog({
  template,
  groups = [],
  onSave,
  onClose
}: {
  template: any;
  groups?: string[];
  onSave: (t: any) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(template.name || '');
  const [command, setCommand] = useState(template.command || '');
  const [group, setGroup] = useState(template.group || '');
  const [hotkey, setHotkey] = useState(template.hotkey || '');
  const [autoSend, setAutoSend] = useState(template.autoSend !== false);
  const [emoji, setEmoji] = useState(template.emoji || '');
  const isNew = !template.id;
  return (
    <Modal
      title={isNew ? 'Новая команда' : 'Редактировать команду'}
      icon={isNew ? 'plus' : 'terminal'}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!command.trim()} onClick={() => onSave({
          ...template,
          id: template.id || 't_' + Date.now().toString(36),
          name: name.trim() || command.trim().slice(0, 30),
          command: command.trim(),
          group: (group || '').trim(),
          hotkey,
          autoSend,
          emoji
        })}>
          <Icon name="save" size={14} />{isNew ? 'Добавить' : 'Сохранить'}
        </button>
      </>}
    >
      <Field label="Название" hint="Короткое имя для списка шаблонов">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Логи Laravel" />
      </Field>
      <Field label="Команда">
        <input className="input mono" value={command} onChange={(e) => setCommand(e.target.value)} placeholder="tail -n 100 storage/logs/laravel.log" />
      </Field>
      <Field label="Режим выполнения">
        <select className="input" value={autoSend ? 'auto' : 'insert'} onChange={(e) => setAutoSend(e.target.value === 'auto')}>
          <option value="auto">Автоотправка — выполнить сразу</option>
          <option value="insert">Вставить в строку — только подставить текст</option>
        </select>
      </Field>
      <div className="grid2">
        <Field label="Группа" hint="Общий список групп для всех шаблонов">
          <GroupSelect value={group} onChange={setGroup} groups={groups} />
        </Field>
        <Field label="Хоткей (в фокусе терминала)">
          <HotkeyInput value={hotkey} onChange={setHotkey} />
        </Field>
      </div>
      <Field label="Эмодзи"><EmojiPicker value={emoji} onChange={setEmoji} /></Field>
    </Modal>
  );
}

/* ------------------------- конфликт имён при копировании ------------------------- */
export function ConflictDialog({
  mode,
  onApply,
  onClose
}: {
  mode: 'copy' | 'move';
  onApply: (policy: 'overwrite' | 'skip' | 'rename', remember: boolean) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<'overwrite' | 'skip' | 'rename'>('overwrite');
  return (
    <Modal
      title="Конфликты имён"
      icon="warning"
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn" onClick={() => onApply(choice, true)} title="Применить это действие ко всем конфликтам до конца сессии">
          <Icon name="check" size={14} />Запомнить действие на эту сессию
        </button>
        <button className="btn primary" onClick={() => onApply(choice, false)}>
          <Icon name={mode === 'copy' ? 'copy' : 'move'} size={14} />Применить
        </button>
      </>}
    >
      <div style={{ marginBottom: 12, color: 'var(--text-soft)' }}>
        Некоторые файлы уже существуют в папке назначения. Выберите действие для всех конфликтов.
      </div>
      <Field label="Действие при совпадении имён">
        <select className="input" value={choice} onChange={(e) => setChoice(e.target.value as any)}>
          <option value="overwrite">Перезаписать существующие файлы</option>
          <option value="skip">Пропустить существующие файлы</option>
          <option value="rename">Переименовать новые файлы</option>
        </select>
      </Field>
      <div className="field-hint" style={{ marginTop: 8 }}>
        Кнопка «Запомнить действие на эту сессию» применит выбранное действие и больше не будет спрашивать о конфликтах до закрытия приложения.
      </div>
    </Modal>
  );
}

/* ------------------------- избранный путь подключения ------------------------- */
export function FavoritePathDialog({
  connection,
  initialPath,
  initialName,
  onSave,
  onClose
}: {
  connection: Connection;
  initialPath?: string;
  initialName?: string;
  onSave: (name: string, path: string) => void;
  onClose: () => void;
}) {
  const baseName = (p: string) => p.replace(/\/+$/, '').split('/').filter(Boolean).pop() || '/';
  const [path, setPath] = useState(initialPath || connection.defaultPath || '/');
  const [name, setName] = useState(initialName || baseName(initialPath || connection.defaultPath || '/'));
  const cleanPath = path.trim().startsWith('/') ? path.trim() : (path.trim().startsWith('~') ? path.trim() : '/' + path.trim());
  return (
    <Modal
      title={'Избранный путь · ' + (connection.name || connection.host)}
      icon="star"
      width={560}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!cleanPath || cleanPath === '/' && !path.trim()} onClick={() => onSave(name.trim() || baseName(cleanPath), cleanPath)}>
          <Icon name="save" size={14} />Сохранить путь
        </button>
      </>}
    >
      <div className="field-hint" style={{ marginBottom: 12 }}>
        Путь появится в левой панели под подключением. Его можно открыть в файловом менеджере или сразу в терминале.
      </div>
      <Field label="Название" hint="как вы будете узнавать это место">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={baseName(cleanPath)} />
      </Field>
      <Field label="Путь на сервере" hint="например: /var/www/project/storage/logs">
        <input className="input mono" value={path} onChange={(e) => { setPath(e.target.value); if (!name.trim()) setName(baseName(e.target.value)); }} placeholder="/var/www/project" />
      </Field>
    </Modal>
  );
}

/* ------------------------- выбор SSH-подключения из шапки ------------------------- */
export function SshChooserDialog({
  connections,
  shellName = 'Терминал',
  onPick,
  onNewProfile,
  onLocal,
  onClose
}: {
  connections: Connection[];
  shellName?: string;
  onPick: (c: Connection) => void;
  onNewProfile: () => void;
  onLocal: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title="Выбор подключения"
      icon="terminal"
      width={560}
      onClose={onClose}
      footer={<><span className="hint">Откроется новая SSH-сессия</span><button className="btn" onClick={onClose}>Отмена</button></>}
    >
      <div className="ssh-pick-list">
        {connections.map((c) => (
          <button key={c.id} className="ssh-pick-item" onClick={() => onPick(c)} title={`${c.user}@${c.host}:${c.port}`}>
            <span className="ico" style={{ color: c.color || 'var(--accent)' }}><Icon name="server" size={16} /></span>
            <span className="grow"><b>{c.name || c.host}</b><small>{c.user}@{c.host}:{c.port}</small></span>
            <Icon name="chevron-right" size={14} />
          </button>
        ))}
        {connections.length === 0 && <div className="side-empty">Профилей SSH пока нет — добавьте новый.</div>}
        <div className="ctx-sep" />
        <button className="ssh-pick-item" onClick={onLocal}>
          <span className="ico"><Icon name="terminal" size={16} /></span>
          <span className="grow"><b>{shellName} (локально)</b><small>системная оболочка</small></span>
          <Icon name="chevron-right" size={14} />
        </button>
        <button className="ssh-pick-item" onClick={onNewProfile}>
          <span className="ico"><Icon name="plus" size={16} /></span>
          <span className="grow"><b>Новый профиль подключения…</b><small>SSH / SFTP</small></span>
          <Icon name="chevron-right" size={14} />
        </button>
      </div>
    </Modal>
  );
}

/* ------------------------- вставка файлов из буфера ------------------------- */
export function PasteFilesDialog({
  files,
  destLabel,
  onConfirm,
  onClose
}: {
  files: string[];
  destLabel: string;
  onConfirm: (policy: 'rename' | 'replace' | 'skip') => void;
  onClose: () => void;
}) {
  const [policy, setPolicy] = useState<'rename' | 'replace' | 'skip'>('rename');
  const names = files.map((f) => String(f).split(/[\\/]/).filter(Boolean).pop() || f);
  return (
    <Modal
      title="Вставить файлы из буфера обмена"
      icon="copy"
      width={620}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" onClick={() => onConfirm(policy)}><Icon name="check" size={13} />Вставить ({files.length})</button>
      </>}
    >
      <Field label="Папка назначения">
        <div className="code-box" style={{ wordBreak: 'break-all' }}>{destLabel}</div>
      </Field>
      <Field label={`Файлы и папки из буфера (${files.length})`}>
        <div className="list-box" style={{ maxHeight: 220 }}>
          {files.map((f, i) => (
            <div className="lb-item" key={f + i}>
              <Icon name="file" size={13} />
              <span className="grow" title={f}>{names[i]}</span>
              <span className="sub" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{f}</span>
            </div>
          ))}
        </div>
      </Field>
      <Field label="Если файл с таким именем уже есть">
        <select className="input" value={policy} onChange={(e) => setPolicy(e.target.value as any)}>
          <option value="rename">Переименовать новый файл (добавить номер)</option>
          <option value="replace">Заменить существующий</option>
          <option value="skip">Пропустить</option>
        </select>
      </Field>
    </Modal>
  );
}

/* ------------------------- пароль архива ------------------------- */
export function ArchivePasswordDialog({
  name,
  onSubmit,
  onClose
}: {
  name: string;
  onSubmit: (password: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (!pass || busy) return;
    setBusy(true); setErr('');
    try {
      const e = await onSubmit(pass);
      if (e) setErr(e);
    } catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal
      title="Пароль архива"
      icon="lock"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" data-hotkey="arcpass.confirm" disabled={!pass || busy} onClick={submit}>
            {busy ? <div className="spinner" /> : <Icon name="lock" size={13} />}Открыть
          </button>
        </>
      }
    >
      <Field label="Введите пароль" hint={name ? `Архив «${name}» защищён паролем` : 'Архив защищён паролем'}>
        <input className="input" type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} placeholder="пароль архива" />
      </Field>
      {err && <div className="field-hint" style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
