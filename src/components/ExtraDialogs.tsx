import React, { useMemo, useState } from 'react';
import { Modal, Field, HotkeyInput, EmojiPicker } from './ui';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { Bookmark, Connection, Template } from '../types';
import { ACTIONS, currentKeys, formatSpec } from '../lib/keys';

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
  const [draft, setDraft] = useState<{ id?: string; name: string; command: string; autoSend: boolean; hotkey?: string; group?: string }>({ name: '', command: '', autoSend: true, hotkey: '', group: '' });
  const [err, setErr] = useState('');

  const list = templates.filter((t) => !q.trim() || (t.name + ' ' + t.command).toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    if (!draft.command.trim()) return;
    try {
      const t: Template = { id: draft.id || 't_' + Date.now().toString(36), name: draft.name.trim() || draft.command.slice(0, 30), command: draft.command.trim(), autoSend: draft.autoSend, hotkey: draft.hotkey || '', group: (draft.group || '').trim() };
      const saved = await api.template.save(t, { connectionId: connection.id });
      setTemplates((prev) => [...prev.filter((x) => x.id !== saved.id), saved]);
      setDraft({ name: '', command: '', autoSend: true, hotkey: '', group: '' });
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
      </div>
      <div className="list-box" style={{ maxHeight: 260, marginBottom: 12 }}>
        {list.length === 0 && <div className="lb-item"><span className="sub">Шаблонов нет</span></div>}
        {list.map((t) => (
          <div className="lb-item" key={t.id}>
            <span className={'tpl-mode ' + (t.autoSend !== false ? 'auto' : 'insert')}><Icon name={t.autoSend !== false ? 'play' : 'edit'} size={10} /></span>
            <span className="grow"><b style={{ fontWeight: 550 }}>{t.name}</b><span className="sub" style={{ marginLeft: 8 }}>{t.command}</span></span>
            <button className="icon-btn sm" onClick={() => setDraft({ id: t.id, name: t.name, command: t.command, autoSend: t.autoSend !== false, hotkey: t.hotkey || '', group: t.group || '' })}><Icon name="edit" size={12} /></button>
            <button className="icon-btn sm danger" onClick={async () => {
              await api.template.remove(t.id, { connectionId: connection.id });
              setTemplates((prev) => prev.filter((x) => x.id !== t.id));
            }}><Icon name="trash" size={12} /></button>
          </div>
        ))}
      </div>
      <div className="grid3">
        <Field label="Название"><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Миграции" /></Field>
        <Field label="Команда"><input className="input mono" value={draft.command} onChange={(e) => setDraft({ ...draft, command: e.target.value })} placeholder="php artisan migrate --force" /></Field>
        <Field label="Режим">
          <select className="input" value={draft.autoSend ? 'auto' : 'insert'} onChange={(e) => setDraft({ ...draft, autoSend: e.target.value === 'auto' })}>
            <option value="auto">Автоотправка</option>
            <option value="insert">Вставить в строку</option>
          </select>
        </Field>
        <Field label="Хоткей (в фокусе терминала)">
          <HotkeyInput value={draft.hotkey} onChange={(v) => setDraft({ ...draft, hotkey: v })} />
        </Field>
        <Field label="Группа">
          <input className="input" value={draft.group || ''} onChange={(e) => setDraft({ ...draft, group: e.target.value })} placeholder="например: Laravel" />
        </Field>
      </div>
      {err && <div className="field-error">{err}</div>}
      <div className="flex">
        <button className="btn primary" onClick={save}><Icon name={draft.id ? 'save' : 'plus'} size={13} />{draft.id ? 'Сохранить' : 'Добавить'}</button>
        {draft.id && <button className="btn" onClick={() => setDraft({ name: '', command: '', autoSend: true })}>Отмена</button>}
      </div>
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
  return (
    <Modal
      title="Редактировать команду"
      icon="terminal"
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!command.trim()} onClick={() => onSave({ ...template, name: name.trim() || command.slice(0, 30), command: command.trim(), group: group.trim(), hotkey, autoSend, emoji })}>
          <Icon name="save" size={14} />Сохранить
        </button>
      </>}
    >
      <Field label="Название"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Эмодзи"><EmojiPicker value={emoji} onChange={setEmoji} /></Field>
      <Field label="Команда"><input className="input mono" value={command} onChange={(e) => setCommand(e.target.value)} /></Field>
      <div className="grid2">
        <Field label="Группа" hint="можно выбрать существующую или ввести новую">
          <input className="input" list="tpl-groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Без группы" />
          <datalist id="tpl-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </Field>
        <Field label="Хоткей"><input className="input mono" value={hotkey} onChange={(e) => setHotkey(e.target.value)} placeholder="Ctrl+Alt+1" /></Field>
      </div>
      <label className="checkbox"><input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} />Выполнять сразу (иначе только вставить)</label>
    </Modal>
  );
}
