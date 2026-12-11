// Dodawanie z listy: cały plan sklepu (domyślnie Biedronka) jako biała kartka, jak wydruk w „Kup” –
// stuknięcie zaznacza produkt jako potrzebny (pogrubiony), przy zaznaczonym − / + ustawia ilość.
// Drugi sposób obok wpisywania (AddScreen). Na komputerze cała lista mieści się na jednym ekranie (kolumny).
import { useMemo, useState, type ReactNode } from 'react';
import { catsSorted, layoutOf, namesOf, norm, storesSorted, type ListData } from '../model';
import { guessStores } from '../guess';
import { groupsOf, sectionForCategory } from '../shopview';
import { addEntry, removeItem, updateItem } from '../ops';
import { storeColor, type Ctx } from './common';

interface PickSection {
  id: string;
  name: string;
  /** produkty w kolejności; `gap` = odstęp przed (nowa grupa na półce) */
  rows: { pid: string; gap?: boolean }[];
}

/** Produkty sklepu ułożone jak w sklepie: plan (alejki) + produkty tego sklepu spoza planu wg kategorii. */
export function pickSections(d: ListData, store: string): PickSection[] {
  const layout = layoutOf(d, store);
  const inLayout = new Set(layout.flatMap((s) => s.items));
  const extra = Object.entries(d.products ?? {})
    .filter(([pid, p]) => !inLayout.has(pid) && guessStores(d, pid, p.name).includes(store))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'))
    .map(([pid]) => pid);
  if (layout.length) {
    const secs: PickSection[] = layout.map((s) => {
      const g = groupsOf(s);
      return { id: s.id, name: s.name, rows: s.items.map((pid, i) => ({ pid, gap: i > 0 && g.get(pid) !== g.get(s.items[i - 1]) })) };
    });
    const place = sectionForCategory(d, layout);
    const other: PickSection = { id: '_inne', name: 'Pozostałe', rows: [] };
    for (const pid of extra) {
      const si = place(pid);
      const sec = si === undefined ? other : secs[si];
      sec.rows.push({ pid, gap: si !== undefined && !sec.rows.some((r) => !inLayout.has(r.pid)) });
    }
    return [...secs, other].filter((s) => s.rows.length);
  }
  // sklep bez planu: grupy według kategorii
  const groups = new Map<string, PickSection>();
  for (const [id, c] of catsSorted(d)) groups.set(id, { id: 'cat-' + id, name: c.name, rows: [] });
  const rest: PickSection = { id: '_inne', name: 'Inne', rows: [] };
  for (const pid of extra) (groups.get(d.products![pid].cat ?? '') ?? rest).rows.push({ pid });
  return [...groups.values(), rest].filter((s) => s.rows.length);
}

const step = (v: number | undefined, dir: 1 | -1): number | undefined => {
  const n = (v ?? 0) + dir;
  return n <= 0 ? undefined : n;
};

export function PickList({ ctx, head }: { ctx: Ctx; head?: ReactNode }) {
  const { d, apply, toast } = ctx;
  const stores = storesSorted(d);
  const [store, setStore] = useState(() => (d.stores?.biedronka ? 'biedronka' : stores[0]?.[0] ?? ''));
  const [q, setQ] = useState('');
  const [onlyNeeded, setOnlyNeeded] = useState(false);

  const secs = useMemo(() => pickSections(d, store), [d, store]);
  // potrzebne teraz: produkt → pozycja na liście
  const open = new Map<string, string>();
  for (const [iid, it] of Object.entries(d.items ?? {})) if (!it.bought) open.set(it.p, iid);
  const nq = norm(q);
  const match = (pid: string) => !nq || namesOf(d.products?.[pid]).some((n) => norm(n).includes(nq));
  const shown = secs
    .map((s) => ({ ...s, rows: s.rows.filter((r) => match(r.pid) && (!onlyNeeded || open.has(r.pid))) }))
    .filter((s) => s.rows.length);
  const neededHere = secs.reduce((n, s) => n + s.rows.filter((r) => open.has(r.pid)).length, 0);

  const toggle = (pid: string) => {
    const name = d.products?.[pid]?.name ?? '';
    const iid = open.get(pid);
    if (iid) {
      const copy = d.items![iid];
      apply(removeItem(iid));
      toast(`Odznaczono: ${name}`, () => apply([{ path: `items/${iid}`, value: copy }]));
    } else {
      const r = addEntry(d, { name });
      if (r) apply(r.writes);
    }
  };
  const setQty = (iid: string, qty: number | undefined) => apply(updateItem(d, iid, { qty }, false));

  return (
    <div className="pick">
      <div className="pick-bar">
        {head}
        <div className="chips pick-stores">
          {stores.map(([id, s]) => (
            <button
              key={id}
              className={'chip store' + (store === id ? ' on' : '')}
              style={{ ['--sc' as string]: storeColor(id) }}
              onClick={() => setStore(id)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="pick-tools">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj na liście…" type="search" />
          <button className={'chip' + (onlyNeeded ? ' on' : '')} onClick={() => setOnlyNeeded(!onlyNeeded)}>
            Zaznaczone {neededHere}
          </button>
        </div>
      </div>
      <div className="paper pick-paper">
        <div className="paper-head">
          <b>{d.stores?.[store]?.name}</b>
          <span>{neededHere ? `zaznaczone: ${neededHere}` : 'stuknij, co trzeba kupić'}</span>
        </div>
        {shown.length === 0 ? (
          <p className="pick-empty">
            {secs.length ? 'Nic nie pasuje.' : 'Ten sklep nie ma jeszcze produktów. Dodaj je w Planer → Plan sklepu albo w „Wpisz”.'}
          </p>
        ) : (
          <div className="pick-cols">
            {shown.map((s) => (
              <section key={s.id} className="pick-sec">
                <h3>{s.name}</h3>
                <ul>
                  {s.rows.map((r) => {
                    const iid = open.get(r.pid);
                    const it = iid ? d.items![iid] : undefined;
                    return (
                      <li key={r.pid} className={(it ? 'need' : '') + (r.gap && !nq && !onlyNeeded ? ' gap' : '')}>
                        <button className="pick-main" onClick={() => toggle(r.pid)} aria-pressed={!!it}>
                          <span className="pbox">{it ? '✓' : ''}</span>
                          <span className="pname">{d.products?.[r.pid]?.name}</span>
                        </button>
                        {it && (
                          <span className="pq">
                            <button onClick={() => setQty(iid!, step(it.qty, -1))} aria-label="Mniej">
                              −
                            </button>
                            <b>
                              {it.qty ?? '–'}
                              {it.unit ? ` ${it.unit}` : ''}
                            </b>
                            <button onClick={() => setQty(iid!, step(it.qty, 1))} aria-label="Więcej">
                              +
                            </button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
