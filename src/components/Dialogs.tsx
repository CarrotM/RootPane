import React, { useEffect, useState } from 'react';
import { Modal, Field } from './ui';
import { Icon } from '../lib/icons';
import { api, errText } from '../api';
import { Connection, Entry, Settings } from '../types';
import { fmtSize } from '../lib/format';
import { formatSpec } from '../lib/keys';
import { TemplateEditDialog } from './ExtraDialogs';

/* ---------------------------------- transfer ---------------------------------- */
export function TransferDialog({
  mode,
  items,
  destUri,
  initialName,
  onConfirm,
  onClose
}: {
  mode: 'copy' | 'move';
  items: Entry[];
  destUri: string;
  initialName?: string;
  onConfirm: (destUri: string, policy: string, name?: string) => void;
  onClose: () => void;
}) {
  const [dest, setDest] = useState(destUri);
  const [policy, setPolicy] = useState('ask');
  const single = items.length === 1;
  const [name, setName] = useState(initialName || (single ? items[0].name : ''));
  const badName = single && (/[\/]/.test(name) || !name.trim());
  const total = items.reduce((a, b) => a + (b.isDir ? 0 : b.size), 0);
  return (
    <Modal
      title={mode === 'copy' ? 'Копирование' : 'Перемещение'}
      icon={mode === 'copy' ? 'copy' : 'move'}
      onClose={onClose}
      footer={
        <>
          <span className="hint">{items.length} объектов · {fmtSize(total)}</span>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={badName} onClick={() => onConfirm(dest, policy, single ? name.trim() : undefined)}>
            <Icon name={mode === 'copy' ? 'copy' : 'move'} size={14} />
            {mode === 'copy' ? 'Копировать' : 'Переместить'}
          </button>
        </>
      }
    >
      <Field label="Назначение">
        <input className="input mono" value={dest} onChange={(e) => setDest(e.target.value)} autoFocus />
      </Field>
      {single && (
        <Field label={items[0].isDir ? 'Имя папки в назначении' : 'Имя файла в назначении'} hint="можно изменить при копировании/перемещении">
          <input className="input mono" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      )}
      {badName && <div className="field-error">Имя не должно быть пустым и не может содержать «/» или «\»</div>}
      <Field label="При совпадении имён">
        <select className="input" value={policy} onChange={(e) => setPolicy(e.target.value)}>
          <option value="ask">Спросить для каждого конфликта</option>
          <option value="overwrite">Перезаписать</option>
          <option value="skip">Пропустить существующие</option>
          <option value="rename">Переименовать копию</option>
        </select>
      </Field>
      <div className="section-title">Что будет {mode === 'copy' ? 'скопировано' : 'перемещено'}</div>
      <div className="list-box" style={{ maxHeight: 160 }}>
        {items.slice(0, 100).map((i) => (
          <div className="lb-item" key={i.uri}>
            <Icon name={i.isDir ? 'folder' : 'file'} size={13} />
            <span className="grow">{i.name}</span>
            <span className="sub">{i.isDir ? 'папка' : fmtSize(i.size)}</span>
          </div>
        ))}
        {items.length > 100 && <div className="lb-item"><span className="sub">…и ещё {items.length - 100}</span></div>}
      </div>
    </Modal>
  );
}

/* ---------------------------------- mkdir ---------------------------------- */
export function MkdirDialog({ onConfirm, onClose }: { onConfirm: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Modal
      title="Новая папка"
      icon="folder"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => onConfirm(name.trim())}>Создать</button>
        </>
      }
    >
      <Field label="Имя папки">
        <input
          className="input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onConfirm(name.trim()); }}
          placeholder="например, new-project"
        />
      </Field>
    </Modal>
  );
}

/* ---------------------------------- new file ---------------------------------- */
export function NewFileDialog({ onConfirm, onClose }: { onConfirm: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Modal
      title="Новый файл"
      icon="file"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => onConfirm(name.trim())}>Создать и открыть</button>
        </>
      }
    >
      <Field label="Имя файла" hint="Файл будет создан в текущей папке и открыт в редакторе">
        <input
          className="input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onConfirm(name.trim()); }}
          placeholder="notes.txt"
        />
      </Field>
    </Modal>
  );
}

/* ---------------------------------- rename ---------------------------------- */
export function RenameDialog({ current, onConfirm, onClose }: { current: string; onConfirm: (name: string) => void; onClose: () => void }) {
  const dot = current.lastIndexOf('.');
  const base = dot > 0 ? current.slice(0, dot) : current;
  const ext = dot > 0 ? current.slice(dot) : '';
  const [name, setName] = useState(current);
  const ref = React.useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const end = base.length;
    el.setSelectionRange(0, end);
  }, [base]);
  return (
    <Modal
      title="Переименование"
      icon="edit"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim() || name === current} onClick={() => onConfirm(name.trim())}>Переименовать</button>
        </>
      }
    >
      <Field label="Новое имя" hint={'Расширение: ' + (ext || '—')}>
        <input
          ref={ref}
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim() && name !== current) onConfirm(name.trim()); }}
        />
      </Field>
    </Modal>
  );
}

/* ---------------------------------- delete ---------------------------------- */
export function DeleteDialog({ items, useTrash, onConfirm, onClose }: { items: Entry[]; useTrash: boolean; onConfirm: (trash: boolean, remember?: boolean) => void; onClose: () => void }) {
  const [trash, setTrash] = useState(useTrash);
  const total = items.reduce((a, b) => a + (b.isDir ? 0 : b.size), 0);
  return (
    <Modal
      title="Удаление"
      icon="trash"
      onClose={onClose}
      footer={
        <>
          <span className="hint">{items.length} объектов · {fmtSize(total)}</span>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn" onClick={() => onConfirm(trash, true)} title="Больше не спрашивать при удалении до конца сессии">
            <Icon name="check" size={14} />Запомнить действие на эту сессию
          </button>
          <button className="btn danger" data-modal-primary onClick={() => onConfirm(trash, false)}><Icon name="trash" size={14} />Удалить</button>
        </>
      }
    >
      <div style={{ marginBottom: 12, color: 'var(--text-soft)' }}>
        Удалить {items.length === 1 ? 'объект' : 'объекты'} без возможности восстановления?
      </div>
      <div className="list-box" style={{ maxHeight: 180 }}>
        {items.slice(0, 100).map((i) => (
          <div className="lb-item" key={i.uri}>
            <Icon name={i.isDir ? 'folder' : 'file'} size={13} />
            <span className="grow">{i.name}</span>
            <span className="sub">{i.isDir ? 'папка' : fmtSize(i.size)}</span>
          </div>
        ))}
      </div>
      <label className="checkbox" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={trash} onChange={(e) => setTrash(e.target.checked)} />
        Переместить в корзину (если поддерживается)
      </label>
    </Modal>
  );
}

/* ---------------------------------- archive create ---------------------------------- */
export function ArchiveDialog({
  items,
  targetDir,
  onConfirm,
  onClose
}: {
  items: Entry[];
  targetDir: string;
  onConfirm: (o: { name: string; format: string; password: string; level: number }) => void;
  onClose: () => void;
}) {
  const base = items.length === 1 ? items[0].name.replace(/\.[^.]+$/, '') : 'archive';
  const [name, setName] = useState(base);
  const [format, setFormat] = useState('7z');
  const [password, setPassword] = useState('');
  const [level, setLevel] = useState(5);
  return (
    <Modal
      title="Создать архив"
      icon="archive"
      onClose={onClose}
      footer={
        <>
          <span className="hint">{items.length} объектов → {targetDir}</span>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => onConfirm({ name: name.trim(), format, password, level })}>
            <Icon name="archive" size={14} />Создать
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Имя архива (без расширения)">
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Формат">
          <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="7z">7z</option>
            <option value="zip">zip</option>
            <option value="tar">tar</option>
            <option value="tar.gz">tar.gz</option>
            <option value="tar.bz2">tar.bz2</option>
            <option value="gz">gz (один файл)</option>
          </select>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Пароль (необязательно)">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="без шифрования" />
        </Field>
        <Field label={`Уровень сжатия: ${level}`}>
          <input type="range" min={0} max={9} value={level} onChange={(e) => setLevel(Number(e.target.value))} style={{ width: '100%' }} />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------------------------------- extract ---------------------------------- */
export function ExtractDialog({
  archiveUri,
  entries,
  defaultDest,
  onConfirm,
  onClose
}: {
  archiveUri: string;
  entries: string[];
  defaultDest: string;
  onConfirm: (destUri: string, password: string) => void;
  onClose: () => void;
}) {
  const [dest, setDest] = useState(defaultDest);
  const [password, setPassword] = useState('');
  return (
    <Modal
      title="Распаковать"
      icon="archive"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" onClick={() => onConfirm(dest, password)}><Icon name="download" size={14} />Распаковать</button>
        </>
      }
    >
      <Field label="Куда распаковать" hint="Можно указать локальную папку или активную SFTP-папку">
        <input className="input mono" autoFocus value={dest} onChange={(e) => setDest(e.target.value)} />
      </Field>
      <Field label="Пароль архива" hint="Оставьте пустым, если архив без пароля">
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="field-hint">
        {entries.length ? `Будет распаковано объектов: ${entries.length}` : 'Будет распаковано всё содержимое архива'}
      </div>
    </Modal>
  );
}

/* ---------------------------------- network drives ---------------------------------- */
export function NetworkDialog({ onChanged, onClose }: { onChanged: () => void; onClose: () => void }) {
  const [list, setList] = useState<{ network: any[]; disks: any[] }>({ network: [], disks: [] });
  const [unc, setUnc] = useState('');
  const [letter, setLetter] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [persistent, setPersistent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const refresh = async () => {
    try { setList(await api.net.list()); } catch (e) { setMsg({ type: 'err', text: errText(e) }); }
  };
  useEffect(() => { refresh(); }, []);

  const letters = 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((l) => !list.network.some((n) => n.letter === l) && !list.disks.some((d) => d.letter === l));

  const doMap = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.net.map({ unc, letter, user, password, persistent });
      if (!r.ok) setMsg({ type: 'err', text: r.error });
      else {
        setMsg({ type: 'ok', text: 'Диск подключён' });
        setUnc(''); setUser(''); setPassword('');
        await refresh();
        onChanged();
      }
    } catch (e) {
      setMsg({ type: 'err', text: errText(e) });
    } finally { setBusy(false); }
  };

  return (
    <Modal
      title="Сетевые диски"
      icon="network"
      width={760}
      onClose={onClose}
      footer={<button className="btn" onClick={onClose}>Закрыть</button>}
    >
      <div className="section-title">Подключённые</div>
      {list.network.length === 0 && <div className="field-hint">Нет подключённых сетевых дисков.</div>}
      <div className="list-box" style={{ marginBottom: 14 }}>
        {list.network.map((n) => (
          <div className="lb-item" key={n.unc}>
            <Icon name="network" size={14} style={{ color: 'var(--ok)' }} />
            <span className="grow">{n.unc}</span>
            <span className="sub">{n.letter}:</span>
            <button
              className="btn sm ghost"
              onClick={async () => {
                const r = await api.net.unmap(n.letter);
                if (!r.ok) setMsg({ type: 'err', text: r.error });
                await refresh();
                onChanged();
              }}
            >
              Отключить
            </button>
          </div>
        ))}
      </div>

      <div className="section-title">Новое подключение (SMB / Windows share)</div>
      <div className="grid2">
        <Field label="Сетевой путь" hint="\\server\share или \\IP\папка">
          <input className="input mono" value={unc} onChange={(e) => setUnc(e.target.value)} placeholder="\\192.168.1.10\share" autoFocus />
        </Field>
        <Field label="Буква диска (необязательно)">
          <select className="input" value={letter} onChange={(e) => setLetter(e.target.value)}>
            <option value="">Без буквы (только UNC-путь)</option>
            {letters.map((l) => <option key={l} value={l}>{l}:</option>)}
          </select>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Пользователь (DOMAIN\user или user)">
          <input className="input" value={user} onChange={(e) => setUser(e.target.value)} placeholder="оставьте пустым для текущего" />
        </Field>
        <Field label="Пароль">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={persistent} onChange={(e) => setPersistent(e.target.checked)} />
        Восстанавливать подключение при входе в Windows
      </label>
      {msg && (
        <div style={{ marginTop: 10, color: msg.type === 'ok' ? 'var(--ok)' : 'var(--danger)', fontSize: 12, whiteSpace: 'pre-wrap' }}>{msg.text}</div>
      )}
      <div className="flex" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={doMap} disabled={busy || !unc.trim()}>
          {busy ? <div className="spinner" /> : <Icon name="plug" size={14} />}Подключить
        </button>
        <button className="btn" onClick={refresh}>Обновить</button>
      </div>
    </Modal>
  );
}

/* ---------------------------------- connection profile ---------------------------------- */
export function ConnectionDialog({
  initial,
  onSave,
  onDelete,
  onOpenSftp,
  onOpenTerminal,
  onClose,
  groups = [],
  templateGroups = []
}: {
  groups?: { id: string; name: string }[];
  templateGroups?: string[];
  initial?: Connection | null;
  onSave: (c: Connection) => Promise<void>;
  onDelete?: (id: string) => void;
  onOpenSftp?: (c: Connection) => void;
  onOpenTerminal?: (c: Connection) => void;
  onClose: () => void;
}) {
  const [c, setC] = useState<Connection>(
    initial || {
      id: '',
      name: '',
      host: '',
      port: 22,
      user: '',
      auth: 'password',
      keyPath: '',
      templates: [{ id: 't1', name: 'Список файлов', command: 'ls -la' }],
      defaultPath: ''
    }
  );
  const [keys, setKeys] = useState<any[]>([]);
  const [aliases, setAliases] = useState<any[]>([]);
  const [configPath, setConfigPath] = useState('');
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; text?: string }>({ state: 'idle' });
  const [saving, setSaving] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [tplEdit, setTplEdit] = useState<any | null>(null);

  useEffect(() => {
    api.ssh.keys().then(setKeys).catch(() => {});
    api.ssh.config().then((r: any) => { setAliases(r.hosts || []); setConfigPath(r.path || ''); }).catch(() => {});
  }, []);

  const set = (patch: Partial<Connection>) => setC((prev) => ({ ...prev, ...patch }));

  const applyAlias = (alias: string) => {
    const rec = aliases.find((a) => a.alias === alias);
    if (!rec) { set({ configAlias: '' }); return; }
    set({
      configAlias: alias,
      name: c.name || alias,
      host: rec.host || alias,
      port: rec.port || 22,
      user: rec.user || c.user,
      keyPath: rec.keyPath || c.keyPath,
      defaultPath: c.defaultPath
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await onSave(c);
      onClose();
    } catch (e) {
      setTest({ state: 'err', text: errText(e) });
    } finally { setSaving(false); }
  };

  const runTest = async () => {
    setTest({ state: 'busy' });
    try {
      await api.conn.test(c);
      setTest({ state: 'ok', text: 'Подключение успешно' });
    } catch (e) {
      const msg = errText(e);
      if (/отмен/i.test(msg)) setTest({ state: 'idle', text: 'Проверка отменена' });
      else setTest({ state: 'err', text: msg });
    }
  };

  const installKey = async () => {
    if (!c.keyPath) { setTest({ state: 'err', text: 'Сначала выберите ключ' }); return; }
    try {
      const pub = await api.ssh.readPub(c.keyPath);
      const saved = await api.conn.save(c);
      setC(saved);
      await api.ssh.installKey({ connectionId: saved.id, pubKey: pub });
      setTest({ state: 'ok', text: 'Публичный ключ добавлен в ~/.ssh/authorized_keys' });
    } catch (e) {
      setTest({ state: 'err', text: errText(e) });
    }
  };

  return (
    <Modal
      title={initial ? 'Профиль подключения' : 'Новый профиль подключения'}
      icon="server"
      width={720}
      onClose={onClose}
      footer={
        <>
          {initial && onDelete && (
            <button className="btn danger" style={{ marginRight: 'auto' }} onClick={async () => { if (confirm('Удалить профиль?')) { onDelete(initial.id); onClose(); } }}>
              <Icon name="trash" size={14} />Удалить
            </button>
          )}
          <button className="btn" onClick={runTest} disabled={test.state === 'busy'}>
            {test.state === 'busy' ? <div className="spinner" /> : <Icon name="plug" size={14} />}Проверить
          </button>
          {test.state === 'busy' && typeof (window.api.ssh as any).cancelConnect === 'function' && (
            <button className="btn" onClick={() => api.ssh.cancelConnect().catch(() => {})}>Отмена</button>
          )}
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? <div className="spinner" /> : null}<Icon name="save" size={14} />Сохранить</button>
          <button className="btn" onClick={async () => { await save(); onOpenSftp?.(c); }} disabled={!c.host || saving}>
            <Icon name="folder-open" size={14} />SFTP
          </button>
          <button className="btn" onClick={async () => { await save(); onOpenTerminal?.(c); }} disabled={!c.host || saving}>
            <Icon name="terminal" size={14} />Терминал
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Название">
          <input className="input" value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder="Production / Laravel" autoFocus />
        </Field>
        <Field label="Профиль из ~/.ssh/config" hint={configPath ? `Читается ${configPath}` : 'Файл не найден'}>
          <select className="input" value={c.configAlias || ''} onChange={(e) => applyAlias(e.target.value)}>
            <option value="">— не использовать —</option>
            {aliases.map((a) => <option key={a.alias} value={a.alias}>{a.alias} ({a.user || '?'}@{a.host})</option>)}
          </select>
        </Field>
      </div>
      <div className="grid3">
        <Field label="Хост / IP">
          <input className="input mono" value={c.host} onChange={(e) => set({ host: e.target.value })} placeholder="10.0.0.5" />
        </Field>
        <Field label="Порт">
          <input className="input mono" type="number" value={c.port} onChange={(e) => set({ port: Number(e.target.value) || 22 })} />
        </Field>
        <Field label="Пользователь">
          <input className="input mono" value={c.user} onChange={(e) => set({ user: e.target.value })} placeholder="root" />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Авторизация">
          <select className="input" value={c.auth} onChange={(e) => set({ auth: e.target.value as any })}>
            <option value="key">Приватный ключ</option>
            <option value="password">Пароль</option>
            <option value="agent">SSH-агент (Pageant / OpenSSH)</option>
          </select>
        </Field>
        <Field label="Ключ из ~/.ssh">
          <select className="input" value={c.keyPath || ''} onChange={(e) => set({ keyPath: e.target.value })}>
            <option value="">— выбрать файл —</option>
            {keys.map((k) => <option key={k.path} value={k.path}>{k.name}</option>)}
            {c.keyPath && !keys.some((k) => k.path === c.keyPath) && <option value={c.keyPath}>{c.keyPath}</option>}
          </select>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Путь к ключу (вручную)">
          <div className="row">
            <input className="input mono" value={c.keyPath || ''} onChange={(e) => set({ keyPath: e.target.value })} placeholder="C:\Users\...\.ssh\id_ed25519" />
            <button
              className="btn"
              onClick={async () => {
                const p = await api.dialog.openFile({ title: 'Выберите приватный ключ', defaultPath: 'C:\\Users\\' + (c.user || '') });
                if (p) set({ keyPath: p as string });
              }}
            >
              …
            </button>
          </div>
        </Field>
        <Field label="Пароль / парольная фраза ключа">
          <div className="row">
            <input className="input" type={showPwd ? 'text' : 'password'} value={c.auth === 'password' ? c.password || '' : c.passphrase || ''} onChange={(e) => (c.auth === 'password' ? set({ password: e.target.value }) : set({ passphrase: e.target.value }))} />
            <button className="icon-btn" onClick={() => setShowPwd(!showPwd)} title="Показать"><Icon name="eye" size={14} /></button>
          </div>
        </Field>
      </div>
      <div className="grid2">
        <Field label="Стартовая папка SFTP" hint="например, /var/www/project">
          <input className="input mono" value={c.defaultPath || ''} onChange={(e) => set({ defaultPath: e.target.value })} />
        </Field>
        <Field label="Цвет профиля" hint="Пресет или свой цвет">
          <div className="flex" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            {['#5b9dff', '#46d39a', '#f2b544', '#ff6b6b', '#c084fc', '#5eead4', '#ff9ac0', '#8a94a6'].map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => set({ color: col })}
                style={{
                  width: 24, height: 24, borderRadius: 7, background: col, border: c.color === col ? '2px solid var(--text)' : '1px solid var(--border)', cursor: 'pointer'
                }}
              />
            ))}
            <label className="conn-color-pick" title="Выбрать свой цвет">
              <input type="color" value={c.color || '#5b9dff'} onChange={(e) => set({ color: e.target.value })} />
              <span style={{ background: c.color || '#5b9dff' }} />
            </label>
            <input className="input mono" style={{ width: 82 }} value={c.color || '#5b9dff'} maxLength={7} onChange={(e) => { const v = e.target.value; if (/^#?[0-9a-fA-F]{0,6}$/.test(v)) set({ color: v.startsWith('#') ? v : '#' + v }); }} />
          </div>
        </Field>
      </div>

      <div className="grid2">
        <Field label="Пароль sudo (необязательно)" hint="Если задан, sudo включается без запроса пароля">
          <div className="row">
            <input className="input" type={showPwd ? 'text' : 'password'} value={c.sudoPassword || ''} onChange={(e) => set({ sudoPassword: e.target.value })} placeholder="хранится в профиле подключения" />
            <button className="icon-btn" onClick={() => setShowPwd(!showPwd)} title="Показать"><Icon name="eye" size={14} /></button>
          </div>
        </Field>
        <Field label="Группа" hint="например: Магазины, Серверы, Клиенты">
          <select className="input" value={c.groupId || ''} onChange={(e) => set({ groupId: e.target.value })}>
            <option value="">— без группы —</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
      </div>

      <div className="section-title">Шаблоны команд</div>
      <div className="field-hint" style={{ marginBottom: 8 }}>
        Нажмите на шаблон в терминале, чтобы сразу выполнить. Переменная <span className="mono">{'{{path}}'}</span> подставит текущий каталог.
      </div>
      <div className="list-box" style={{ maxHeight: 190, marginBottom: 8 }}>
        {(c.templates || []).length === 0 && <div className="lb-item"><span className="sub">Шаблонов пока нет</span></div>}
        {(c.templates || []).map((t, i) => (
          <div className="lb-item tpl-list-row" key={t.id || i}>
            <span className={'tpl-mode ' + ((t.autoSend !== false) ? 'auto' : 'insert')} title={t.autoSend !== false ? 'Автоотправка' : 'Вставка в строку'}>
              <Icon name={t.autoSend !== false ? 'play' : 'edit'} size={10} />
            </span>
            <span className="grow">
              <b style={{ fontWeight: 550 }}>{t.name || t.command}</b>
              {t.group && <span className="badge tpl-group-badge">{t.group}</span>}
              {t.hotkey && <span className="badge" style={{ marginLeft: 5 }}>{formatSpec(t.hotkey)}</span>}
              <span className="sub" style={{ marginLeft: 8 }}>{t.command}</span>
            </span>
            <button className="icon-btn sm" title="Изменить шаблон" onClick={() => setTplEdit({ ...t })}><Icon name="edit" size={12} /></button>
            <button className="icon-btn sm danger" title="Удалить шаблон" onClick={() => set({ templates: (c.templates || []).filter((_, j) => j !== i) })}><Icon name="x" size={12} /></button>
          </div>
        ))}
      </div>
      <button className="btn sm" onClick={() => setTplEdit({ name: '', command: '', autoSend: true, hotkey: '', group: '' })}>
        <Icon name="plus" size={12} />Добавить шаблон…
      </button>
      {tplEdit && (
        <TemplateEditDialog
          template={tplEdit}
          groups={templateGroups}
          onClose={() => setTplEdit(null)}
          onSave={(t: any) => {
            const next = [...(c.templates || [])];
            const idx = next.findIndex((x) => x.id === t.id);
            if (idx >= 0) next[idx] = t; else next.push({ ...t, id: t.id || 't' + Date.now().toString(36) });
            set({ templates: next });
            setTplEdit(null);
          }}
        />
      )}
      <div style={{ marginTop: 10 }}>
        <button className="btn sm ghost" onClick={installKey} title="Скопировать публичный ключ на сервер (нужен пароль)">
          <Icon name="key" size={12} />Установить ключ на сервер
        </button>
      </div>

      {test.state !== 'idle' && (
        <div
          style={{
            marginTop: 12, padding: '8px 10px', borderRadius: 8, fontSize: 12, whiteSpace: 'pre-wrap',
            background: test.state === 'ok' ? 'color-mix(in srgb, var(--ok) 12%, transparent)' : test.state === 'err' ? 'var(--danger-soft)' : 'var(--panel-2)',
            color: test.state === 'ok' ? 'var(--ok)' : test.state === 'err' ? 'var(--danger)' : 'var(--muted)'
          }}
        >
          {test.state === 'busy' ? 'Проверка подключения…' : test.text}
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------- ssh config import ---------------------------------- */
export function SshConfigDialog({ onImport, onClose }: { onImport: (hosts: any[]) => Promise<void>; onClose: () => void }) {
  const [hosts, setHosts] = useState<any[]>([]);
  const [path, setPath] = useState('');
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.ssh.config().then((r: any) => {
      setHosts(r.hosts || []);
      setPath(r.path);
      if (r.error) setErr(r.error);
      setSel(new Set((r.hosts || []).map((h: any) => h.alias)));
    }).catch((e: any) => setErr(errText(e)));
  }, []);

  return (
    <Modal
      title="Импорт из ~/.ssh/config"
      icon="ssh"
      width={700}
      onClose={onClose}
      footer={
        <>
          <span className="hint">{path}</span>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button
            className="btn primary"
            disabled={busy || sel.size === 0}
            onClick={async () => {
              setBusy(true);
              try { await onImport(hosts.filter((h) => sel.has(h.alias))); onClose(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
            }}
          >
            Импортировать ({sel.size})
          </button>
        </>
      }
    >
      {err && <div className="field-error" style={{ marginBottom: 10 }}>{err}</div>}
      {!err && hosts.length === 0 && <div className="field-hint">В файле не найдено ни одного Host.</div>}
      <div className="list-box" style={{ maxHeight: 400 }}>
        {hosts.map((h) => (
          <div className="lb-item" key={h.alias}>
            <input
              type="checkbox"
              checked={sel.has(h.alias)}
              onChange={(e) => {
                const n = new Set(sel);
                e.target.checked ? n.add(h.alias) : n.delete(h.alias);
                setSel(n);
              }}
            />
            <Icon name="server" size={13} />
            <span className="grow">{h.alias}</span>
            <span className="sub">{h.user}@{h.host}:{h.port}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ---------------------------------- search ---------------------------------- */
export function SearchDialog({ root, onOpen, onClose }: { root: string; onOpen: (r: any) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [err, setErr] = useState('');
  const [scanned, setScanned] = useState(0);

  const run = async () => {
    if (!q.trim()) return;
    setBusy(true); setErr(''); setRes([]);
    try {
      const r = await api.fs.search(root, q.trim(), { hidden: true });
      setRes(r.results || []);
      setTruncated(!!r.truncated);
      setScanned(r.scanned || 0);
    } catch (e) {
      setErr(errText(e));
    } finally { setBusy(false); }
  };

  return (
    <Modal
      title="Поиск файлов"
      icon="search"
      width={720}
      onClose={onClose}
      footer={
        <>
          <span className="hint">{busy ? 'Поиск…' : `${res.length} результатов · просканировано ${scanned}`}</span>
          <button className="btn" onClick={onClose}>Закрыть</button>
          <button className="btn primary" onClick={run} disabled={busy || !q.trim()}>Найти</button>
        </>
      }
    >
      <div className="flex" style={{ marginBottom: 12 }}>
        <input className="input mono" autoFocus value={root} readOnly style={{ flex: '0 0 40%' }} />
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="часть имени файла…" />
      </div>
      {err && <div className="list-error">{err}</div>}
      {truncated && <div className="field-hint">Показаны первые {res.length} результатов.</div>}
      <div className="list-box" style={{ maxHeight: 380 }}>
        {res.map((r) => (
          <div className="lb-item" key={r.path} style={{ cursor: 'pointer' }} onDoubleClick={() => onOpen(r)} onClick={() => onOpen(r)}>
            <Icon name={r.isDir ? 'folder' : 'file'} size={13} />
            <span className="grow">{r.name}</span>
            <span className="sub" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.path}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}


export function PermDialog({
  kind,
  items,
  onClose,
  onConfirm
}: {
  kind: 'chmod' | 'chown';
  items: Entry[];
  onClose: () => void;
  onConfirm: (value: string, recursive: boolean) => Promise<void> | void;
}) {
  const [value, setValue] = React.useState(kind === 'chmod' ? '644' : 'www-data:www-data');
  const [recursive, setRecursive] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm(value.trim(), recursive);
      onClose();
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={kind === 'chmod' ? 'Права доступа (chmod)' : 'Владелец (chown)'}
      icon="lock"
      onClose={onClose}
      footer={
        <>
          <div className="grow" />
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn primary" onClick={submit} disabled={busy || !value.trim()}>
            {busy ? <div className="spinner" /> : <Icon name="check" size={13} />}Применить
          </button>
        </>
      }
    >
      <div className="perm-note">
        <Icon name={kind === 'chmod' ? 'lock' : 'shieldkey'} size={14} />
        <span>
          {items.length === 1 ? items[0].name : `${items.length} объекта(ов)`}
          {items.length > 1 ? ' — изменения применятся ко всем выбранным' : ''}
        </span>
      </div>
      <Field label={kind === 'chmod' ? 'Режим доступа' : 'Владелец (пользователь:группа)'} hint={kind === 'chmod' ? 'Три цифры: владелец, группа, остальные' : 'например, www-data:www-data'}>
        <input
          className="input mono"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          placeholder={kind === 'chmod' ? '644' : 'www-data:www-data'}
        />
      </Field>
      {kind === 'chmod' && (
        <div className="perm-chips">
          {['644', '664', '755', '775', '600', '700', '777'].map((m) => (
            <button key={m} className={'perm-chip' + (value === m ? ' active' : '')} onClick={() => setValue(m)}>{m}</button>
          ))}
        </div>
      )}
      <label className="checkbox" style={{ marginTop: 6 }}>
        <input type="checkbox" checked={recursive} onChange={(e) => setRecursive(e.target.checked)} />
        <span>Рекурсивно (для каталогов и вложенных файлов)</span>
      </label>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
