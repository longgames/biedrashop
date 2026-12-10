// Zmiany danych listy. Każda operacja zwraca listę zapisów (ścieżka → wartość, null = usuń),
// które `ListStore` nakłada lokalnie i wysyła do bazy. Ścieżki są względne do `lists/<id>`.
import { CATS_VERSION, DEFAULT_CATS, aliasesOf, norm, joinCsv, csv, newId, capitalize, layoutOf, type Item, type ListData, type Section, type Category } from './model';
import { canonicalName, guessCategory, guessStores, resolveProduct, type Entry } from './guess';
import type { Outcome } from './notes';

export interface Write {
  path: string;
  value: unknown;
}

export interface AddResult {
  writes: Write[];
  itemId: string;
  productId: string;
  existed: boolean;
}

/** Nowy produkt w katalogu (albo istniejący o tej nazwie). */
/** `keepName` – nazwa dokładnie jak wpisana (import planu z pliku), bez zamiany na nazwę ze słownika. */
export function ensureProduct(d: ListData, name: string, now = Date.now(), keepName = false): { pid: string; writes: Write[] } {
  const found = resolveProduct(d, name);
  if (found) return { pid: found, writes: [] };
  const pid = newId();
  const cat = guessCategory(d, name);
  const prod = { name: capitalize(keepName ? name : canonicalName(name)), at: now, ...(cat ? { cat } : {}) };
  return { pid, writes: [{ path: `products/${pid}`, value: prod }] };
}

/** Dopisanie do listy zakupów. Ten sam produkt drugi raz – aktualizuje ilość / sklepy zamiast dublować. */
export function addEntry(d: ListData, e: Entry, now = Date.now()): AddResult | undefined {
  if (!e.name.trim()) return undefined;
  const { pid, writes } = ensureProduct(d, e.name, now);
  const existing = Object.entries(d.items ?? {}).find(([, it]) => it.p === pid && !it.bought);
  const stores = e.stores?.length ? e.stores : guessStores(d, d.products?.[pid] ? pid : undefined, e.name);
  // sklep podany wprost zapamiętujemy przy produkcie (następnym razem zgadnie sam)
  if (e.stores?.length) writes.push({ path: `products/${pid}/stores`, value: joinCsv(e.stores) });
  if (e.unit) writes.push({ path: `products/${pid}/unit`, value: e.unit });
  if (existing) {
    const [iid, it] = existing;
    const next: Item = { ...it };
    if (e.qty !== undefined) next.qty = e.qty;
    if (e.unit) next.unit = e.unit;
    if (e.stores?.length) next.stores = joinCsv(e.stores);
    writes.push({ path: `items/${iid}`, value: next });
    return { writes, itemId: iid, productId: pid, existed: true };
  }
  const iid = newId();
  const item: Item = { p: pid, stores: joinCsv(stores), at: now };
  if (e.qty !== undefined) item.qty = e.qty;
  const unit = e.unit ?? d.products?.[pid]?.unit;
  if (unit && e.qty !== undefined) item.unit = unit;
  writes.push({ path: `items/${iid}`, value: item });
  return { writes, itemId: iid, productId: pid, existed: false };
}

export function updateItem(d: ListData, iid: string, patch: Partial<Item>, learn = true): Write[] {
  const it = d.items?.[iid];
  if (!it) return [];
  const next: Item = { ...it, ...patch };
  for (const k of Object.keys(next) as (keyof Item)[]) if (next[k] === undefined) delete next[k];
  const w: Write[] = [{ path: `items/${iid}`, value: next }];
  // zmiana sklepów → zapamiętaj przy produkcie
  if (learn && patch.stores !== undefined && patch.stores !== it.stores && patch.stores)
    w.push({ path: `products/${it.p}/stores`, value: patch.stores });
  if (learn && patch.unit) w.push({ path: `products/${it.p}/unit`, value: patch.unit });
  return w;
}

export const removeItem = (iid: string): Write[] => [{ path: `items/${iid}`, value: null }];

/**
 * Kupione w sklepie `store`. `qty` mniejsze od potrzebnej ilości = kupione częściowo
 * (pozycja zostaje z resztą). Kupiona pozycja znika z list wszystkich sklepów.
 */
export function buy(d: ListData, iid: string, store: string, qty?: number, now = Date.now()): Write[] {
  const it = d.items?.[iid];
  if (!it || it.bought) return [];
  const hid = newId();
  const bought = qty ?? it.qty;
  const hist = { p: it.p, store, at: now, ...(bought !== undefined ? { qty: bought } : {}) };
  const w: Write[] = [{ path: `hist/${hid}`, value: hist }];
  if (qty !== undefined && it.qty !== undefined && qty < it.qty) {
    w.push({ path: `items/${iid}/qty`, value: Math.round((it.qty - qty) * 1000) / 1000 });
  } else {
    w.push({ path: `items/${iid}/bought`, value: { at: now, store, h: hid } });
  }
  return w;
}

/** Cofnięcie „kupione”. */
export function unbuy(d: ListData, iid: string): Write[] {
  const it = d.items?.[iid];
  if (!it?.bought) return [];
  return [
    { path: `items/${iid}/bought`, value: null },
    { path: `hist/${it.bought.h}`, value: null },
  ];
}

export function addNote(store: string, text: string, now = Date.now()): Write[] {
  const t = text.trim();
  return t ? [{ path: `notes/${newId()}`, value: { store, text: t, at: now } }] : [];
}

/** Zastosowanie (zaakceptowanych) uwag po zakupach. */
export function applyOutcome(d: ListData, store: string, outcome: Record<string, Outcome>, note: string, now = Date.now()): Write[] {
  const w: Write[] = [];
  for (const [iid, o] of Object.entries(outcome)) {
    if (o.kind === 'bought') w.push(...buy(d, iid, store, undefined, now));
    else if (o.kind === 'partial') w.push(...buy(d, iid, store, o.qty, now));
  }
  w.push(...addNote(store, note, now));
  return w;
}

/** Sprzątanie: kupione pozycje starsze niż 2 dni wypadają z listy (historia zostaje). */
export function cleanup(d: ListData, now = Date.now()): Write[] {
  const old = now - 2 * 24 * 3600 * 1000;
  return Object.entries(d.items ?? {})
    .filter(([, it]) => it.bought && it.bought.at < old)
    .map(([iid]) => ({ path: `items/${iid}`, value: null }));
}

// ---------- planer ----------

export function setLayout(store: string, sections: Section[]): Write[] {
  return [{ path: `layouts/${store}`, value: sections.length ? JSON.stringify(sections) : null }];
}

export function setProduct(d: ListData, pid: string, patch: Record<string, unknown>): Write[] {
  const p = d.products?.[pid];
  if (!p) return [];
  return Object.entries(patch).map(([k, v]) => ({ path: `products/${pid}/${k}`, value: v === '' || v === undefined ? null : v }));
}

/**
 * Lista założona przed wbudowanymi kategoriami (10.12): dopisuje brakujące kategorie, „Mąka i płatki” → „Mąka i cukier”,
 * a produktom bez kategorii albo z dawną, zgadniętą automatycznie (warzywa/mięso/mąka) nadaje kategorię ze słownika.
 */
export function migrateCats(d: ListData): Write[] {
  if ((d.meta?.catsV ?? 1) >= CATS_VERSION) return [];
  const w: Write[] = [];
  const cats = { ...(d.cats ?? {}) };
  for (const [id, c] of Object.entries(DEFAULT_CATS))
    if (!cats[id]) {
      cats[id] = structuredClone(c);
      w.push({ path: `cats/${id}`, value: cats[id] });
    }
  if (cats.maka?.name === 'Mąka i płatki') {
    cats.maka = { ...cats.maka, name: DEFAULT_CATS.maka.name, words: DEFAULT_CATS.maka.words };
    w.push({ path: 'cats/maka/name', value: cats.maka.name }, { path: 'cats/maka/words', value: cats.maka.words });
  }
  const next: ListData = { ...d, cats };
  const auto = new Set(['warzywa', 'mieso', 'maka']);
  for (const [pid, p] of Object.entries(d.products ?? {})) {
    const c = guessCategory(next, p.name);
    if (c && c !== p.cat && (!p.cat || auto.has(p.cat))) w.push({ path: `products/${pid}/cat`, value: c });
  }
  w.push({ path: 'meta/catsV', value: CATS_VERSION });
  return w;
}

/** Odpowiedniki: zapis listy innych nazw produktu (bez duplikatów i bez nazwy głównej). */
export function setAliases(d: ListData, pid: string, names: string[]): Write[] {
  const p = d.products?.[pid];
  if (!p) return [];
  const seen = new Set([norm(p.name)]);
  const out: string[] = [];
  for (const raw of names) {
    const a = raw.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    const k = norm(a);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return [{ path: `products/${pid}/alias`, value: out.length ? out.join(',') : null }];
}

/**
 * Połączenie dwóch produktów w jeden („ser biały” to to samo co „Twaróg”): nazwa i odpowiedniki `from`
 * stają się odpowiednikami `into`, historia i pozycje na liście przechodzą na `into`, `from` znika z planów.
 */
export function mergeProducts(d: ListData, into: string, from: string): Write[] {
  const a = d.products?.[into];
  const b = d.products?.[from];
  if (!a || !b || into === from) return [];
  const w: Write[] = [...setAliases(d, into, [...aliasesOf(a), b.name, ...aliasesOf(b)])];
  if (!a.cat && b.cat) w.push({ path: `products/${into}/cat`, value: b.cat });
  if (!a.stores && b.stores) w.push({ path: `products/${into}/stores`, value: b.stores });
  if (!a.unit && b.unit) w.push({ path: `products/${into}/unit`, value: b.unit });
  for (const [hid, h] of Object.entries(d.hist ?? {})) if (h.p === from) w.push({ path: `hist/${hid}/p`, value: into });
  const openInto = Object.entries(d.items ?? {}).find(([, it]) => it.p === into && !it.bought);
  for (const [iid, it] of Object.entries(d.items ?? {})) {
    if (it.p !== from) continue;
    if (!it.bought && openInto) {
      // oba były na liście – zostaje jedna pozycja (sklepy łącznie, ilość jeśli brakowało)
      const [oid, o] = openInto;
      w.push({ path: `items/${oid}/stores`, value: joinCsv([...o.stores.split(','), ...it.stores.split(',')].filter(Boolean)) });
      if (o.qty === undefined && it.qty !== undefined) {
        w.push({ path: `items/${oid}/qty`, value: it.qty });
        if (it.unit) w.push({ path: `items/${oid}/unit`, value: it.unit });
      }
      w.push({ path: `items/${iid}`, value: null });
    } else w.push({ path: `items/${iid}/p`, value: into });
  }
  for (const sid of Object.keys(d.stores ?? {})) {
    const lay = layoutOf(d, sid);
    if (!lay.some((s) => s.items.includes(from))) continue;
    const has = lay.some((s) => s.items.includes(into));
    const next = lay.map((s) => ({
      ...s,
      items: has ? s.items.filter((x) => x !== from) : s.items.map((x) => (x === from ? into : x)),
      ...(s.gaps ? { gaps: s.gaps.map((g) => (g === from ? into : g)) } : {}),
    }));
    w.push(...setLayout(sid, next));
  }
  w.push({ path: `products/${from}`, value: null });
  return w;
}

/** Usunięcie produktu z katalogu, układów i listy. */
export function deleteProduct(d: ListData, pid: string): Write[] {
  const w: Write[] = [{ path: `products/${pid}`, value: null }];
  for (const sid of Object.keys(d.stores ?? {})) {
    const lay = layoutOf(d, sid);
    if (lay.some((s) => s.items.includes(pid)))
      w.push(...setLayout(sid, lay.map((s) => ({ ...s, items: s.items.filter((x) => x !== pid) }))));
  }
  for (const [iid, it] of Object.entries(d.items ?? {})) if (it.p === pid) w.push({ path: `items/${iid}`, value: null });
  return w;
}

export function storeIdFor(d: ListData, name: string): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ł/g, 'l')
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20) || 'sklep';
  let id = base;
  for (let i = 2; d.stores?.[id]; i++) id = base + i;
  return id;
}

export function addStore(d: ListData, name: string): { id: string; writes: Write[] } {
  const id = storeIdFor(d, name);
  const order = Math.max(-1, ...Object.values(d.stores ?? {}).map((s) => s.order)) + 1;
  return { id, writes: [{ path: `stores/${id}`, value: { name: capitalize(name), order } }] };
}

/** Usunięcie sklepu: znika z pozycji listy, produktów i kategorii. Pozycja bez sklepu trafia do pierwszego sklepu. */
export function deleteStore(d: ListData, sid: string): Write[] {
  const rest = Object.entries(d.stores ?? {})
    .filter(([id]) => id !== sid)
    .sort((a, b) => a[1].order - b[1].order);
  const fallback = rest[0]?.[0];
  const w: Write[] = [
    { path: `stores/${sid}`, value: null },
    { path: `layouts/${sid}`, value: null },
  ];
  const strip = (s: string | undefined) => joinCsv(csv(s).filter((x) => x !== sid));
  for (const [iid, it] of Object.entries(d.items ?? {}))
    if (csv(it.stores).includes(sid)) w.push({ path: `items/${iid}/stores`, value: strip(it.stores) || fallback || '' });
  for (const [pid, p] of Object.entries(d.products ?? {}))
    if (csv(p.stores).includes(sid)) w.push({ path: `products/${pid}/stores`, value: strip(p.stores) || null });
  for (const [cid, c] of Object.entries(d.cats ?? {}))
    if (csv(c.stores).includes(sid)) w.push({ path: `cats/${cid}/stores`, value: strip(c.stores) });
  return w;
}

export function reorderStores(ids: string[]): Write[] {
  return ids.map((id, i) => ({ path: `stores/${id}/order`, value: i }));
}

export function setCategory(cid: string, c: Category | null): Write[] {
  return [{ path: `cats/${cid}`, value: c }];
}
