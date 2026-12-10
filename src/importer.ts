// Wczytywanie listy wzorcowej z pliku (Excel .xlsx albo CSV).
// Układ pliku: kolumny parami – nazwa produktu + kolumna na ilość. Każda para kolumn to
// alejka sklepu (kolejność kolumn = kolejność alejek, kolejność wierszy = kolejność w alejce).
import { unzipSync, strFromU8 } from 'fflate';
import { ensureProduct, setLayout, type Write } from './ops';
import { csv, joinCsv, newId, layoutOf, type ListData, type Section } from './model';
import { parseNumber } from './guess';

export type Grid = string[][];

const XML_ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unxml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (XML_ENT[e] ?? m),
  );
}

/** Teksty z <t>…</t> (z pominięciem wymowy fonetycznej <rPh>). */
function texts(xml: string): string {
  const noPh = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  for (const m of noPh.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += m[1] ?? '';
  return unxml(out);
}

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export interface Sheet {
  name: string;
  grid: Grid;
}

/** Wszystkie arkusze pliku .xlsx jako tabele tekstów. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes);
  const get = (p: string) => (files[p] ? strFromU8(files[p]) : '');
  const shared: string[] = [];
  for (const m of get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(texts(m[1]));
  // nazwy arkuszy i pliki (workbook + rels)
  const wb = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = /Id="([^"]+)"/.exec(m[1])?.[1];
    const t = /Target="([^"]+)"/.exec(m[1])?.[1];
    if (id && t) target.set(id, t.replace(/^\/?xl\//, '').replace(/^\//, ''));
  }
  const sheets: Sheet[] = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = unxml(/name="([^"]*)"/.exec(m[1])?.[1] ?? '');
    const rid = /r:id="([^"]+)"/.exec(m[1])?.[1];
    const file = rid ? target.get(rid) : undefined;
    const xml = file ? get('xl/' + file) : '';
    if (xml) sheets.push({ name, grid: readSheet(xml, shared) });
  }
  if (!sheets.length) {
    const xml = get('xl/worksheets/sheet1.xml');
    if (xml) sheets.push({ name: 'Arkusz1', grid: readSheet(xml, shared) });
  }
  return sheets;
}

function readSheet(xml: string, shared: string[]): Grid {
  const grid: Grid = [];
  for (const row of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(/\br="(\d+)"/.exec(row[1])?.[1] ?? grid.length + 1) - 1;
    const cells: string[] = [];
    let next = 0;
    for (const c of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const ci = ref ? colIndex(ref) : next;
      next = ci + 1;
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const body = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = '';
      if (type === 's') val = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') val = texts(body);
      else if (v !== undefined) val = unxml(v);
      cells[ci] = val.trim();
    }
    grid[r] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(grid, (r) => r ?? []);
}

/** CSV / tekst z arkusza (średnik, tabulator albo przecinek). */
export function readCsv(text: string): Grid {
  const lines = text.replace(/\r/g, '').split('\n');
  const sample = lines.slice(0, 10).join('\n');
  const sep = sample.includes('\t') ? '\t' : sample.split(';').length >= sample.split(',').length ? ';' : ',';
  return lines.map((line) => {
    const out: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) out.push(cur.trim()), (cur = '');
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

export interface ImportSection {
  name: string;
  /** `gap` = przed produktem była pusta komórka (nowa grupa na półce) */
  products: { name: string; qty?: number; gap?: true }[];
}

const isQty = (s: string) => !s || parseNumber(s.replace(/\s*(szt|kg|g|l|op)\.?$/i, '')) !== undefined || /^[-x✓✔v+]$/i.test(s);

/**
 * Tabela → alejki. Kolumna z nazwami = większość niepustych komórek to tekst;
 * kolumna obok z liczbami/pusta to ilości. Pierwszy wiersz jest nagłówkiem (nazwą alejki),
 * gdy ma tekst także w kolumnie ilości albo gdy wygląda jak „Alejka 1”.
 */
export function gridToSections(grid: Grid): ImportSection[] {
  const width = Math.max(0, ...grid.map((r) => r.length));
  const col = (c: number) => grid.map((r) => (r[c] ?? '').trim());
  const nameCol = (c: number) => {
    const vals = col(c).filter(Boolean);
    if (!vals.length) return false;
    const textual = vals.filter((v) => !isQty(v)).length;
    return textual / vals.length >= 0.6;
  };
  const sections: ImportSection[] = [];
  for (let c = 0; c < width; c++) {
    if (!nameCol(c)) continue;
    const names = col(c);
    const qtyCol = c + 1 < width && !nameCol(c + 1) ? col(c + 1) : [];
    let start = 0;
    let header = '';
    const first = names.findIndex(Boolean);
    if (first >= 0) {
      const looksHeader =
        /:\s*$/.test(names[first]) ||
        /^(alejka|regał|regal|dział|dzial|półka|polka|lodówka|lodowka|mrożonki|mrozonki|pieczywo|nabiał|nabial|mięso|mieso|chemia|kosmetyki|napoje|słodycze|slodycze|owoce|warzywa|kasa)\b/i.test(names[first]) ||
        (qtyCol[first] && !isQty(qtyCol[first])) ||
        (names[first] === names[first].toUpperCase() && /[A-ZĄĆĘŁŃÓŚŹŻ]{3}/.test(names[first]));
      if (looksHeader) {
        header = names[first].replace(/:\s*$/, '').trim();
        start = first + 1;
      }
    }
    const products: ImportSection['products'] = [];
    let gap = false;
    for (let r = start; r < names.length; r++) {
      const n = names[r];
      if (!n || isQty(n)) {
        if (products.length) gap = true;
        continue;
      }
      const q = qtyCol[r] ? parseNumber(qtyCol[r].replace(/\s*(szt|kg|g|l|op)\.?$/i, '')) : undefined;
      const p: ImportSection['products'][number] = q !== undefined && q > 0 ? { name: n, qty: q } : { name: n };
      if (gap) p.gap = true;
      gap = false;
      products.push(p);
    }
    if (products.length) sections.push({ name: header || `Alejka ${sections.length + 1}`, products });
    if (qtyCol.length) c++; // kolumna ilości już zużyta
  }
  return sections;
}

export interface ImportPlan {
  store: string;
  sections: ImportSection[];
  /** id sklepu dla poszczególnych alejek (np. ostatnia = szubryt) */
  sectionStore: string[];
  /** zastąp układ sklepu (true) czy dopisz alejki na końcu */
  replace: boolean;
  /** ilości z pliku → na listę zakupów */
  addQty: boolean;
}

/** Zapisy realizujące import. */
export function applyImport(d: ListData, plan: ImportPlan, now = Date.now()): Write[] {
  const w: Write[] = [];
  // kopia danych z nowymi produktami, żeby ten sam produkt w pliku nie powstał dwa razy
  const work: ListData = { ...d, products: { ...(d.products ?? {}) } };
  const byStore = new Map<string, Section[]>();
  const seenItems = new Map<string, string>();
  for (const [iid, it] of Object.entries(d.items ?? {})) if (!it.bought) seenItems.set(it.p, iid);
  plan.sections.forEach((sec, i) => {
    const sid = plan.sectionStore[i] ?? plan.store;
    const ids: string[] = [];
    const gaps: string[] = [];
    for (const p of sec.products) {
      const r = ensureProduct(work, p.name, now, true);
      for (const x of r.writes) {
        w.push(x);
        work.products![r.pid] = x.value as never;
      }
      if (!ids.includes(r.pid)) {
        if (p.gap && ids.length) gaps.push(r.pid);
        ids.push(r.pid);
      }
      // produkt z alejki innego sklepu (np. mięso → szubryt) zapamiętuje swój sklep
      if (sid !== plan.store) {
        const cur = csv(work.products![r.pid]?.stores);
        if (!cur.includes(sid)) w.push({ path: `products/${r.pid}/stores`, value: joinCsv([...cur, sid]) });
      }
      if (plan.addQty && p.qty) {
        const iid = seenItems.get(r.pid) ?? newId();
        seenItems.set(r.pid, iid);
        w.push({ path: `items/${iid}`, value: { p: r.pid, qty: p.qty, stores: sid, at: now } });
      }
    }
    const list = byStore.get(sid) ?? [];
    list.push({ id: newId(6), name: sec.name, items: ids, ...(gaps.length ? { gaps } : {}) });
    byStore.set(sid, list);
  });
  for (const [sid, secs] of byStore) {
    const old = layoutOf(d, sid);
    const next = plan.replace ? secs : [...old, ...secs];
    w.push(...setLayout(sid, next));
  }
  return w;
}
