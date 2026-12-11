// Tryb „Dodaj” – szybkie dopisywanie brakujących produktów (ekran startowy).
import { useMemo, useRef, useState } from 'react';
import { aliasesOf, namesOf, csv, plural, fmtQty, norm, openItems, productName, storesSorted, catsSorted, type Item } from '../model';
import { PickList } from './PickList';
import { IconCheckList, IconKeyboard } from './icons';
import { parseEntry, splitEntries, guessStores, suggestQty, resolveProduct } from '../guess';
import { addEntry, removeItem, updateItem, setProduct } from '../ops';
import { ConfirmButton, Sheet, Stepper, StoreTag, StoreToggles, UNITS, storeColor, type Ctx } from './common';

export function AddScreen({ ctx }: { ctx: Ctx }) {
  const { d, apply, toast } = ctx;
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<string>('');
  // sposób dodawania: wpisywanie (domyślnie) albo zaznaczanie na liście sklepu
  const [mode, setMode] = useState<'type' | 'list'>('type');
  const [edit, setEdit] = useState<string | null>(null);
  const [order, setOrderState] = useState<'added' | 'alpha'>(() => {
    try {
      return localStorage.getItem('zakupownik-add-order') === 'alpha' ? 'alpha' : 'added';
    } catch {
      return 'added';
    }
  });
  const setOrder = (o: 'added' | 'alpha') => {
    setOrderState(o);
    try {
      localStorage.setItem('zakupownik-add-order', o);
    } catch {
      /* trudno */
    }
  };
  const input = useRef<HTMLInputElement>(null);

  const items = openItems(d);
  const onList = new Set(items.map(([, it]) => it.p));

  // jak często kupowany (historia) – do podpowiedzi
  const freq = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of Object.values(d.hist ?? {})) m.set(h.p, (m.get(h.p) ?? 0) + 1);
    return m;
  }, [d.hist]);

  // podpowiedzi do ostatniego wpisu w polu
  const last = splitEntries(text).pop() ?? '';
  const preview = last ? parseEntry(d, last) : null;
  const suggestions = useMemo(() => {
    const q = norm(preview?.name ?? '');
    const all = Object.entries(d.products ?? {});
    if (!q) {
      // pole puste: często kupowane, których nie ma na liście
      return all
        .filter(([pid]) => !onList.has(pid) && (freq.get(pid) ?? 0) > 0)
        .sort((a, b) => (freq.get(b[0]) ?? 0) - (freq.get(a[0]) ?? 0))
        .slice(0, 12);
    }
    const hit = (n: string) => n.startsWith(q) || n.includes(' ' + q) || (q.length >= 3 && n.includes(q));
    return all
      .filter(([, p]) => namesOf(p).some((x) => hit(norm(x))))
      .sort((a, b) => {
        const sa = namesOf(a[1]).some((x) => norm(x).startsWith(q)) ? 0 : 1;
        const sb = namesOf(b[1]).some((x) => norm(x).startsWith(q)) ? 0 : 1;
        return sa - sb || (freq.get(b[0]) ?? 0) - (freq.get(a[0]) ?? 0) || a[1].name.localeCompare(b[1].name, 'pl');
      })
      .slice(0, 8);
  }, [preview?.name, d.products, freq, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (raw: string) => {
    const added: string[] = [];
    let cur = ctx.list.data ?? d;
    for (const part of splitEntries(raw)) {
      const e = parseEntry(cur, part);
      // ilość z historii, gdy nie podano
      const r = addEntry(cur, e);
      if (!r) continue;
      apply(r.writes);
      cur = ctx.list.data ?? cur;
      const it = cur.items?.[r.itemId];
      added.push(`${productName(cur, r.productId)}${it?.qty ? ' ' + fmtQty(it.qty, it.unit) : ''} → ${csv(it?.stores).map((s) => cur.stores?.[s]?.name).join(', ')}`);
    }
    if (added.length) toast(added.length === 1 ? `Dodano: ${added[0]}` : `Dodano ${added.length} ${plural(added.length, 'produkt', 'produkty', 'produktów')}`);
    setText('');
    input.current?.focus();
  };

  const completed = (pid: string, qty?: number) => {
    const name = d.products?.[pid]?.name ?? '';
    const before = splitEntries(text).slice(0, -1);
    const extra = preview?.qty !== undefined ? ` ${preview.qty}${preview.unit ? ' ' + preview.unit : ''}` : qty ? ` ${qty}` : '';
    const st = preview?.stores?.length ? ' ' + preview.stores.map((s) => '@' + s).join(' ') : '';
    return [...before, name + extra + st].join(', ');
  };
  const pick = (pid: string, qty?: number) => submit(completed(pid, qty));
  // TAB (komputer): dokończ wpis pierwszą podpowiedzią, bez dodawania – Enter doda
  const tabPid = preview?.name ? suggestions[0]?.[0] : undefined;
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || !tabPid) return;
    const next = completed(tabPid);
    if (next === text) return;
    e.preventDefault();
    setText(next);
  };

  const shown = filter ? items.filter(([, it]) => csv(it.stores).includes(filter)) : items;
  const counts = new Map<string, number>();
  for (const [, it] of items) for (const s of csv(it.stores)) counts.set(s, (counts.get(s) ?? 0) + 1);

  const pvPid = preview?.name ? resolveProduct(d, preview.name) : undefined;
  const pvExisting = pvPid ? Object.values(d.items ?? {}).find((i) => i.p === pvPid && !i.bought) : undefined;
  const pvStores: string[] = !preview?.name ? [] : (preview.stores ?? (pvExisting ? csv(pvExisting.stores) : guessStores(d, pvPid, preview.name)));
  const pvSug = pvPid && preview?.qty === undefined ? suggestQty(d, pvPid) : undefined;

  const modeSeg = (
    <div className="seg add-mode" role="tablist" aria-label="Sposób dodawania">
      <button role="tab" className={mode === 'type' ? 'on' : ''} aria-selected={mode === 'type'} onClick={() => setMode('type')}>
        <IconKeyboard size={17} /> Wpisz
      </button>
      <button role="tab" className={mode === 'list' ? 'on' : ''} aria-selected={mode === 'list'} onClick={() => setMode('list')}>
        <IconCheckList size={17} /> Z listy
      </button>
    </div>
  );

  if (mode === 'list')
    return (
      <div className="screen add-screen">
        {modeSeg}
        <PickList ctx={ctx} />
      </div>
    );

  return (
    <div className="screen add-screen">
      {modeSeg}
      <form
        className="add-box"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <div className="add-row">
          <input
            ref={input}
            className="add-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Czego brakuje? np. jajka 10"
            autoFocus
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button className="btn primary add-btn" type="submit" disabled={!text.trim()}>
            Dodaj
          </button>
        </div>
        {preview?.name && (
          <div className="add-preview">
            <b>{pvPid ? productName(d, pvPid) : preview.name}</b>
            {preview.qty !== undefined && <span className="qty-pill">{fmtQty(preview.qty, preview.unit)}</span>}
            {pvStores.map((s) => (
              <StoreTag key={s} d={d} id={s} />
            ))}
            {pvSug && (
              <button type="button" className="chip hint" onClick={() => pick(pvPid!, pvSug.qty)}>
                zwykle {fmtQty(pvSug.qty, pvSug.unit)}
              </button>
            )}
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="chips suggest">
            {!preview?.name && <span className="muted small">Często kupowane:</span>}
            {suggestions.map(([pid, p]) => {
              const sq = suggestQty(d, pid);
              return (
                <button
                  type="button"
                  key={pid}
                  className={'chip' + (onList.has(pid) ? ' on-list' : '') + (pid === tabPid ? ' tab-first' : '')}
                  onClick={() => pick(pid)}
                  title={pid === tabPid ? 'Tab – dokończ, Enter – dodaj' : undefined}
                >
                  {p.name}
                  {(() => {
                    const q = norm(preview?.name ?? '');
                    if (!q || norm(p.name).startsWith(q) || norm(p.name).includes(' ' + q)) return null;
                    const a = aliasesOf(p).find((x) => norm(x).startsWith(q) || norm(x).includes(' ' + q) || norm(x).includes(q));
                    return a ? <span className="muted"> = {a}</span> : null;
                  })()}
                  {sq && preview?.qty === undefined ? <span className="muted"> · {fmtQty(sq.qty, sq.unit)}</span> : null}
                  {onList.has(pid) ? ' ✓' : ''}
                  {pid === tabPid && <kbd className="tab-key">Tab</kbd>}
                </button>
              );
            })}
          </div>
        )}
        <p className="muted small tip">
          Kilka naraz po przecinku. Sklep możesz dopisać: „kawa @internet”, „kiełbasa w szubrycie”.
        </p>
      </form>

      <div className="list-head">
        <h2>Do kupienia ({items.length})</h2>
        <div className="seg mini" role="group" aria-label="Kolejność listy">
          <button className={order === 'added' ? 'on' : ''} onClick={() => setOrder('added')} title="Najnowsze na górze">
            Kolejność dodania
          </button>
          <button className={order === 'alpha' ? 'on' : ''} onClick={() => setOrder('alpha')} title="Alfabetycznie">
            A–Z
          </button>
        </div>
      </div>
      <div className="chips filters">
        <button className={'chip' + (!filter ? ' on' : '')} onClick={() => setFilter('')}>
          Wszystko {items.length}
        </button>
        {storesSorted(d).map(([id, s]) => (
          <button
            key={id}
            className={'chip store' + (filter === id ? ' on' : '')}
            style={{ ['--sc' as string]: storeColor(id) }}
            onClick={() => setFilter(filter === id ? '' : id)}
          >
            {s.name} {counts.get(id) ?? 0}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="empty">{items.length ? 'Nic dla tego sklepu.' : 'Lista jest pusta – wpisz, czego brakuje.'}</p>
      ) : (
        <ul className="items">
          {(order === 'alpha'
            ? [...shown].sort((a, b) => productName(d, a[1].p).localeCompare(productName(d, b[1].p), 'pl'))
            : [...shown].reverse()
          ).map(([iid, it]) => (
            <li key={iid} className="item" onClick={() => setEdit(iid)}>
              <span className="item-name">{productName(d, it.p)}</span>
              {it.qty !== undefined && <span className="qty-pill">{fmtQty(it.qty, it.unit)}</span>}
              {it.note && <span className="muted small item-note">{it.note}</span>}
              <span className="item-stores">
                {csv(it.stores).map((s) => (
                  <StoreTag key={s} d={d} id={s} />
                ))}
              </span>
              <button
                className="icon-btn del"
                aria-label="Usuń"
                onClick={(e) => {
                  e.stopPropagation();
                  const copy = it;
                  apply(removeItem(iid));
                  toast(`Usunięto: ${productName(d, it.p)}`, () => apply([{ path: `items/${iid}`, value: copy }]));
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {edit && d.items?.[edit] && <ItemSheet ctx={ctx} iid={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function ItemSheet({ ctx, iid, onClose }: { ctx: Ctx; iid: string; onClose: () => void }) {
  const { d, apply } = ctx;
  const it = d.items![iid];
  const p = d.products?.[it.p];
  const [name, setName] = useState(p?.name ?? '');
  const set = (patch: Partial<Item>) => apply(updateItem(d, iid, patch));
  const sug = suggestQty(d, it.p);
  return (
    <Sheet
      title="Pozycja na liście"
      onClose={onClose}
      actions={
        <>
          <ConfirmButton
            label="Usuń z listy"
            onConfirm={() => {
              apply(removeItem(iid));
              onClose();
            }}
          />
          <button className="btn primary" onClick={onClose}>
            Gotowe
          </button>
        </>
      }
    >
      <label className="field">
        <span>Produkt</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== p?.name && apply(setProduct(d, it.p, { name: name.trim() }))}
        />
      </label>
      <div className="field">
        <span>Ilość</span>
        <div className="row">
          <Stepper value={it.qty} onChange={(q) => set({ qty: q })} />
          <select value={it.unit ?? ''} onChange={(e) => set({ unit: e.target.value || undefined })}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u || '—'}
              </option>
            ))}
          </select>
          {sug && sug.qty !== it.qty && (
            <button className="chip hint" onClick={() => set({ qty: sug.qty, unit: sug.unit ?? it.unit })}>
              zwykle {fmtQty(sug.qty, sug.unit)}
            </button>
          )}
        </div>
      </div>
      <div className="field">
        <span>Gdzie kupić</span>
        <StoreToggles d={d} value={it.stores} onChange={(v) => set({ stores: v })} />
        <span className="muted small">Aplikacja zapamięta wybór dla tego produktu.</span>
      </div>
      <div className="field">
        <span>Kategoria</span>
        <select value={p?.cat ?? ''} onChange={(e) => apply(setProduct(d, it.p, { cat: e.target.value }))}>
          <option value="">—</option>
          {catsSorted(d).map(([id, c]) => (
            <option key={id} value={id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <label className="field">
        <span>Uwaga</span>
        <input value={it.note ?? ''} placeholder="np. marka, rodzaj" onChange={(e) => set({ note: e.target.value || undefined })} />
      </label>
    </Sheet>
  );
}
