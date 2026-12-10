// Model danych Zakupownika. Cała wspólna lista rodziny to jedno drzewo JSON (`ListData`),
// trzymane lokalnie (localStorage) i – gdy jest baza – w Firebase pod `lists/<id>`.
// Każdy wpis (sklep, produkt, pozycja listy…) to osobny klucz, więc zapisy z kilku telefonów
// się nie gryzą (ostatni zapis danego wpisu wygrywa).

export interface Store {
  name: string;
  /** kolejność na liście sklepów */
  order: number;
}

export interface Product {
  name: string;
  /** kategoria (id z `cats`), np. „warzywa” */
  cat?: string;
  /** sklepy, w których zwykle się go kupuje (id po przecinku); puste = zgadnij */
  stores?: string;
  /** jednostka domyślna, np. „kg”, „op” */
  unit?: string;
  /** odpowiedniki – inne nazwy tego samego produktu (po przecinku), np. „ser biały” dla „Twaróg” */
  alias?: string;
  at: number;
}

/** Alejka / grupa w sklepie (kolumna w pliku Excel), np. „Alejka 2”, „Lodówka”, „Pieczywo”. */
export interface Section {
  id: string;
  name: string;
  /** produkty w kolejności (id produktów) */
  items: string[];
  /** produkty, od których zaczyna się nowa grupa na półce (puste wiersze w pliku) – odstęp przed nimi */
  gaps?: string[];
}

export interface Item {
  /** produkt z katalogu */
  p: string;
  /** potrzebna ilość (brak = „trzeba kupić”, bez ilości) */
  qty?: number;
  unit?: string;
  /** sklepy, w których można to kupić (id po przecinku) */
  stores: string;
  note?: string;
  at: number;
  /** kupione: kiedy, gdzie, wpis historii */
  bought?: { at: number; store: string; h: string };
}

export interface Hist {
  p: string;
  qty?: number;
  store: string;
  at: number;
}

export interface Note {
  store: string;
  text: string;
  at: number;
}

export interface Category {
  name: string;
  /** domyślne sklepy dla tej kategorii (id po przecinku) */
  stores: string;
  /** słowa kluczowe (początki słów, po przecinku; słowo nazwy może mieć najwyżej 3 litery więcej) */
  words: string;
  /** słowa wykluczające (po przecinku): „mrożon” – mrożonki to nie świeże warzywa */
  not?: string;
  order: number;
}

export interface ListData {
  meta?: { created: number };
  stores?: Record<string, Store>;
  cats?: Record<string, Category>;
  products?: Record<string, Product>;
  /** układ sklepu: id sklepu → tekst JSON z tablicą `Section` (Firebase gubi puste tablice) */
  layouts?: Record<string, string>;
  items?: Record<string, Item>;
  hist?: Record<string, Hist>;
  notes?: Record<string, Note>;
}

export const DEFAULT_STORE = 'biedronka';

export const DEFAULT_STORES: Record<string, Store> = {
  biedronka: { name: 'Biedronka', order: 0 },
  szubryt: { name: 'Szubryt', order: 1 },
  warzywniak: { name: 'Warzywniak', order: 2 },
  internet: { name: 'Internet', order: 3 },
};

export const DEFAULT_CATS: Record<string, Category> = {
  warzywa: {
    name: 'Warzywa i owoce',
    stores: 'biedronka,warzywniak',
    order: 0,
    not: 'mrożon,mrozon,krojon,suszon,konserw,puszk,passat,sok,dżem,dzem,mix,chips,przecier,koncentrat',
    words:
      'warzyw,owoc,ziemniak,ziemniacz,kartofl,marchew,marchw,cebul,czosn,pomidor,ogór,ogor,papryk,sałat,salat,kapust,' +
      'brokuł,brokul,kalafior,cukini,bakłażan,dyni,dynia,por,pory,seler,pietruszk,koperek,koper,szczypior,rzodkiew,burak,' +
      'buraczk,szpinak,rukol,fasolk,kalarep,jabłk,jablk,jabłek,gruszk,gruszek,banan,cytryn,limonk,pomarańcz,' +
      'mandaryn,grejpfrut,kiwi,winogron,truskaw,malin,borówk,jagod,śliw,sliw,brzoskwin,nektaryn,morel,arbuz,melon,' +
      'awokado,mango,pieczark,grzyb,natk,imbir,rzodkiewk,szparag,botwin',
  },
  mieso: {
    name: 'Mięso i wędliny',
    stores: 'szubryt',
    order: 1,
    words:
      'mięs,mies,kurczak,kurczę,kurcza,indyk,indycz,wołow,wolow,wieprz,schab,karków,karkow,boczek,boczk,szynk,kiełbas,' +
      'kielbas,parówk,parowk,kabanos,salami,mielon,filet,pierś,piers,udko,udka,podudz,skrzydeł,skrzydel,żeberk,zeberk,' +
      'polędwic,poledwic,łopatk,lopatk,golonk,wątrób,watrob,pasztet,baleron,mortadel,wędlin,wedlin,kaszank,salceson,' +
      'gulasz,stek,rostbef,antrykot,cielęc,cielec,jagnię,jagnie,kaczk,gęś,ges,królik,krolik,tatar',
  },
  maka: {
    name: 'Mąka i płatki',
    stores: 'internet,biedronka',
    order: 2,
    words: 'mąk,owsian',
  },
};

export function emptyList(now = Date.now()): ListData {
  return {
    meta: { created: now },
    stores: structuredClone(DEFAULT_STORES),
    cats: structuredClone(DEFAULT_CATS),
    products: {},
    layouts: {},
    items: {},
    hist: {},
    notes: {},
  };
}

// ---------- pomocnicze ----------

export const csv = (s: string | undefined): string[] => (s ? s.split(',').filter(Boolean) : []);
export const joinCsv = (a: string[]): string => [...new Set(a)].join(',');

const ID_CHARS = 'abcdefghijkmnopqrstuvwxyz23456789';
export function newId(len = 10): string {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  let s = '';
  for (const x of a) s += ID_CHARS[x % ID_CHARS.length];
  return s;
}

const PL: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
/** małe litery, bez polskich znaków, pojedyncze spacje */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => PL[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function words(s: string): string[] {
  return norm(s)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Wspólny początek dwóch słów. */
function prefixLen(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Czy dwa słowa to ta sama rzecz w innej formie (odmiana):
 * herbata/herbaty, jajka/jajek, ziemniaki/ziemniaków, mleko/mleka. Wspólny początek
 * musi obejmować prawie całe dłuższe słowo (mąka ≠ makaron).
 */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  const max = Math.max(a.length, b.length);
  if (min < 3) return false;
  const l = prefixLen(a, b);
  if (!(l >= 3 && l >= max - 3 && l >= min - 2)) return false;
  // zdrobnienie to inny produkt: pomidory ≠ pomidorki (ale jajka = jajek, pomidorki = pomidorków)
  return a.slice(l).includes('k') === b.slice(l).includes('k');
}

/** Wszystkie słowa nazwy występują po kolei w `tokens` od pozycji `at`. Zwraca liczbę zjedzonych słów lub 0. */
export function matchAt(nameWords: string[], tokens: string[], at: number): number {
  if (!nameWords.length || at + nameWords.length > tokens.length) return 0;
  for (let i = 0; i < nameWords.length; i++) if (!sameWord(nameWords[i], tokens[at + i])) return 0;
  return nameWords.length;
}

// ---------- odczyt danych ----------

export function storesSorted(d: ListData): [string, Store][] {
  return Object.entries(d.stores ?? {}).sort((a, b) => a[1].order - b[1].order || a[1].name.localeCompare(b[1].name, 'pl'));
}

export function catsSorted(d: ListData): [string, Category][] {
  return Object.entries(d.cats ?? {}).sort((a, b) => a[1].order - b[1].order);
}

export function layoutOf(d: ListData, store: string): Section[] {
  const raw = d.layouts?.[store];
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as Section[];
    return Array.isArray(v) ? v.map((s) => ({ ...s, items: s.items ?? [] })) : [];
  } catch {
    return [];
  }
}

/** Produkt po nazwie (dokładnie, bez wielkości liter i ogonków; potem odmiana całej nazwy). */
export function findProduct(d: ListData, name: string): string | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const ps = Object.entries(d.products ?? {});
  const exact = ps.find(([, p]) => norm(p.name) === n) ?? ps.find(([, p]) => aliasesOf(p).some((a) => norm(a) === n));
  if (exact) return exact[0];
  const w = words(name);
  const same = (s: string) => {
    const pw = words(s);
    return pw.length === w.length && matchAt(pw, w, 0) === w.length;
  };
  const loose = ps.find(([, p]) => same(p.name)) ?? ps.find(([, p]) => aliasesOf(p).some(same));
  if (loose) return loose[0];
  // te same słowa w innej kolejności: „ser w kostce żółty” = „Ser żółty w kostce”
  const anyOrder = (s: string) => sameWordsAnyOrder(words(s), w);
  return (ps.find(([, p]) => anyOrder(p.name)) ?? ps.find(([, p]) => aliasesOf(p).some(anyOrder)))?.[0];
}

/** Czy dwie nazwy mają te same słowa (z odmianą), niezależnie od kolejności. */
export function sameWordsAnyOrder(a: string[], b: string[]): boolean {
  if (a.length !== b.length || a.length < 2) return false;
  const left = [...b];
  for (const x of a) {
    const i = left.findIndex((y) => sameWord(x, y));
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

/** Odpowiedniki produktu (inne nazwy). */
export function aliasesOf(p: Product | undefined): string[] {
  return csv(p?.alias).map((a) => a.trim()).filter(Boolean);
}

/** Wszystkie nazwy produktu: główna + odpowiedniki. */
export function namesOf(p: Product | undefined): string[] {
  return p ? [p.name, ...aliasesOf(p)] : [];
}

/** Pozycje do kupienia (bez kupionych), najnowsze na końcu. */
export function openItems(d: ListData): [string, Item][] {
  return Object.entries(d.items ?? {})
    .filter(([, it]) => !it.bought)
    .sort((a, b) => a[1].at - b[1].at);
}

export function productName(d: ListData, pid: string): string {
  return d.products?.[pid]?.name ?? '?';
}

export function fmtQty(qty?: number, unit?: string): string {
  if (qty === undefined || qty === null) return '';
  const n = Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 100) / 100).replace('.', ',');
  return unit ? `${n} ${unit}` : n;
}

export function capitalize(s: string): string {
  const t = s.trim();
  return t ? t[0].toLocaleUpperCase('pl') + t.slice(1) : t;
}

/** Polska liczba mnoga: plural(5, 'produkt', 'produkty', 'produktów'). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const t = n % 10, h = n % 100;
  return t >= 2 && t <= 4 && !(h >= 12 && h <= 14) ? few : many;
}
