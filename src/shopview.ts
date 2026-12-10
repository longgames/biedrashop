// Lista zakupów jednego sklepu ułożona według planu sklepu (alejki).
import { catsSorted, csv, layoutOf, productName, type Item, type ListData, type Section } from './model';
import { guessCategory } from './guess';

export interface ViewRow {
  iid: string;
  it: Item;
  name: string;
  bought: boolean;
  /** odstęp przed wierszem (nowa grupa na półce) */
  gap?: boolean;
  /** spoza planu, dołożony do alejki według kategorii */
  placed?: boolean;
}

export interface ViewSection {
  id: string;
  name: string;
  rows: ViewRow[];
}

export const OTHER = '_inne';

/** Kategoria produktu (zapisana albo zgadnięta z nazwy). */
function catOf(d: ListData, pid: string): string | undefined {
  const p = d.products?.[pid];
  return p ? p.cat ?? guessCategory(d, p.name) : undefined;
}

/**
 * Gdzie w planie położyć produkt spoza planu: w alejce, w której leży najwięcej produktów tej samej kategorii
 * (rukola → alejka z warzywami). Zwraca numer sekcji planu albo undefined.
 */
export function sectionForCategory(d: ListData, layout: Section[]): (pid: string) => number | undefined {
  const best = new Map<string, [number, number]>(); // kategoria → [sekcja, liczba]
  const counts = layout.map((s) => {
    const m = new Map<string, number>();
    for (const pid of s.items) {
      const c = catOf(d, pid);
      if (c) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  });
  counts.forEach((m, si) => m.forEach((n, c) => (!best.has(c) || n > best.get(c)![1]) && best.set(c, [si, n])));
  return (pid) => {
    const c = catOf(d, pid);
    return c ? best.get(c)?.[0] : undefined;
  };
}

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
  const byName = (a: ViewRow, b: ViewRow) =>
    Number(a.bought) - Number(b.bought) || (opts.alpha ? a.name.localeCompare(b.name, 'pl') : a.it.at - b.it.at);
  if (!layout.length) {
    // sklep bez planu: grupy według kategorii (kolejność kategorii z planera), reszta na końcu
    const groups = new Map<string, ViewSection>();
    for (const [id, c] of catsSorted(d)) groups.set(id, { id: 'cat-' + id, name: c.name, rows: [] });
    const rest: ViewSection = { id: OTHER, name: groups.size ? 'Inne' : 'Lista', rows: [] };
    for (const r of rows) (groups.get(catOf(d, r.it.p) ?? '') ?? rest).rows.push(r);
    const out = [...groups.values(), rest].filter((s) => s.rows.length);
    for (const s of out) s.rows.sort(byName);
    return out;
  }
  const pos = new Map<string, [number, number]>();
  layout.forEach((s, si) => s.items.forEach((pid, pi) => !pos.has(pid) && pos.set(pid, [si, pi])));
  const secs: ViewSection[] = layout.map((s) => ({ id: s.id, name: s.name, rows: [] }));
  const other: ViewSection = { id: OTHER, name: 'Pozostałe', rows: [] };
  const place = sectionForCategory(d, layout);
  for (const r of rows) {
    const p = pos.get(r.it.p);
    if (p) secs[p[0]].rows.push(r);
    else {
      // spoza planu: na koniec alejki z tą samą kategorią
      const si = place(r.it.p);
      if (si !== undefined) {
        r.placed = true;
        secs[si].rows.push(r);
      } else other.rows.push(r);
    }
  }
  const at = (r: ViewRow) => (r.placed ? Infinity : pos.get(r.it.p)![1]);
  for (const s of secs)
    s.rows.sort((a, b) => Number(a.bought) - Number(b.bought) || at(a) - at(b) || (a.placed && b.placed ? byName(a, b) : 0));
  // odstępy między grupami na półce (dopisane spoza planu – osobna grupa na końcu)
  layout.forEach((sec, si) => {
    const grp = groupsOf(sec);
    let prev: number | undefined;
    for (const r of secs[si].rows) {
      if (r.bought) break;
      const g = r.placed ? -1 : grp.get(r.it.p) ?? 0;
      if (prev !== undefined && g !== prev) r.gap = true;
      prev = g;
    }
  });
  other.rows.sort(byName);
  return [...secs, other].filter((s) => s.rows.length);
}

/** Numer grupy (odstępy z pliku) dla każdego produktu alejki. */
export function groupsOf(sec: Section): Map<string, number> {
  const gaps = new Set(sec.gaps ?? []);
  const m = new Map<string, number>();
  let g = 0;
  sec.items.forEach((pid, i) => {
    if (i > 0 && gaps.has(pid)) g++;
    m.set(pid, g);
  });
  return m;
}

/** Pełna lista wzorcowa sklepu (do wydruku „cała lista”): wszystkie produkty z planu + zaznaczone potrzebne. */
export function fullSheet(d: ListData, store: string): { name: string; rows: { pid: string; name: string; item?: Item; gap?: boolean }[] }[] {
  const need = new Map<string, Item>();
  for (const it of Object.values(d.items ?? {})) if (!it.bought && csv(it.stores).includes(store)) need.set(it.p, it);
  const layout = layoutOf(d, store);
  const inLayout = new Set(layout.flatMap((s) => s.items));
  const inLayoutSet = (pid: string) => inLayout.has(pid);
  const out = layout.map((s) => {
    const gaps = new Set(s.gaps ?? []);
    return { name: s.name, rows: s.items.map((pid, i) => ({ pid, name: productName(d, pid), item: need.get(pid), gap: i > 0 && gaps.has(pid) })) };
  });
  const place = sectionForCategory(d, layout);
  const extra: [string, Item][] = [];
  for (const [pid, item] of need) {
    if (inLayout.has(pid)) continue;
    const si = place(pid);
    if (si === undefined) extra.push([pid, item]);
    else out[si].rows.push({ pid, name: productName(d, pid), item, gap: !out[si].rows.some((r) => !inLayoutSet(r.pid)) });
  }
  if (extra.length) out.push({ name: 'Pozostałe', rows: extra.map(([pid, item]) => ({ pid, name: productName(d, pid), item: item as Item | undefined, gap: false })) });
  return out;
}
