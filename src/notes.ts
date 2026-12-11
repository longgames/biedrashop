// Uwagi po zakupach: „nie było herbaty i jajek, a makaron tylko 2”.
// Z tekstu wyciągamy, czego nie kupiono i co kupiono tylko częściowo – reszta listy jest kupiona.
// Wynik to propozycja – użytkownik ją ogląda, poprawia i akceptuje.
import { matchAt, namesOf, words, type Item, type ListData } from './model';
import { parseNumber, parseUnit } from './guess';
import { dictLookup } from './dictionary';

export type Outcome = { kind: 'bought' } | { kind: 'missing' } | { kind: 'partial'; qty: number };

export interface NotesResult {
  /** id pozycji → wynik (każda pozycja z listy dostaje wynik) */
  outcome: Record<string, Outcome>;
  /** pozycje, o których była mowa w uwagach */
  mentioned: string[];
}

type Tok = { w: string; brk: boolean };

/** Słowa i granice zdań („.”, „;”, nowa linia, „a”, „ale”…). */
function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  const parts = text.split(/([.;!?\n]+)/);
  for (const part of parts) {
    if (/^[.;!?\n]+$/.test(part)) {
      out.push({ w: '', brk: true });
      continue;
    }
    for (const w of words(part)) out.push({ w, brk: false });
  }
  return out;
}

const NEG_START = (t: string[], i: number): number => {
  const a = t[i] ?? '';
  const b = t[i + 1] ?? '';
  if (a === 'nie' && /^(bylo|byl|byla|byly|ma|mieli|mialy|mial|miala|kupil|kupila|kupilem|kupilam|kupilismy|kupilysmy|kupiono|wzial|wziela|wzialem|wzielam|wzielismy|dostal|dostala|dostalem|dostalam|znalazl|znalazla|znalazlem|znalazlam|udalo|starczylo|dowiezli|przyszl|przyszla|przyszlo)/.test(b))
    return 2;
  if (/^(brak|brakowalo|braklo|zabraklo|zabrakl|zapomnial|zapomnielismy|bez)/.test(a)) return 1;
  if (a === 'nie' && b === 'kupione') return 2;
  return 0;
};

/** Słowa kończące listę braków: „…, a makaron tylko 2”, „reszta jest”. */
const BREAK = /^(a|ale|natomiast|reszta|pozostale|wszystko|reszte|kupilam|kupilem|kupilismy|wzielam|wzialem|jest|sa)$/;

const ONLY = /^(tylko|jedynie|ledwo|bylo|byl|byla|byly|kupilam|kupilem|wzielam|wzialem|kupione|wziete|sztuk|szt|x)$/;

/** Ilość tuż po nazwie: „makaron tylko 2”, „makaron 2 szt”, „mleka było tylko dwa”. */
function qtyAfter(t: string[], at: number): number | undefined {
  for (let i = at; i < Math.min(t.length, at + 4); i++) {
    const n = parseNumber(t[i]);
    if (n !== undefined) return n;
    if (!ONLY.test(t[i])) return undefined;
  }
  return undefined;
}

/** Ilość tuż przed nazwą: „tylko 2 makarony”, „2 kg ziemniaków”. */
function qtyBefore(t: string[], at: number): number | undefined {
  let i = at - 1;
  if (i >= 0 && parseUnit(t[i]) && parseNumber(t[i]) === undefined) i--;
  const n = i >= 0 ? parseNumber(t[i]) : undefined;
  if (n === undefined) return undefined;
  // „nie było 2 jajek” – liczba należy do braku, ale i tak to częściowo; zostawiamy
  return n;
}

export function parseNotes(d: ListData, items: [string, Item][], text: string): NotesResult {
  const outcome: Record<string, Outcome> = {};
  for (const [id] of items) outcome[id] = { kind: 'bought' };
  const mentioned: string[] = [];
  const toks = tokenize(text);
  // nazwa produktu i jego odpowiedniki („twaróg” = „ser biały”)
  const names = items
    .flatMap(([id, it]) => {
      const p = d.products?.[it.p];
      // też nazwy ze słownika: „herbaty” = Herbata czarna, „mleka” = Mleko świeże
      const all = new Set([...namesOf(p), ...(p ? dictLookup(p.name)?.names ?? [] : [])]);
      return [...all].map((n) => ({ id, it, w: words(n) }));
    })
    .filter((x) => x.w.length);
  // dłuższe nazwy najpierw („mleko kokosowe” przed „mleko”)
  names.sort((a, b) => b.w.length - a.w.length);

  // ciągi słów między granicami zdań
  let seg: string[] = [];
  const segments: string[][] = [];
  for (const tk of toks) {
    if (tk.brk) {
      if (seg.length) segments.push(seg);
      seg = [];
    } else seg.push(tk.w);
  }
  if (seg.length) segments.push(seg);

  for (const t of segments) {
    let neg = false;
    for (let i = 0; i < t.length; ) {
      const ns = NEG_START(t, i);
      if (ns) {
        neg = true;
        i += ns;
        continue;
      }
      if (BREAK.test(t[i])) {
        neg = false;
        i++;
        continue;
      }
      const hit = names.find((n) => matchAt(n.w, t, i) > 0);
      if (!hit) {
        i++;
        continue;
      }
      const end = i + hit.w.length;
      const after = qtyAfter(t, end);
      const before = qtyBefore(t, i);
      // „herbata – nie było”, „jajka też nie”
      const post =
        !neg &&
        ((t[end] === 'nie' && (end + 1 >= t.length || NEG_START(t, end) > 0 || ['bylo', 'ma', 'kupione'].includes(t[end + 1] ?? ''))) ||
          ((t[end] === 'tez' || t[end] === 'rowniez') && t[end + 1] === 'nie') ||
          /^(brak|zabraklo|braklo)$/.test(t[end] ?? ''));
      const qty = after ?? before;
      const total = hit.it.qty;
      let o: Outcome;
      if (qty !== undefined && !(neg && after === undefined && before === undefined)) {
        if (qty <= 0) o = { kind: 'missing' };
        else if (total !== undefined && qty < total) o = { kind: 'partial', qty };
        else o = { kind: 'bought' };
        neg = false; // „nie było herbaty, makaron tylko 2” – ilość kończy listę braków
      } else if (neg || post) o = { kind: 'missing' };
      else o = { kind: 'bought' };
      outcome[hit.id] = o;
      if (!mentioned.includes(hit.id)) mentioned.push(hit.id);
      i = end;
    }
  }
  return { outcome, mentioned };
}

/** Krótki opis wyniku dla podglądu. */
export function describeOutcome(o: Outcome, it: Item): string {
  if (o.kind === 'missing') return 'nie kupione – zostaje na liście';
  if (o.kind === 'partial') {
    const left = (it.qty ?? 0) - o.qty;
    return `kupione ${o.qty}${it.unit ? ' ' + it.unit : ''}, zostaje ${Math.round(left * 100) / 100}`;
  }
  return 'kupione';
}

