import { Settings, Template } from '../types';

/** Единый глобальный список групп шаблонов — общий для общих, локальных и профильных команд. */
export function allTemplateGroups(settings: any, extra: string[] = []): string[] {
  const set = new Set<string>();
  const add = (v: any) => { const s = String(v || '').trim(); if (s) set.add(s); };
  for (const t of (settings?.templates || []) as Template[]) add(t?.group);
  for (const t of (settings?.localTemplates || []) as Template[]) add(t?.group);
  for (const c of (settings?.connections || []) as any[]) for (const t of (c?.templates || [])) add(t?.group);
  for (const g of Object.keys(settings?.templateGroupColors || {})) add(g);
  for (const g of extra) add(g);
  return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
}
