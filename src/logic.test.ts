import { describe, expect, it } from 'vitest';
import { starterList } from './defaults';
import { emptyList, openItems, layoutOf, findProduct, type ListData } from './model';
import { parseEntry, splitEntries, guessStores, guessCategory, suggestQty } from './guess';
import { addEntry, buy, applyOutcome, unbuy, setAliases, mergeProducts } from './ops';
import { parseNotes } from './notes';
import { gridToSections, readCsv, applyImport } from './importer';
import { setAt } from './sync/transport';
import { ListStore } from './sync/list';
import { MemoryStore } from './sync/transport';

function apply(d: ListData, ws: { path: string; value: unknown }[]): ListData {
  let x: unknown = d;
  for (const w of ws) x = setAt(x, w.path, w.value);
  return x as ListData;
}
function add(d: ListData, text: string, now = 1): ListData {
  for (const e of splitEntries(text)) {
    const r = addEntry(d, parseEntry(d, e), now);
    if (r) d = apply(d, r.writes);
  }
  return d;
}
const itemByName = (d: ListData, n: string) =>
  openItems(d).find(([, it]) => d.products![it.p].name.toLowerCase() === n)!;

describe('dopisywanie', () => {
  it('rozbiera ilość, jednostkę i sklep', () => {
    const d = emptyList();
    expect(parseEntry(d, 'jajka')).toEqual({ name: 'jajka', qty: undefined, unit: undefined, stores: undefined });
    expect(parseEntry(d, 'jajka 10')).toMatchObject({ name: 'jajka', qty: 10 });
    expect(parseEntry(d, '10 jajek')).toMatchObject({ name: 'jajek', qty: 10 });
    expect(parseEntry(d, '2kg ziemniaki')).toMatchObject({ name: 'ziemniaki', qty: 2, unit: 'kg' });
    expect(parseEntry(d, 'ser żółty 30 dag')).toMatchObject({ name: 'ser żółty', qty: 30, unit: 'dag' });
    expect(parseEntry(d, 'mleko x3')).toMatchObject({ name: 'mleko', qty: 3 });
    expect(parseEntry(d, 'pół kg sera')).toMatchObject({ name: 'sera', qty: 0.5, unit: 'kg' });
    expect(parseEntry(d, 'kiełbasa w szubrycie')).toMatchObject({ name: 'kiełbasa', stores: ['szubryt'] });
    expect(parseEntry(d, 'jabłka warzywniak')).toMatchObject({ name: 'jabłka', stores: ['warzywniak'] });
    expect(parseEntry(d, 'kawa @internet')).toMatchObject({ name: 'kawa', stores: ['internet'] });
    expect(splitEntries('jajka, mleko 2; chleb\nmasło 1,5 kg')).toEqual(['jajka', 'mleko 2', 'chleb', 'masło 1,5 kg']);
  });

  it('zgaduje sklep po kategorii, domyślnie Biedronka', () => {
    const d = emptyList();
    expect(guessCategory(d, 'Pomidory')).toBe('warzywa');
    expect(guessCategory(d, 'makaron')).toBeUndefined();
    expect(guessCategory(d, 'mąka')).toBe('maka');
    expect(guessStores(d, undefined, 'pomidory')).toEqual(['biedronka', 'warzywniak']);
    expect(guessStores(d, undefined, 'schab')).toEqual(['szubryt']);
    expect(guessStores(d, undefined, 'płatki owsiane')).toEqual(['internet', 'biedronka']);
    expect(guessStores(d, undefined, 'herbata')).toEqual(['biedronka']);
  });

  it('pamięta sklep podany wprost i nie dubluje pozycji', () => {
    let d = add(emptyList(), 'kawa @internet');
    d = apply(d, buy(d, openItems(d)[0][0], 'internet', undefined, 5));
    d = add(d, 'kawa 2');
    const items = openItems(d);
    expect(items).toHaveLength(1);
    expect(items[0][1].stores).toBe('internet');
    d = add(d, 'kawa 3');
    expect(openItems(d)).toHaveLength(1);
    expect(openItems(d)[0][1].qty).toBe(3);
  });

  it('podpowiada ilość z historii', () => {
    let d = emptyList();
    for (const q of [10, 6, 10]) {
      d = add(d, `jajka ${q}`);
      d = apply(d, buy(d, openItems(d)[0][0], 'biedronka', undefined, q));
    }
    const pid = Object.keys(d.products!)[0];
    expect(suggestQty(d, pid)?.qty).toBe(10);
  });

  it('kupione w jednym sklepie znika z drugiego', () => {
    let d = add(emptyList(), 'pomidory');
    const [iid] = openItems(d)[0];
    d = apply(d, buy(d, iid, 'warzywniak'));
    expect(openItems(d)).toHaveLength(0);
    d = apply(d, unbuy(d, iid));
    expect(openItems(d)).toHaveLength(1);
    expect(Object.keys(d.hist!)).toHaveLength(0);
  });
});

describe('uwagi po zakupach', () => {
  const base = () => add(emptyList(), 'herbata, jajka 10, makaron 5, mleko 2, chleb, płatki owsiane');
  const run = (d: ListData, text: string) => {
    const items = openItems(d);
    const r = parseNotes(d, items, text);
    const by: Record<string, unknown> = {};
    for (const [iid, it] of items) by[d.products![it.p].name.toLowerCase()] = r.outcome[iid];
    return by;
  };

  it('przykład użytkownika', () => {
    const r = run(base(), 'nie było herbaty i jajek, a makaron tylko 2');
    expect(r).toEqual({
      herbata: { kind: 'missing' },
      jajka: { kind: 'missing' },
      makaron: { kind: 'partial', qty: 2 },
      mleko: { kind: 'bought' },
      chleb: { kind: 'bought' },
      'płatki owsiane': { kind: 'bought' },
    });
  });

  it('inne sformułowania', () => {
    expect(run(base(), 'brak mleka. chleb - nie było')).toMatchObject({ mleko: { kind: 'missing' }, chleb: { kind: 'missing' }, herbata: { kind: 'bought' } });
    expect(run(base(), 'Herbata też nie, jajek tylko 6')).toMatchObject({ herbata: { kind: 'missing' }, jajka: { kind: 'partial', qty: 6 } });
    expect(run(base(), 'nie kupiłam płatków owsianych ani chleba')).toMatchObject({ 'płatki owsiane': { kind: 'missing' }, chleb: { kind: 'missing' }, mleko: { kind: 'bought' } });
    expect(run(base(), 'tylko dwa makarony')).toMatchObject({ makaron: { kind: 'partial', qty: 2 } });
    expect(run(base(), 'nie było herbaty, reszta jest')).toMatchObject({ herbata: { kind: 'missing' }, jajka: { kind: 'bought' } });
  });

  it('zastosowanie: makaron zostaje z resztą 3', () => {
    let d = base();
    const items = openItems(d);
    const r = parseNotes(d, items, 'nie było herbaty i jajek, a makaron tylko 2');
    d = apply(d, applyOutcome(d, 'biedronka', r.outcome, 'nie było herbaty i jajek, a makaron tylko 2'));
    const left = openItems(d).map(([, it]) => `${d.products![it.p].name}:${it.qty ?? ''}`);
    expect(left.sort()).toEqual(['Herbata:', 'Jajka:10', 'Makaron:3']);
    expect(Object.values(d.notes!)).toHaveLength(1);
    expect(itemByName(d, 'makaron')[1].qty).toBe(3);
  });
});

describe('import', () => {
  it('pary kolumn → alejki, ostatnia do szubrytu', () => {
    const grid = readCsv('chleb;1;mleko;;schab;\nbułki;;jogurt;4;kiełbasa;0,5\n;;ser;;;');
    const secs = gridToSections(grid);
    expect(secs.map((s) => s.products.map((p) => p.name))).toEqual([['chleb', 'bułki'], ['mleko', 'jogurt', 'ser'], ['schab', 'kiełbasa']]);
    expect(secs[1].products[1]).toEqual({ name: 'jogurt', qty: 4 });
    let d = emptyList();
    d = apply(d, applyImport(d, { store: 'biedronka', sections: secs, sectionStore: ['biedronka', 'biedronka', 'szubryt'], replace: true, addQty: true }));
    expect(layoutOf(d, 'biedronka').map((s) => s.items.length)).toEqual([2, 3]);
    expect(layoutOf(d, 'szubryt')).toHaveLength(1);
    expect(openItems(d)).toHaveLength(3);
    const schab = Object.entries(d.products!).find(([, p]) => p.name === 'Schab')![0];
    expect(guessStores(d, schab, 'schab')).toEqual(['szubryt']);
    expect(guessStores(d, Object.entries(d.products!).find(([, p]) => p.name === 'Jogurt')![0], 'jogurt')).toEqual(['biedronka']);
  });
});

describe('synchronizacja', () => {
  it('dwa urządzenia widzą tę samą listę', async () => {
    const mem = new MemoryStore();
    const ls = () => {
      const m = new Map<string, string>();
      return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    };
    const id = 'abcdefghijkmnopqrstuvw';
    const a = new ListStore(id, mem.transport(), ls(), true);
    a.start();
    await new Promise((r) => setTimeout(r, 10));
    const b = new ListStore(id, mem.transport(), ls());
    b.start();
    await new Promise((r) => setTimeout(r, 10));
    expect(b.data?.stores?.biedronka).toBeTruthy();
    const r = addEntry(b.data!, parseEntry(b.data!, 'jajka 10'))!;
    b.apply(r.writes);
    await new Promise((r) => setTimeout(r, 10));
    expect(openItems(a.data!)).toHaveLength(1);
  });
});

describe('domyślny plan Biedronki (plik użytkownika)', () => {
  it('alejki, odstępy, mięsny w Szubrycie, zgadywanie sklepów', async () => {
    const { starterList } = await import('./defaults');
    const d = starterList();
    const b = layoutOf(d, 'biedronka');
    expect(b.map((s) => s.name)).toEqual(['Alejka 1', 'Alejka 2', 'Alejka 3', 'Alejka 4']);
    expect(b.map((s) => s.items.length)).toEqual([29, 29, 24, 22]);
    expect(b[0].gaps).toHaveLength(3);
    expect(layoutOf(d, 'szubryt').map((s) => s.name)).toEqual(['Mięsny']);
    const pid = (n: string) => Object.entries(d.products!).find(([, p]) => p.name === n)![0];
    expect(guessStores(d, pid('Ziemniaki'), 'ziemniaki')).toEqual(['biedronka', 'warzywniak']);
    expect(guessStores(d, pid('Schab'), 'schab')).toEqual(['szubryt']);
    expect(guessStores(d, pid('Mąka pszenna'), 'mąka pszenna')).toEqual(['biedronka', 'internet']);
    expect(guessStores(d, pid('Ryż'), 'ryż')).toEqual(['biedronka']);
    expect(guessStores(d, pid('Owocowa'), 'owocowa')).toEqual(['biedronka']);
    expect(guessStores(d, pid('Sok pomarańczowy'), 'sok')).toEqual(['biedronka']);
    expect(guessCategory(d, 'porcje rosołowe')).toBeUndefined();
    expect(Object.keys(d.products!)).toHaveLength(110);
    // „jajka” wpisane w Dodaj trafia na istniejący produkt z planu
    const r = addEntry(d, parseEntry(d, 'jajka 10'))!;
    expect(r.writes.some((w) => w.path.startsWith('products/'))).toBe(false);
  });
});

describe('odpowiedniki', () => {
  it('twaróg = ser biały: dodawanie, uwagi i łączenie produktów', () => {
    let d = add(emptyList(), 'twaróg');
    const tw = findProduct(d, 'twaróg')!;
    d = apply(d, setAliases(d, tw, ['ser biały', 'twarożek', 'Twaróg', 'ser biały']));
    expect(d.products![tw].alias).toBe('ser biały,twarożek');
    expect(findProduct(d, 'ser biały')).toBe(tw);
    expect(findProduct(d, 'sera białego')).toBe(tw);
    // „ser biały 2” nie dubluje pozycji, tylko ustawia ilość twarogu
    d = add(d, 'ser biały 2');
    expect(openItems(d)).toHaveLength(1);
    expect(itemByName(d, 'twaróg')[1].qty).toBe(2);
    // uwagi po zakupach rozpoznają odpowiednik
    const items = openItems(d);
    const r = parseNotes(d, items, 'nie było sera białego, reszta ok');
    expect(r.outcome[items[0][0]].kind).toBe('missing');

    // osobny produkt „Serek wiejski” łączony z twarogiem
    d = add(d, 'serek wiejski 3 @szubryt');
    const sw = findProduct(d, 'serek wiejski')!;
    d = apply(d, mergeProducts(d, tw, sw));
    expect(d.products![sw]).toBeUndefined();
    expect(d.products![tw].alias).toBe('ser biały,twarożek,Serek wiejski');
    expect(openItems(d)).toHaveLength(1);
    expect(openItems(d)[0][1].stores.split(',').sort()).toEqual(['biedronka', 'szubryt']);
    expect(findProduct(d, 'serek wiejski')).toBe(tw);
  });
});

describe('kolejność słów', () => {
  it('„ser w kostce żołty” to ten sam produkt co „Ser żółty w kostce” z planu', () => {
    let d = starterList();
    const planned = findProduct(d, 'Ser żółty w kostce')!;
    const before = Object.keys(d.products!).length;
    expect(findProduct(d, 'ser w kostce żołty')).toBe(planned);
    expect(findProduct(d, 'Żółty ser w kostce')).toBe(planned);
    d = add(d, 'Ser w kostce żołty');
    expect(Object.keys(d.products!).length).toBe(before);
    expect(openItems(d)[0][1].p).toBe(planned);
    // inne słowa albo inna liczba słów – nadal osobny produkt
    expect(findProduct(d, 'ser w plastrach żółty')).toBeUndefined();
    expect(findProduct(d, 'ser żółty')).not.toBe(planned);
  });
});
