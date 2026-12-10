// Szybkie dopisywanie: rozbiór wpisu („jajka 10”, „2 kg ziemniaki w warzywniaku”),
// zgadywanie kategorii, sklepu i podpowiedź ilości z historii.
import {
  DEFAULT_STORE,
  csv,
  findProduct,
  layoutOf,
  norm,
  storesSorted,
  words,
  type ListData,
} from './model';
import { dictContained, dictLookup } from './dictionary';

export interface Entry {
  name: string;
  qty?: number;
  unit?: string;
  /** sklepy podane wprost we wpisie */
  stores?: string[];
}

const NUM_WORDS: Record<string, number> = {
  pol: 0.5,
  poltora: 1.5,
  jeden: 1,
  jedna: 1,
  jedno: 1,
  dwa: 2,
  dwie: 2,
  trzy: 3,
  cztery: 4,
  piec: 5,
  szesc: 6,
  siedem: 7,
  osiem: 8,
  dziewiec: 9,
  dziesiec: 10,
  tuzin: 12,
};

/** Jednostki: zapis w tekście (bez ogonków) → zapis na liście. */
const UNITS: [RegExp, string][] = [
  [/^(kg|kilo|kilogram\w*)$/, 'kg'],
  [/^(g|gr|gram\w*)$/, 'g'],
  [/^(dag|dkg|deko)$/, 'dag'],
  [/^(l|litr\w*)$/, 'l'],
  [/^ml$/, 'ml'],
  [/^(szt|sztuk\w*)$/, 'szt'],
  [/^(op|opak\w*)$/, 'op'],
  [/^(paczk\w*|paczek)$/, 'paczka'],
  [/^(puszk\w*|puszek)$/, 'puszka'],
  [/^(but|butel\w*)$/, 'but'],
  [/^(sloik\w*)$/, 'słoik'],
  [/^(kostk\w*|kostek)$/, 'kostka'],
  [/^(pecz\w*|peczek)$/, 'pęczek'],
  [/^(bochen\w*|bochenk\w*)$/, 'bochenek'],
  [/^(karton\w*)$/, 'karton'],
  [/^(zgrzew\w*)$/, 'zgrzewka'],
  [/^(worek|work\w*)$/, 'worek'],
];

export function parseNumber(tok: string): number | undefined {
  const t = norm(tok).replace(/^x/, '');
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split('/').map(Number);
    return b ? a / b : undefined;
  }
  return NUM_WORDS[t];
}

export function parseUnit(tok: string): string | undefined {
  const t = norm(tok).replace(/\.$/, '');
  for (const [re, u] of UNITS) if (re.test(t)) return u;
  return undefined;
}

/** Sklep pasujący do słowa („szubryt”, „szubrycie”, „warzywniaka”, „bied”, „neta”). */
export function storeForWord(d: ListData, tok: string): string | undefined {
  const t = norm(tok).replace(/^@/, '');
  if (t.length < 3) return undefined;
  for (const [id, s] of storesSorted(d)) {
    const n = norm(s.name);
    const nw = n.replace(/\s+/g, '');
    if (t === nw || t === id) return id;
    // początek nazwy (min. 4 litery) albo odmiana: szubrycie, warzywniaku, biedronce, internecie
    if (t.length >= 4 && nw.startsWith(t)) return id;
    let l = 0;
    while (l < t.length && l < nw.length && t[l] === nw[l]) l++;
    if (l >= 5 && l >= nw.length - 2) return id;
  }
  if (t === 'net' || t === 'necie' || t === 'neta' || t === 'online') {
    const net = storesSorted(d).find(([id, s]) => id === 'internet' || norm(s.name) === 'internet');
    return net?.[0];
  }
  return undefined;
}

/** Rozbija wpis na kilka produktów: „jajka, mleko 2; chleb” (przecinek dziesiętny „1,5 kg” zostaje). */
export function splitEntries(text: string): string[] {
  return text
    .split(/\n|;|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Jeden wpis: nazwa + ilość + jednostka + sklep(y). */
export function parseEntry(d: ListData, text: string): Entry {
  const raw = text.trim().replace(/(\d)(?=[a-ząćęłńóśźż]{1,6}\b)/gi, '$1 '); // „2kg” → „2 kg”
  let toks = raw.split(/\s+/).filter(Boolean);
  const stores: string[] = [];
  let qty: number | undefined;
  let unit: string | undefined;

  // sklepy: „@szubryt”, „w szubrycie”, „(warzywniak)”, „szubryt” na końcu
  const keep: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i].replace(/^[([]|[)\]]$/g, '');
    const explicit = tok.startsWith('@');
    const prev = norm(toks[i - 1] ?? '');
    const s = storeForWord(d, tok);
    const atEnd = i === toks.length - 1 || storeForWord(d, toks[i + 1] ?? '') !== undefined;
    if (s && (explicit || ['w', 'z', 'do', 'ze', 'we', 'i', 'lub', 'albo'].includes(prev) || (atEnd && i > 0))) {
      stores.push(s);
      if (['w', 'z', 'do', 'ze', 'we', 'i', 'lub', 'albo'].includes(prev) && keep.length && norm(keep[keep.length - 1]) === prev)
        keep.pop();
      continue;
    }
    keep.push(toks[i]);
  }
  toks = keep;

  // ilość: na początku („2 kg ziemniaki”, „10 jajek”) albo na końcu („jajka 10”, „mleko x2”, „ser 30 dag”)
  const takeQty = (at: number): number => {
    const n = parseNumber(toks[at] ?? '');
    if (n === undefined) return 0;
    const u = parseUnit(toks[at + 1] ?? '');
    qty = n;
    if (u) unit = u;
    return u ? 2 : 1;
  };
  if (toks.length > 1) {
    const front = takeQty(0);
    if (front) toks = toks.slice(front);
    else {
      // od końca: „… 30 dag”, „… 10”, „… x2”, „… 2 szt”
      const n = toks.length;
      if (n >= 3 && parseNumber(toks[n - 2]) !== undefined && parseUnit(toks[n - 1])) {
        qty = parseNumber(toks[n - 2]);
        unit = parseUnit(toks[n - 1]);
        toks = toks.slice(0, n - 2);
      } else if (parseNumber(toks[n - 1]) !== undefined && !NUM_WORDS[norm(toks[n - 1])]) {
        qty = parseNumber(toks[n - 1]);
        toks = toks.slice(0, n - 1);
      }
    }
  } else if (toks.length === 1 && /^x?\d/.test(toks[0])) {
    // sam numer – to nie produkt
  }
  const name = toks.join(' ').replace(/^[-–•*]\s*/, '').trim();
  return { name, qty, unit, stores: stores.length ? [...new Set(stores)] : undefined };
}

/** Kategoria po nazwie (słowa kluczowe kategorii; słowo nazwy może mieć najwyżej 3 litery więcej). */
export function guessCategory(d: ListData, name: string): string | undefined {
  const has = (c: string | undefined) => (c && d.cats?.[c] ? c : undefined);
  // 1. słownik: cała nazwa („ser biały”, „pomidory krojone”, „pomidr”)
  const whole = has(dictLookup(name)?.cat);
  if (whole) return whole;
  // 2. słowa kluczowe kategorii (także kategorii dodanych w planerze)
  const byWords = guessByWords(d, name);
  // 3. słownik: produkt zawarty w nazwie („pomidory koktajlowe z gałązką” → warzywa)
  return byWords ?? has(dictContained(name)?.cat);
}

function guessByWords(d: ListData, name: string): string | undefined {
  const ws = words(name);
  let best: { id: string; len: number } | undefined;
  for (const [id, c] of Object.entries(d.cats ?? {})) {
    const nots = csv(c.not).map(norm).filter(Boolean);
    if (nots.some((n) => ws.some((w) => w.startsWith(n)))) continue;
    for (const kw of csv(c.words)) {
      const k = norm(kw);
      if (!k) continue;
      for (const w of ws) {
        const extra = w.length - k.length;
        if (!w.startsWith(k) || extra > (k.length <= 3 ? 1 : 3)) continue;
        // przymiotniki: „sok pomarańczowy”, „herbata owocowa” to nie owoce
        if (extra > 0 && /(owy|owa|owe|owych|owej|owym|owo)$/.test(w)) continue;
        if (!best || k.length > best.len) best = { id, len: k.length };
      }
    }
  }
  return best?.id;
}

/**
 * Istniejący produkt dla wpisu: po nazwie i odpowiednikach (`findProduct`), a gdy go nie ma –
 * przez słownik („kartofle” → Ziemniaki, „ser biały” → Twaróg).
 */
export function resolveProduct(d: ListData, name: string): string | undefined {
  const found = findProduct(d, name);
  if (found) return found;
  const e = dictLookup(name);
  if (!e) return undefined;
  for (const n of e.names) {
    const pid = findProduct(d, n);
    if (pid) return pid;
  }
  return undefined;
}

/** Nazwa nowego produktu: główna nazwa ze słownika („kartofle” → „Ziemniaki”), inaczej to, co wpisano. */
export function canonicalName(name: string): string {
  return dictLookup(name)?.name ?? name;
}

/** Sklepy, w których najpewniej kupimy produkt. Nigdy pusto (w ostateczności Biedronka). */
export function guessStores(d: ListData, pid: string | undefined, name: string): string[] {
  const valid = (ids: string[]) => ids.filter((s) => d.stores?.[s]);
  const p = pid ? d.products?.[pid] : undefined;
  // 1. przypisane w planerze / zapamiętane
  const own = valid(csv(p?.stores));
  if (own.length) return own;
  // 2. plan sklepu + kategoria razem (ziemniaki w planie Biedronki → Biedronka + Warzywniak)
  const order = storesSorted(d).map(([id]) => id);
  const inLayout = pid ? order.filter((s) => layoutOf(d, s).some((sec) => sec.items.includes(pid))) : [];
  const cat = p?.cat ?? guessCategory(d, name);
  const byCat = valid(csv(cat ? d.cats?.[cat]?.stores : undefined));
  if (inLayout.length) return order.filter((s) => inLayout.includes(s) || byCat.includes(s));
  // 3. kategoria
  if (byCat.length) return byCat;
  // 4. gdzie ostatnio kupowany
  if (pid) {
    const last = Object.values(d.hist ?? {})
      .filter((h) => h.p === pid && d.stores?.[h.store])
      .sort((a, b) => b.at - a.at)[0];
    if (last) return [last.store];
  }
  // 5. domyślnie Biedronka
  if (d.stores?.[DEFAULT_STORE]) return [DEFAULT_STORE];
  const first = storesSorted(d)[0];
  return first ? [first[0]] : [];
}

/** Podpowiedź ilości: najczęstsza ilość z ostatnich zakupów (remis → nowsza). */
export function suggestQty(d: ListData, pid: string | undefined): { qty: number; unit?: string } | undefined {
  if (!pid) return undefined;
  const past = Object.values(d.hist ?? {})
    .filter((h) => h.p === pid && typeof h.qty === 'number' && h.qty > 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
  if (!past.length) return undefined;
  const count = new Map<number, number>();
  for (const h of past) count.set(h.qty!, (count.get(h.qty!) ?? 0) + 1);
  let best = past[0].qty!;
  for (const h of past) if (count.get(h.qty!)! > count.get(best)!) best = h.qty!;
  return { qty: best, unit: d.products?.[pid]?.unit };
}
