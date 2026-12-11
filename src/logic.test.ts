import { describe, expect, it } from 'vitest';
import { starterList } from './defaults';
import { emptyList, openItems, layoutOf, findProduct, sameWord, type ListData } from './model';
import { parseEntry, splitEntries, guessStores, guessCategory, suggestQty, resolveProduct } from './guess';
import { storeView } from './shopview';
import { addEntry, buy, applyOutcome, unbuy, setAliases, mergeProducts, migrateCats } from './ops';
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
    expect(guessCategory(d, 'makaron')).toBe('makaron'); // makaron ≠ mąka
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
      'herbata czarna': { kind: 'missing' },
      jajka: { kind: 'missing' },
      makaron: { kind: 'partial', qty: 2 },
      'mleko świeże': { kind: 'bought' },
      chleb: { kind: 'bought' },
      'płatki owsiane': { kind: 'bought' },
    });
  });

  it('inne sformułowania', () => {
    expect(run(base(), 'brak mleka. chleb - nie było')).toMatchObject({ 'mleko świeże': { kind: 'missing' }, chleb: { kind: 'missing' }, 'herbata czarna': { kind: 'bought' } });
    expect(run(base(), 'Herbata też nie, jajek tylko 6')).toMatchObject({ 'herbata czarna': { kind: 'missing' }, jajka: { kind: 'partial', qty: 6 } });
    expect(run(base(), 'nie kupiłam płatków owsianych ani chleba')).toMatchObject({ 'płatki owsiane': { kind: 'missing' }, chleb: { kind: 'missing' }, 'mleko świeże': { kind: 'bought' } });
    expect(run(base(), 'tylko dwa makarony')).toMatchObject({ makaron: { kind: 'partial', qty: 2 } });
    expect(run(base(), 'nie było herbaty, reszta jest')).toMatchObject({ 'herbata czarna': { kind: 'missing' }, jajka: { kind: 'bought' } });
  });

  it('zastosowanie: makaron zostaje z resztą 3', () => {
    let d = base();
    const items = openItems(d);
    const r = parseNotes(d, items, 'nie było herbaty i jajek, a makaron tylko 2');
    d = apply(d, applyOutcome(d, 'biedronka', r.outcome, 'nie było herbaty i jajek, a makaron tylko 2'));
    const left = openItems(d).map(([, it]) => `${d.products![it.p].name}:${it.qty ?? ''}`);
    expect(left.sort()).toEqual(['Herbata czarna:', 'Jajka:10', 'Makaron:3']);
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
    expect(guessCategory(d, 'porcje rosołowe')).toBe('mieso');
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

// Kategorie produktów planu Biedronki – decyzje użytkownika z 10.12
const PLAN_CATS: Record<string, string> = {
  "Ziemniaki": 'warzywa',
  "Buraki": 'warzywa',
  "Marchewka": 'warzywa',
  "Pietruszka": 'warzywa',
  "Seler": 'warzywa',
  "Por": 'warzywa',
  "Cebula": 'warzywa',
  "Czosnek": 'warzywa',
  "Pomidory": 'warzywa',
  "Pomidorki": 'warzywa',
  "Papryka": 'warzywa',
  "Ogórek": 'warzywa',
  "sałata": 'warzywa',
  "kapusta pekinska": 'warzywa',
  "dynia": 'warzywa',
  "Banany": 'warzywa',
  "Jabłka": 'warzywa',
  "Pomarańcze": 'warzywa',
  "Mandarynki": 'warzywa',
  "Cytryny": 'warzywa',
  "lubczyk": 'przyprawy',
  "oregano": 'przyprawy',
  "majeranek": 'przyprawy',
  "Sól": 'przyprawy',
  "bazylia": 'przyprawy',
  "Kawa": 'kawa',
  "Herbata czarna": 'kawa',
  "Earl grey": 'kawa',
  "Owocowa": 'kawa',
  "filtry do kawy": 'kawa',
  "Kiełbasa ogniskowa": 'wedlinyb',
  "wędlina": 'wedlinyb',
  "Żywiecka": 'wedlinyb',
  "Parówki": 'wedlinyb',
  "Ser żółty w kostce": 'nabial',
  "ser żółty plastry": 'nabial',
  "Ser pleśniowy": 'nabial',
  "Ser topiony": 'nabial',
  "Serki do smarowania": 'nabial',
  "Twaróg": 'nabial',
  "Serek w kubełku": 'nabial',
  "Masło": 'nabial',
  "Mleko świeże": 'nabial',
  "Mleko UHT": 'nabial',
  "Śmietana": 'nabial',
  "Jogurt": 'nabial',
  "ser feta": 'nabial',
  "Jajka": 'nabial',
  "Drożdże": 'nabial',
  "chrzan": 'sloiki',
  "Majonez": 'sloiki',
  "Keczup": 'sloiki',
  "Musztarda": 'sloiki',
  "Pesto": 'sloiki',
  "Pomidory suszone": 'sloiki',
  "Olej rzepakowy": 'sloiki',
  "Olej z pestek win.": 'sloiki',
  "Oliwa z oliwek": 'sloiki',
  "Passata": 'sloiki',
  "Pomidory krojone": 'sloiki',
  "Kukurydza": 'sloiki',
  "Ananas": 'sloiki',
  "Fasola biała": 'sloiki',
  "Fasola czerwona": 'sloiki',
  "Tuńczyk": 'sloiki',
  "groszek": 'sloiki',
  "Mąka pszenna": 'maka',
  "Mąka żytnia": 'maka',
  "Musli": 'platki',
  "Crunchy": 'platki',
  "Płatki kukurydziane": 'platki',
  "Chipsy": 'slodycze',
  "Pringles": 'slodycze',
  "Ciastka duże": 'slodycze',
  "Ciastka małe": 'slodycze',
  "kakao": 'kawa',
  "cukier": 'maka',
  "Ryż": 'makaron',
  "Spaghetti": 'makaron',
  "Rurki": 'makaron',
  "makaron rosołowy": 'makaron',
  "Wstążki": 'makaron',
  "Kasza jęczmienna": 'makaron',
  "Pęczak": 'makaron',
  "Gryczana": 'makaron',
  "Kasza manna": 'makaron',
  "Piwo": 'napoje',
  "Spirytus": 'napoje',
  "Sok pomarańczowy": 'napoje',
  "Bułki": 'pieczywo',
  "Chleb": 'pieczywo',
  "Bułka tarta": 'pieczywo',
  "Papier toaletowy": 'chemia',
  "Ręczniki": 'chemia',
  "Kwiatki do kibla": 'chemia',
  "Tabletki zmywarka": 'chemia',
  "chusteczki 100": 'chemia',
  "chusteczki 10x10": 'chemia',
  "Szpinak mrożony": 'mrozonki',
  "Mix warzyw": 'mrozonki',
  "Brokuł mrożony": 'mrozonki',
  "fasolka mrozona": 'mrozonki',
  "pizza": 'mrozonki',
  "pierogi": 'mrozonki',
  "mielone": 'mieso',
  "karkówka": 'mieso',
  "schab": 'mieso',
  "kurczak pierś": 'mieso',
  "porcje rosołowe": 'mieso',
  "szynka": 'mieso',
};

describe('wbudowane kategorie i słownik', () => {
  it('każdy produkt z planu ma kategorię uzgodnioną z użytkownikiem', () => {
    const d = starterList();
    const wrong: string[] = [];
    const want = new Map(Object.entries(PLAN_CATS).map(([k, v]) => [k.toLowerCase(), v]));
    for (const p of Object.values(d.products!)) if (want.get(p.name.toLowerCase()) !== p.cat) wrong.push(`${p.name}: ${p.cat} ≠ ${want.get(p.name.toLowerCase())}`);
    expect(wrong).toEqual([]);
    expect(Object.keys(d.products!)).toHaveLength(110);
  });

  it('słownik: inne nazwy, literówki, nowe produkty', () => {
    let d = starterList();
    const pid = (n: string) => findProduct(d, n)!;
    expect(resolveProduct(d, 'kartofle')).toBe(pid('Ziemniaki'));
    expect(resolveProduct(d, 'pomidr')).toBe(pid('Pomidory'));
    expect(resolveProduct(d, 'ser biały')).toBe(pid('Twaróg'));
    expect(resolveProduct(d, 'ketchup')).toBe(pid('Keczup'));
    expect(resolveProduct(d, 'mlekko')).toBe(pid('Mleko świeże'));
    expect(resolveProduct(d, 'ser żółty w kosce')).toBe(pid('Ser żółty w kostce'));
    // pomidory ≠ pomidorki, mąka ≠ makaron, cukier ≠ cukinia
    expect(resolveProduct(d, 'pomidorki')).toBe(pid('Pomidorki'));
    expect(sameWord('maka', 'makaron')).toBe(false);
    expect(sameWord('cukier', 'cukinia')).toBe(false);
    expect(sameWord('maka', 'maki')).toBe(true);
    // nowe produkty dostają kategorię i główną nazwę ze słownika
    d = add(d, 'masło orzechowe, mleko owsiane, rukola, paluszki rybne, szprotki, krakowska, kiełbasa');
    const cat = (n: string) => d.products![findProduct(d, n)!]?.cat;
    expect(cat('masło orzechowe')).toBe('sloiki');
    expect(cat('mleko owsiane')).toBe('sloiki');
    expect(cat('rukola')).toBe('warzywa');
    expect(cat('paluszki rybne')).toBe('mrozonki');
    expect(cat('szprotki')).toBe('sloiki');
    expect(cat('krakowska')).toBe('wedlinyb');
    expect(cat('kiełbasa')).toBe('mieso');
    expect(findProduct(d, 'masło orzechowe')).not.toBe(pid('Masło'));
    const e = emptyList();
    expect(addEntry(e, parseEntry(e, 'kartofle 2 kg'))!.writes[0].value).toMatchObject({ name: 'Ziemniaki', cat: 'warzywa' });
    expect(guessStores(e, undefined, 'krakowska')).toEqual(['biedronka']);
    expect(guessStores(e, undefined, 'musli')).toEqual(['internet', 'biedronka']);
  });

  it('produkt spoza planu trafia do alejki ze swoją kategorią; sklep bez planu – grupy kategorii', () => {
    let d = add(starterList(), 'rukola, płyn do naczyń, coś dziwnego');
    const secs = storeView(d, 'biedronka');
    const where = (n: string) => secs.find((s) => s.rows.some((r) => r.name === n))?.name;
    expect(where('Rukola')).toBe(where('Ziemniaki') ?? 'Alejka 1');
    expect(where('Płyn do naczyń')).toBe(layoutOf(d, 'biedronka').find((s) => s.items.includes(findProduct(d, 'Papier toaletowy')!))!.name);
    expect(where('Coś dziwnego')).toBe('Pozostałe');
    d = add(d, 'pietruszka @warzywniak, banany @warzywniak');
    const w = storeView(d, 'warzywniak');
    expect(w.map((s) => s.name)).toEqual(['Warzywa i owoce']);
    expect(w[0].rows.map((r) => r.name).sort()).toEqual(['Banany', 'Pietruszka', 'Rukola']);
  });

  it('starsza lista dostaje nowe kategorie', () => {
    let d = add(emptyList(), 'kiełbasa ogniskowa, płatki owsiane, jogurt');
    // tak wyglądała lista przed 10.12
    d = { ...d, meta: { created: 1 }, cats: { warzywa: d.cats!.warzywa, mieso: d.cats!.mieso, maka: { ...d.cats!.maka, name: 'Mąka i płatki' } } };
    for (const p of Object.values(d.products!)) delete p.cat;
    d.products![findProduct(d, 'kiełbasa ogniskowa')!].cat = 'mieso';
    d = apply(d, migrateCats(d));
    expect(Object.keys(d.cats!)).toHaveLength(15);
    expect(d.cats!.maka.name).toBe('Mąka i cukier');
    expect(d.products![findProduct(d, 'kiełbasa ogniskowa')!].cat).toBe('wedlinyb');
    expect(d.products![findProduct(d, 'płatki owsiane')!].cat).toBe('platki');
    expect(d.products![findProduct(d, 'jogurt')!].cat).toBe('nabial');
    expect(migrateCats(d)).toEqual([]);
  });
});

describe('Dodaj → Z listy', () => {
  it('plan sklepu z produktami spoza planu, sklep bez planu wg kategorii', async () => {
    const { pickSections } = await import('./ui/PickList');
    let d = add(starterList(), 'rukola, coś dziwnego');
    const b = pickSections(d, 'biedronka');
    expect(b.map((s) => s.name)).toEqual(['Alejka 1', 'Alejka 2', 'Alejka 3', 'Alejka 4', 'Pozostałe']);
    expect(b[0].rows.map((r) => d.products![r.pid].name)).toContain('Rukola');
    expect(b.reduce((n, s) => n + s.rows.length, 0)).toBe(104 + 2);
    expect(pickSections(d, 'szubryt').map((s) => s.name)).toEqual(['Mięsny']);
    d = add(d, 'banany @warzywniak');
    const w = pickSections(d, 'warzywniak');
    expect(w[0].name).toBe('Warzywa i owoce');
    expect(w[0].rows.length).toBeGreaterThan(20);
  });
});
