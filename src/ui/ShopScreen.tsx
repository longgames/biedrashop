// Tryb „Kup”: wydruk listy dla sklepu, zakupy z telefonem (odhaczanie), uwagi po zakupach.
import { useEffect, useMemo, useState } from 'react';
import { csv, fmtQty, storesSorted, type Item } from '../model';
import { buy, unbuy, applyOutcome, addNote } from '../ops';
import { parseNotes, describeOutcome, type Outcome } from '../notes';
import { storeView, fullSheet, type ViewRow } from '../shopview';
import { Sheet, Stepper, storeColor, type Ctx } from './common';
import { IconCheckList, IconNote, IconPrint } from './icons';

type Mode = 'shop' | 'print' | 'after';

const STORE_KEY = 'zakupownik-shop-store';
const MODE_KEY = 'zakupownik-shop-mode';

export function ShopScreen({ ctx }: { ctx: Ctx }) {
  const { d } = ctx;
  const stores = storesSorted(d);
  const [store, setStore] = useState<string>(() => localStorage.getItem(STORE_KEY) ?? 'biedronka');
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode) || 'print');
  const sid = d.stores?.[store] ? store : (stores[0]?.[0] ?? '');
  useEffect(() => localStorage.setItem(STORE_KEY, sid), [sid]);
  useEffect(() => localStorage.setItem(MODE_KEY, mode), [mode]);

  const counts = new Map<string, number>();
  for (const it of Object.values(d.items ?? {})) if (!it.bought) for (const s of csv(it.stores)) counts.set(s, (counts.get(s) ?? 0) + 1);

  return (
    <div className="screen shop-screen">
      <div className="chips store-pick no-print">
        {stores.map(([id, s]) => (
          <button
            key={id}
            className={'chip store big' + (sid === id ? ' on' : '')}
            style={{ ['--sc' as string]: storeColor(id) }}
            onClick={() => setStore(id)}
          >
            {s.name} <span className="count">{counts.get(id) ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="seg no-print" role="tablist">
        <button className={mode === 'print' ? 'on' : ''} onClick={() => setMode('print')}>
          <IconPrint size={18} /> Drukuj
        </button>
        <button className={mode === 'shop' ? 'on' : ''} onClick={() => setMode('shop')}>
          <IconCheckList size={18} /> W sklepie
        </button>
        <button className={mode === 'after' ? 'on' : ''} onClick={() => setMode('after')}>
          <IconNote size={18} /> Po zakupach
        </button>
      </div>
      {sid && mode === 'print' && <PrintView ctx={ctx} store={sid} />}
      {sid && mode === 'shop' && <InStore ctx={ctx} store={sid} />}
      {sid && mode === 'after' && <AfterShopping ctx={ctx} store={sid} />}
    </div>
  );
}

// ---------- zakupy z telefonem ----------

function InStore({ ctx, store }: { ctx: Ctx; store: string }) {
  const { d, apply, toast } = ctx;
  const [alpha, setAlpha] = useState(false);
  const [only, setOnly] = useState<string | null>(null);
  const [partial, setPartial] = useState<ViewRow | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const secs = storeView(d, store, { alpha });
  // przełącznik A→Z przy pierwszej grupie spoza planu (Pozostałe albo kategorie w sklepie bez planu)
  const sortAt = secs.find((s) => s.id === '_inne' || s.id.startsWith('cat-'))?.id;
  const left = secs.reduce((n, s) => n + s.rows.filter((r) => !r.bought).length, 0);
  const done = secs.reduce((n, s) => n + s.rows.filter((r) => r.bought).length, 0);
  const shown = only ? secs.filter((s) => s.id === only) : secs;

  const toggle = (r: ViewRow) => {
    if (r.bought) apply(unbuy(d, r.iid));
    else apply(buy(d, r.iid, store));
  };
  const buySection = (rows: ViewRow[]) => {
    const todo = rows.filter((r) => !r.bought);
    let cur = d;
    for (const r of todo) {
      apply(buy(cur, r.iid, store));
      cur = ctx.list.data ?? cur;
    }
    toast(`Zaznaczono ${todo.length}`, () => {
      let c = ctx.list.data!;
      for (const r of todo) {
        apply(unbuy(c, r.iid));
        c = ctx.list.data ?? c;
      }
    });
  };

  return (
    <div className="instore">
      <div className="progress">
        <div className="bar" style={{ width: `${left + done ? (100 * done) / (left + done) : 0}%` }} />
        <span>
          {left ? `Zostało ${left}` : 'Wszystko kupione!'}
          {done ? ` · kupione ${done}` : ''}
        </span>
      </div>
      {secs.length > 1 && (
        <div className="chips filters">
          <button className={'chip' + (!only ? ' on' : '')} onClick={() => setOnly(null)}>
            Wszystkie
          </button>
          {secs.map((s) => (
            <button key={s.id} className={'chip' + (only === s.id ? ' on' : '')} onClick={() => setOnly(only === s.id ? null : s.id)}>
              {s.name} · {s.rows.filter((r) => !r.bought).length || '✓'}
            </button>
          ))}
        </div>
      )}
      {secs.length === 0 && <p className="empty">Nic do kupienia w tym sklepie.</p>}
      {shown.map((s) => {
        const todo = s.rows.filter((r) => !r.bought).length;
        const isCol = collapsed[s.id] && !only;
        return (
          <section key={s.id} className="aisle">
            <header className="aisle-head">
              <button className="aisle-title" onClick={() => setCollapsed({ ...collapsed, [s.id]: !collapsed[s.id] })}>
                <span className="caret">{isCol ? '▸' : '▾'}</span> {s.name}
                <span className="muted"> {todo ? todo : '✓'}</span>
              </button>
              {s.id === sortAt && (
                <button className="chip small" onClick={() => setAlpha(!alpha)}>
                  {alpha ? 'A→Z' : 'wg dodania'}
                </button>
              )}
              {todo > 0 && (
                <button className="chip small" onClick={() => buySection(s.rows)}>
                  ✓ wszystkie
                </button>
              )}
            </header>
            {!isCol && (
              <ul className="check-list">
                {s.rows.map((r) => (
                  <li key={r.iid} className={'check' + (r.bought ? ' done' : '') + (r.gap ? ' gap' : '')}>
                    <button className="check-main" onClick={() => toggle(r)}>
                      <span className="box">{r.bought ? '✓' : ''}</span>
                      <span className="check-name">
                        {r.name}
                        {r.it.note && <span className="muted small"> · {r.it.note}</span>}
                      </span>
                      {r.it.qty !== undefined && <span className="qty-pill">{fmtQty(r.it.qty, r.it.unit)}</span>}
                    </button>
                    {!r.bought && r.it.qty !== undefined && r.it.qty > 1 && (
                      <button className="icon-btn part" aria-label="Kupione częściowo" title="Kupione częściowo" onClick={() => setPartial(r)}>
                        ½
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {partial && <PartialSheet ctx={ctx} row={partial} store={store} onClose={() => setPartial(null)} />}
    </div>
  );
}

function PartialSheet({ ctx, row, store, onClose }: { ctx: Ctx; row: ViewRow; store: string; onClose: () => void }) {
  const [q, setQ] = useState<number | undefined>(Math.max(1, Math.floor((row.it.qty ?? 2) / 2)));
  return (
    <Sheet
      title={`${row.name} – ile kupione?`}
      onClose={onClose}
      actions={
        <button
          className="btn primary"
          disabled={!q}
          onClick={() => {
            ctx.apply(buy(ctx.d, row.iid, store, q));
            onClose();
          }}
        >
          Zapisz
        </button>
      }
    >
      <p className="muted">Potrzeba: {fmtQty(row.it.qty, row.it.unit)}. Reszta zostanie na liście.</p>
      <Stepper value={q} onChange={setQ} />
    </Sheet>
  );
}

// ---------- wydruk ----------

function PrintView({ ctx, store }: { ctx: Ctx; store: string }) {
  const { d } = ctx;
  const [full, setFull] = useState(false);
  const name = d.stores?.[store]?.name ?? '';
  const date = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  const secs = storeView(d, store, { recent: 0 });
  const sheet = full ? fullSheet(d, store) : null;
  const count = secs.reduce((n, s) => n + s.rows.length, 0);
  return (
    <div className="print-wrap">
      <div className="row no-print print-opts">
        <label className="toggle">
          <input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} />
          Cała lista sklepu (potrzebne pogrubione, z miejscem na ilość)
        </label>
        <button className="btn primary" onClick={() => window.print()} disabled={!full && !count}>
          <IconPrint size={18} /> Drukuj
        </button>
      </div>
      <div className={'paper' + (full ? ' full' : '')}>
        <div className="paper-head">
          <b>{name}</b> <span>{date}</span>
        </div>
        {!full && count === 0 && <p className="empty">Nic do kupienia w tym sklepie.</p>}
        <div className="paper-cols">
          {!full &&
            secs.map((s) => (
              <div key={s.id} className="paper-sec">
                <h3>{s.name}</h3>
                <ul>
                  {s.rows.map((r) => (
                    <li key={r.iid} className={r.gap ? 'gap' : ''}>
                      <span className="pbox" />
                      <span className="pname">
                        {r.name}
                        {r.it.note ? <i> ({r.it.note})</i> : null}
                      </span>
                      <span className="pqty">{fmtQty(r.it.qty, r.it.unit)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          {sheet?.map((s, i) => (
            <div key={i} className="paper-sec">
              <h3>{s.name}</h3>
              <ul>
                {s.rows.map((r) => (
                  <li key={r.pid} className={(r.item ? 'need' : '') + (r.gap ? ' gap' : '')}>
                    <span className="pname">{r.name}</span>
                    <span className="pqty line">{r.item ? fmtQty(r.item.qty, r.item.unit) || '✓' : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {full && sheet?.length === 0 && <p className="empty">Sklep nie ma jeszcze listy wzorcowej – ustaw ją w Planerze.</p>}
      </div>
    </div>
  );
}

// ---------- po zakupach ----------

function AfterShopping({ ctx, store }: { ctx: Ctx; store: string }) {
  const { d, apply, toast } = ctx;
  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<Record<string, Outcome> | null>(null);
  const items: [string, Item][] = useMemo(
    () => Object.entries(d.items ?? {}).filter(([, it]) => !it.bought && csv(it.stores).includes(store)),
    [d.items, store],
  );
  const notes = Object.values(d.notes ?? {})
    .filter((n) => n.store === store)
    .sort((a, b) => b.at - a.at)
    .slice(0, 5);
  const secs = storeView(d, store, { recent: 0 });
  const order = secs.flatMap((s) => s.rows.map((r) => r.iid));

  const check = () => {
    const r = parseNotes(d, items, text);
    setProposal(r.outcome);
  };
  const cycle = (iid: string) => {
    if (!proposal) return;
    const it = d.items![iid];
    const o = proposal[iid];
    let next: Outcome;
    if (o.kind === 'bought') next = { kind: 'missing' };
    else if (o.kind === 'missing' && it.qty !== undefined && it.qty > 1) next = { kind: 'partial', qty: Math.max(1, Math.floor(it.qty / 2)) };
    else next = { kind: 'bought' };
    setProposal({ ...proposal, [iid]: next });
  };
  const accept = () => {
    if (!proposal) return;
    const n = Object.values(proposal).filter((o) => o.kind !== 'missing').length;
    apply(applyOutcome(d, store, proposal, text));
    setProposal(null);
    setText('');
    toast(`Zapisano zakupy: ${n} kupione`);
  };
  const allBought = () => {
    const all: Record<string, Outcome> = {};
    for (const [iid] of items) all[iid] = { kind: 'bought' };
    apply(applyOutcome(d, store, all, text));
    setText('');
    toast(`Wszystko kupione (${items.length})`);
  };

  return (
    <div className="after">
      {items.length === 0 ? (
        <p className="empty">Na liście tego sklepu nic nie zostało.</p>
      ) : !proposal ? (
        <>
          <label className="field">
            <span>Uwagi z zakupów</span>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="np. nie było herbaty i jajek, a makaron tylko 2"
            />
          </label>
          <div className="row wrap">
            <button className="btn primary" onClick={check} disabled={!text.trim()}>
              Sprawdź uwagi
            </button>
            <button className="btn" onClick={allBought}>
              ✓ Kupione{text.trim() ? ' + uwagi' : ' wszystko'} ({items.length})
            </button>
          </div>
          <p className="muted small">
            „Sprawdź uwagi” pokaże listę: wszystko kupione oprócz tego, czego brakowało. Przed zapisaniem możesz poprawić każdą pozycję.
          </p>
        </>
      ) : (
        <>
          <p>
            <b>Tak to rozumiem</b> – stuknij pozycję, żeby zmienić:
          </p>
          <ul className="proposal">
            {order
              .filter((iid) => proposal[iid])
              .map((iid) => {
                const it = d.items![iid];
                const o = proposal[iid];
                return (
                  <li key={iid} className={'prop ' + o.kind} onClick={() => cycle(iid)}>
                    <span className="box">{o.kind === 'bought' ? '✓' : o.kind === 'partial' ? '½' : '✕'}</span>
                    <span className="check-name">
                      {d.products?.[it.p]?.name}
                      {it.qty !== undefined && <span className="muted"> {fmtQty(it.qty, it.unit)}</span>}
                    </span>
                    <span className="small">{describeOutcome(o, it)}</span>
                    {o.kind === 'partial' && (
                      <span onClick={(e) => e.stopPropagation()}>
                        <Stepper
                          value={o.qty}
                          onChange={(q) => setProposal({ ...proposal, [iid]: q ? { kind: 'partial', qty: q } : { kind: 'missing' } })}
                        />
                      </span>
                    )}
                  </li>
                );
              })}
          </ul>
          <blockquote className="muted">{text}</blockquote>
          <div className="row wrap">
            <button className="btn primary" onClick={accept}>
              Zatwierdź
            </button>
            <button className="btn" onClick={() => setProposal(null)}>
              Popraw uwagi
            </button>
          </div>
        </>
      )}
      {notes.length > 0 && (
        <div className="past-notes">
          <h3>Ostatnie uwagi</h3>
          <ul>
            {notes.map((n, i) => (
              <li key={i}>
                <span className="muted small">{new Date(n.at).toLocaleDateString('pl-PL')}</span> {n.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length === 0 && text.trim() && (
        <button className="btn" onClick={() => (apply(addNote(store, text)), setText(''))}>
          Zapisz uwagę
        </button>
      )}
    </div>
  );
}
