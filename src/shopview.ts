// Lista zakupów jednego sklepu ułożona według planu sklepu (alejki).
import { csv, layoutOf, productName, type Item, type ListData } from './model';

export interface ViewRow {
  iid: string;
  it: Item;
  name: string;
  bought: boolean;
}

export interface ViewSection {
  id: string;
  name: string;
  rows: ViewRow[];
}

export const OTHER = '_inne';

/**
 * Sekcje sklepu z pozycjami do kupienia. Produkty spoza planu – sekcja „Pozostałe”
 * (w kolejności dodania albo alfabetycznie). `recent` = kupione tu niedawno (do odznaczenia).
 */
export function storeView(d: ListData, store: string, opts: { alpha?: boolean; recent?: number; now?: number } = {}): ViewSection[] {
  const now = opts.now ?? Date.now();
  const recent = opts.recent ?? 12 * 3600 * 1000;
  const rows: ViewRow[] = [];
  for (const [iid, it] of Object.entries(d.items ?? {})) {
    const here = csv(it.stores).includes(store);
    if (it.bought) {
      if (it.bought.store === store && now - it.bought.at < recent) rows.push({ iid, it, name: productName(d, it.p), bought: true });
    } else if (here) rows.push({ iid, it, name: productName(d, it.p), bought: false });
  }
  const layout = layoutOf(d, store);
  const pos = new Map<string, [number, number]>();
  layout.forEach((s, si) => s.items.forEach((pid, pi) => !pos.has(pid) && pos.set(pid, [si, pi])));
  const secs: ViewSection[] = layout.map((s) => ({ id: s.id, name: s.name, rows: [] }));
  const other: ViewSection = { id: OTHER, name: layout.length ? 'Pozostałe' : 'Lista', rows: [] };
  for (const r of rows) {
    const p = pos.get(r.it.p);
    (p ? secs[p[0]] : other).rows.push(r);
  }
  for (const s of secs) s.rows.sort((a, b) => Number(a.bought) - Number(b.bought) || pos.get(a.it.p)![1] - pos.get(b.it.p)![1]);
  other.rows.sort(
    (a, b) =>
      Number(a.bought) - Number(b.bought) || (opts.alpha ? a.name.localeCompare(b.name, 'pl') : a.it.at - b.it.at),
  );
  return [...secs, other].filter((s) => s.rows.length);
}

/** Pełna lista wzorcowa sklepu (do wydruku „cała lista”): wszystkie produkty z planu + zaznaczone potrzebne. */
export function fullSheet(d: ListData, store: string): { name: string; rows: { pid: string; name: string; item?: Item }[] }[] {
  const need = new Map<string, Item>();
  for (const it of Object.values(d.items ?? {})) if (!it.bought && csv(it.stores).includes(store)) need.set(it.p, it);
  const layout = layoutOf(d, store);
  const inLayout = new Set(layout.flatMap((s) => s.items));
  const out = layout.map((s) => ({ name: s.name, rows: s.items.map((pid) => ({ pid, name: productName(d, pid), item: need.get(pid) })) }));
  const extra = [...need.entries()].filter(([pid]) => !inLayout.has(pid));
  if (extra.length) out.push({ name: 'Pozostałe', rows: extra.map(([pid, item]) => ({ pid, name: productName(d, pid), item })) });
  return out;
}
