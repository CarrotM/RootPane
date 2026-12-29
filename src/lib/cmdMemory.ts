/**
 * Внутренняя память команд: частота и свежесть использования.
 * Хранится локально в WebView/Electron и не попадает в Syncthing-конфиг.
 */
export type CmdStat = { count: number; last: number };
export type CmdStats = Record<string, CmdStat>;

const KEY = 'fzssh.cmdStats.v1';
const MAX_CMDS = 500;

export function loadCmdStats(): CmdStats {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out: CmdStats = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!k || typeof k !== 'string') continue;
      const st = v as any;
      if (st && typeof st.count === 'number' && st.count > 0) out[k] = { count: st.count, last: Number(st.last) || 0 };
    }
    return out;
  } catch (_) { return {}; }
}

function saveCmdStats(stats: CmdStats) {
  try { localStorage.setItem(KEY, JSON.stringify(stats)); } catch (_) {}
}

/** Запомнить выполненную команду. Многострочные команды режем на строки. */
export function recordCommand(cmd: string) {
  const lines = String(cmd || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && x.length <= 500);
  if (!lines.length) return;
  const stats = loadCmdStats();
  const now = Date.now();
  for (const line of lines) {
    const prev = stats[line];
    stats[line] = { count: (prev?.count || 0) + 1, last: now };
  }
  const keys = Object.keys(stats);
  if (keys.length > MAX_CMDS) {
    keys.sort((a, b) => (stats[a].count - stats[b].count) || (stats[a].last - stats[b].last));
    for (const k of keys.slice(0, keys.length - MAX_CMDS)) delete stats[k];
  }
  saveCmdStats(stats);
}

function score(st: CmdStat | undefined, now: number): number {
  if (!st) return 0;
  const days = Math.max(0, now - st.last) / 86400000;
  return st.count * (1 + 0.6 / (1 + days));
}

/** Команды, отсортированные по частоте и свежести; свежая история добавляет небольшой бонус. */
export function frecentCommands(stats: CmdStats | undefined, history: string[] = [], limit = 120): string[] {
  const map = stats || {};
  const now = Date.now();
  const recent = new Map<string, number>();
  history.forEach((h, i) => { if (h && !recent.has(h)) recent.set(h, history.length - i); });
  const all = new Set<string>([...Object.keys(map), ...history]);
  const list = Array.from(all);
  list.sort((a, b) => {
    const sa = score(map[a], now) + (recent.get(a) || 0) * 0.08;
    const sb = score(map[b], now) + (recent.get(b) || 0) * 0.08;
    return sb - sa;
  });
  return list.slice(0, limit);
}

export function commandCount(stats: CmdStats | undefined, cmd: string): number {
  return stats?.[cmd]?.count || 0;
}

/** Выученные подкоманды/аргументы для базовой команды: `git st` -> `status ...`. */
export function learnedSubcommands(stats: CmdStats | undefined, base: string, limit = 30): string[] {
  if (!stats) return [];
  const now = Date.now();
  const rows: { text: string; score: number }[] = [];
  for (const [cmd, st] of Object.entries(stats)) {
    if (!cmd.startsWith(base + ' ')) continue;
    const rest = cmd.slice(base.length + 1).trim();
    if (!rest || rest.length > 120) continue;
    rows.push({ text: rest, score: score(st, now) });
  }
  rows.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    if (seen.has(r.text)) continue;
    seen.add(r.text);
    out.push(r.text);
    if (out.length >= limit) break;
  }
  return out;
}

/** Выученные имена команд (первое слово) по частоте. */
export function learnedCommands(stats: CmdStats | undefined, limit = 80): string[] {
  if (!stats) return [];
  const now = Date.now();
  const byName = new Map<string, number>();
  for (const [cmd, st] of Object.entries(stats)) {
    const name = cmd.trim().split(/\s+/)[0];
    if (!name || name.length > 60) continue;
    byName.set(name, (byName.get(name) || 0) + score(st, now));
  }
  return Array.from(byName.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit).map((x) => x[0]);
}
