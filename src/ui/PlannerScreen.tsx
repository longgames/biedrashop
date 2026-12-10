// Tryb „Planer” (administracja): plan sklepu (alejki i kolejność), produkty, sklepy i kategorie,
// import z pliku Excel, wspólna lista rodziny.
import { Fragment, useMemo, useState, type DragEvent } from 'react';
import {
  catsSorted,
  csv,
  layoutOf,
  newId,
  norm,
  productName,
  storesSorted,
  findProduct,
  aliasesOf,
  namesOf,
  type ListData,
  type Section,
} from '../model';
import { ensureProduct, setLayout, setProduct, deleteProduct, setAliases, mergeProducts, addStore, deleteStore, reorderStores, setCategory } from '../ops';
import { readXlsx, readCsv, gridToSections, applyImport, type ImportSection, type Sheet as XSheet } from '../importer';
import { ConfirmButton, Sheet, StoreToggles, storeColor, type Ctx } from './common';
import { SharePanel } from './SharePanel';
import { guessStores } from '../guess';
import { BIEDRONKA_PLAN } from '../defaults';
import { THEMES, applyTheme, loadTheme } from '../theme';

type Tab = 'layout' | 'products' | 'stores' | 'import' | 'share' | 'look';

export function PlannerScreen({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<Tab>('layout');
  return (
    <div className="screen planner">
      <div className="seg small-seg">
        {(
          [
            ['layout', 'Plan sklepu'],
            ['products', 'Produkty'],
            ['stores', 'Sklepy'],
            ['import', 'Import'],
            ['share', 'Rodzina'],
            ['look', 'Wygląd'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'layout' && <LayoutEditor ctx={ctx} />}
      {tab === 'products' && <Products ctx={ctx} />}
      {tab === 'stores' && <StoresEditor ctx={ctx} />}
      {tab === 'import' && <ImportPanel ctx={ctx} done={() => setTab('layout')} />}
      {tab === 'share' && <SharePanel ctx={ctx} />}
      {tab === 'look' && <LookPanel />}
    </div>
  );
}

function StorePicker({ d, value, onChange }: { d: ListData; value: string; onChange: (s: string) => void }) {
  return (
    <div className="chips">
      {storesSorted(d).map(([id, s]) => (
        <button
          key={id}
          className={'chip store' + (value === id ? ' on' : '')}
          style={{ ['--sc' as string]: storeColor(id) }}
          onClick={() => onChange(id)}
        >
          {s.name}
        </button>
      ))}
    </div>
  );
}

// ---------- plan sklepu ----------

type Sel = { sec: number; idx: number } | null;

function LayoutEditor({ ctx }: { ctx: Ctx }) {
  const { d, apply } = ctx;
  const [store, setStore] = useState('biedronka');
  const sid = d.stores?.[store] ? store : (storesSorted(d)[0]?.[0] ?? '');
  const layout = layoutOf(d, sid);
  const [sel, setSel] = useState<Sel>(null);
  const [drag, setDrag] = useState<{ sec: number; idx: number } | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const save = (next: Section[]) => apply(setLayout(sid, next));
  const clone = () => layout.map((s) => ({ ...s, items: [...s.items], ...(s.gaps ? { gaps: [...s.gaps] } : {}) }));

  const move = (from: { sec: number; idx: number }, to: { sec: number; idx: number }) => {
    const next = clone();
    const [pid] = next[from.sec].items.splice(from.idx, 1);
    let idx = to.idx;
    if (from.sec === to.sec && from.idx < to.idx) idx--;
    idx = Math.max(0, Math.min(idx, next[to.sec].items.length));
    next[to.sec].items.splice(idx, 0, pid);
    save(next);
    setSel({ sec: to.sec, idx });
  };
  const addSection = () => {
    save([...clone(), { id: newId(6), name: `Alejka ${layout.length + 1}`, items: [] }]);
    setRenaming(layout.length);
  };
  const [editPid, setEditPid] = useState<string | null>(null);
  const [ins, setIns] = useState<{ sec: number; at: number; newGroup?: boolean } | null>(null);

  /** Nowy produkt w alejce: `at` = miejsce (domyślnie koniec), `newGroup` = z odstępem przed nim (nowa grupa). */
  const addProduct = (sec: number, name: string, at?: number, newGroup?: boolean) => {
    const r = ensureProduct(d, name);
    const next = clone();
    if (next.some((s) => s.items.includes(r.pid))) {
      ctx.toast(`„${productName(d, r.pid) !== '?' ? productName(d, r.pid) : name}” już jest w planie tego sklepu`);
      return;
    }
    const target = next[sec];
    const idx = at === undefined ? target.items.length : Math.max(0, Math.min(at, target.items.length));
    target.items.splice(idx, 0, r.pid);
    if (newGroup && target.items.length > 1) target.gaps = [...(target.gaps ?? []), r.pid];
    apply([...r.writes, ...setLayout(sid, next)]);
    // pole zostaje otwarte – kolejny produkt trafi za ten (w tej samej grupie)
    if (ins && ins.sec === sec) setIns({ sec, at: idx + 1 });
  };
  const onDrop = (e: DragEvent, to: { sec: number; idx: number }) => {
    e.preventDefault();
    e.stopPropagation();
    if (drag) move(drag, to);
    setDrag(null);
  };

  // produkty przypisane do sklepu (albo z listy zakupów), których nie ma w planie
  const inLayout = new Set(layout.flatMap((s) => s.items));
  const unplaced = Object.entries(d.products ?? {})
    .filter(([pid, p]) => !inLayout.has(pid) && (csv(p.stores).includes(sid) || Object.values(d.items ?? {}).some((it) => it.p === pid && !it.bought && csv(it.stores).includes(sid))))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'));

  const s = sel && layout[sel.sec]?.items[sel.idx] ? sel : null;
  return (
    <div className="layout-editor">
      <StorePicker d={d} value={sid} onChange={(v) => (setStore(v), setSel(null))} />
      <p className="muted small">
        Alejki ułożone w kolejności przejścia przez sklep. Stuknij produkt, żeby go przesunąć albo edytować (nazwa, sklepy, kategoria); na komputerze możesz też przeciągać, a dwuklik otwiera edycję.
        {layout.length === 0 && ' Ten sklep nie ma jeszcze planu – lista będzie w kolejności dodania.'}
      </p>
      {s && (
        <div className="move-bar">
          <b>{productName(d, layout[s.sec].items[s.idx])}</b>
          <button className="icon-btn" disabled={s.idx === 0} onClick={() => move(s, { sec: s.sec, idx: s.idx - 1 })} aria-label="Wyżej">
            ↑
          </button>
          <button
            className="icon-btn"
            disabled={s.idx >= layout[s.sec].items.length - 1}
            onClick={() => move(s, { sec: s.sec, idx: s.idx + 2 })}
            aria-label="Niżej"
          >
            ↓
          </button>
          <button className="icon-btn" disabled={s.sec === 0} onClick={() => move(s, { sec: s.sec - 1, idx: layout[s.sec - 1].items.length })} aria-label="Poprzednia alejka">
            ←
          </button>
          <button
            className="icon-btn"
            disabled={s.sec >= layout.length - 1}
            onClick={() => move(s, { sec: s.sec + 1, idx: layout[s.sec + 1].items.length })}
            aria-label="Następna alejka"
          >
            →
          </button>
          <select
            value={s.sec}
            onChange={(e) => {
              const to = Number(e.target.value);
              move(s, { sec: to, idx: layout[to].items.length });
            }}
          >
            {layout.map((x, i) => (
              <option key={x.id} value={i}>
                {x.name}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => setEditPid(layout[s.sec].items[s.idx])}>
            ✎ Edytuj
          </button>
          <button
            className="btn"
            disabled={s.idx === 0}
            title="Odstęp przed produktem – nowa grupa na półce"
            onClick={() => {
              const next = clone();
              const sec = next[s.sec];
              const pid = sec.items[s.idx];
              const g = new Set(sec.gaps ?? []);
              if (g.has(pid)) g.delete(pid);
              else g.add(pid);
              sec.gaps = [...g];
              if (!sec.gaps.length) delete sec.gaps;
              save(next);
            }}
          >
            {layout[s.sec].gaps?.includes(layout[s.sec].items[s.idx]) ? 'Usuń odstęp' : 'Odstęp przed'}
          </button>
          <button
            className="btn danger"
            onClick={() => {
              const next = clone();
              next[s.sec].items.splice(s.idx, 1);
              save(next);
              setSel(null);
            }}
          >
            Usuń z planu
          </button>
          <button className="icon-btn" onClick={() => setSel(null)} aria-label="Zamknij">
            ✕
          </button>
        </div>
      )}
      <div className="aisles">
        {layout.map((sec, si) => (
          <div
            key={sec.id}
            className="aisle-col"
            onDragOver={(e) => drag && e.preventDefault()}
            onDrop={(e) => onDrop(e, { sec: si, idx: sec.items.length })}
          >
            <div className="aisle-col-head">
              {renaming === si ? (
                <input
                  autoFocus
                  defaultValue={sec.name}
                  onBlur={(e) => {
                    const next = clone();
                    next[si].name = e.target.value.trim() || sec.name;
                    save(next);
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <button className="aisle-name" onClick={() => setRenaming(si)} title="Zmień nazwę">
                  {sec.name} <span className="muted small">{sec.items.length}</span>
                </button>
              )}
              <span className="aisle-tools">
                <button
                  className="icon-btn"
                  disabled={si === 0}
                  aria-label="Alejka wcześniej"
                  onClick={() => {
                    const next = clone();
                    [next[si - 1], next[si]] = [next[si], next[si - 1]];
                    save(next);
                    setSel(null);
                  }}
                >
                  ◂
                </button>
                <button
                  className="icon-btn"
                  disabled={si === layout.length - 1}
                  aria-label="Alejka później"
                  onClick={() => {
                    const next = clone();
                    [next[si + 1], next[si]] = [next[si], next[si + 1]];
                    save(next);
                    setSel(null);
                  }}
                >
                  ▸
                </button>
                <button
                  className="icon-btn"
                  aria-label="Sortuj alfabetycznie"
                  title="Sortuj A→Z"
                  onClick={() => {
                    const next = clone();
                    next[si].items.sort((a, b) => productName(d, a).localeCompare(productName(d, b), 'pl'));
                    save(next);
                  }}
                >
                  A↓
                </button>
                <ConfirmButton
                  className="icon-btn danger"
                  label="🗑"
                  confirm="Usuń?"
                  onConfirm={() => {
                    const next = clone();
                    next.splice(si, 1);
                    save(next);
                    setSel(null);
                  }}
                />
              </span>
            </div>
            <ol className="aisle-items">
              {sec.items.map((pid, pi) => (
                <Fragment key={pid}>
                {pi > 0 && sec.gaps?.includes(pid) && (
                  <li className="ins">
                    {ins && ins.sec === si && !ins.newGroup && ins.at === pi ? (
                      <AddToSection
                        d={d}
                        autoFocus
                        placeholder={`+ produkt (po: ${productName(d, sec.items[pi - 1])})`}
                        onAdd={(n) => addProduct(si, n, pi)}
                        onCancel={() => setIns(null)}
                      />
                    ) : (
                      <button className="ins-btn" onClick={() => setIns({ sec: si, at: pi })} title="Dodaj produkt na końcu grupy powyżej">
                        +
                      </button>
                    )}
                  </li>
                )}
                <li
                  key={pid}
                  draggable
                  onDragStart={() => setDrag({ sec: si, idx: pi })}
                  onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => drag && e.preventDefault()}
                  onDrop={(e) => onDrop(e, { sec: si, idx: pi })}
                  className={(s && s.sec === si && s.idx === pi ? 'sel' : '') + (pi > 0 && sec.gaps?.includes(pid) ? ' gap' : '')}
                  onClick={() => setSel(s && s.sec === si && s.idx === pi ? null : { sec: si, idx: pi })}
                  onDoubleClick={() => setEditPid(pid)}
                  title="Stuknij: przesuń / edytuj · dwuklik: edytuj"
                >
                  {productName(d, pid)}
                </li>
                </Fragment>
              ))}
            </ol>
            {ins && ins.sec === si && ins.newGroup ? (
              <AddToSection
                d={d}
                autoFocus
                placeholder="+ pierwszy produkt nowej grupy"
                onAdd={(n) => {
                  addProduct(si, n, undefined, true);
                  setIns(null);
                }}
                onCancel={() => setIns(null)}
              />
            ) : (
              <>
                <AddToSection d={d} onAdd={(n) => addProduct(si, n)} />
                {sec.items.length > 0 && (
                  <button className="chip small new-group" onClick={() => setIns({ sec: si, at: sec.items.length, newGroup: true })}>
                    + nowa grupa (z odstępem)
                  </button>
                )}
              </>
            )}
          </div>
        ))}
        <button className="aisle-col add-col" onClick={addSection}>
          + Dodaj alejkę / grupę
        </button>
      </div>
      {editPid && d.products?.[editPid] && <ProductSheet ctx={ctx} pid={editPid} focusName onClose={() => setEditPid(null)} />}
      {unplaced.length > 0 && layout.length > 0 && (
        <div className="unplaced">
          <h3>Produkty tego sklepu spoza planu</h3>
          <p className="muted small">Stuknij, żeby dodać na koniec zaznaczonej (albo ostatniej) alejki.</p>
          <div className="chips">
            {unplaced.map(([pid, p]) => (
              <button
                key={pid}
                className="chip"
                onClick={() => {
                  const next = clone();
                  const target = s ? s.sec : next.length - 1;
                  next[target].items.push(pid);
                  save(next);
                }}
              >
                + {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AddToSection({
  d,
  onAdd,
  placeholder = '+ produkt',
  autoFocus,
  onCancel,
}: {
  d: ListData;
  onAdd: (name: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}) {
  const [v, setV] = useState('');
  const q = norm(v);
  const hints = q.length >= 2 ? Object.values(d.products ?? {}).filter((p) => norm(p.name).startsWith(q)).slice(0, 4) : [];
  return (
    <form
      className="add-to-sec"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim());
        setV('');
      }}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onKeyDown={(e) => e.key === 'Escape' && onCancel && (e.stopPropagation(), onCancel())}
        onBlur={() => !v.trim() && onCancel && setTimeout(onCancel, 150)}
      />
      {hints.length > 0 && (
        <div className="hints">
          {hints.map((p) => (
            <button
              type="button"
              key={p.name}
              className="chip small"
              onClick={() => {
                onAdd(p.name);
                setV('');
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

// ---------- produkty ----------

function Products({ ctx }: { ctx: Ctx }) {
  const { d, apply } = ctx;
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const list = Object.entries(d.products ?? {})
    .filter(([, p]) => !q || namesOf(p).some((n) => norm(n).includes(norm(q))))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'));
  return (
    <div className="products">
      <div className="row">
        <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj produktu…" />
      </div>
      <p className="muted small">
        {Object.keys(d.products ?? {}).length} produktów. Sklepy przy produkcie mają pierwszeństwo przed kategorią.
      </p>
      <ul className="prod-list">
        {list.map(([pid, p]) => (
          <li key={pid} onClick={() => setEdit(pid)}>
            <span className="grow">
              {p.name}
              {p.alias && <span className="muted small alias-list"> = {aliasesOf(p).join(', ')}</span>}
            </span>
            <span className="muted small">{p.cat ? d.cats?.[p.cat]?.name : ''}</span>
            {csv(p.stores).map((s) => (
              <span key={s} className="store-dot" style={{ background: storeColor(s) }} title={d.stores?.[s]?.name} />
            ))}
          </li>
        ))}
      </ul>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          const r = ensureProduct(d, newName.trim());
          apply(r.writes);
          setNewName('');
          if (r.writes.length) setEdit(r.pid);
        }}
      >
        <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nowy produkt" />
        <button className="btn">Dodaj</button>
      </form>
      {edit && d.products?.[edit] && <ProductSheet ctx={ctx} pid={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ProductSheet({ ctx, pid, onClose: close, focusName }: { ctx: Ctx; pid: string; onClose: () => void; focusName?: boolean }) {
  const { d, apply } = ctx;
  const p = d.products![pid];
  const [name, setName] = useState(p.name);
  const saveName = () => {
    const t = name.trim();
    if (!t || t === p.name) return;
    const other = findProduct(d, t);
    if (other && other !== pid) {
      ctx.toast(`Produkt „${d.products![other].name}” już istnieje`);
      setName(p.name);
      return;
    }
    apply(setProduct(d, pid, { name: t }));
  };
  const onClose = () => {
    saveName();
    close();
  };
  const where = storesSorted(d)
    .filter(([sid]) => layoutOf(d, sid).some((s) => s.items.includes(pid)))
    .map(([sid, s]) => `${s.name}: ${layoutOf(d, sid).find((x) => x.items.includes(pid))!.name}`);
  const bought = Object.values(d.hist ?? {}).filter((h) => h.p === pid).length;
  return (
    <Sheet
      title="Produkt"
      onClose={onClose}
      actions={
        <>
          <ConfirmButton
            label="Usuń produkt"
            confirm="Usunąć wszędzie?"
            onConfirm={() => {
              apply(deleteProduct(d, pid));
              close();
            }}
          />
          <button className="btn primary" onClick={onClose}>
            Gotowe
          </button>
        </>
      }
    >
      <label className="field">
        <span>Nazwa</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          autoFocus={focusName}
          onFocus={(e) => focusName && e.target.select()}
        />
      </label>
      <AliasField ctx={ctx} pid={pid} />
      <div className="field">
        <span>Kupować w</span>
        <StoreToggles d={d} value={p.stores || guessStores(d, pid, p.name).join(',')} onChange={(v) => apply(setProduct(d, pid, { stores: v }))} />
        {p.stores ? (
          <button className="chip small" style={{ alignSelf: 'flex-start' }} onClick={() => apply(setProduct(d, pid, { stores: '' }))}>
            ↺ Automatycznie (wg planu sklepu i kategorii)
          </button>
        ) : (
          <span className="muted small">Ustalone automatycznie (plan sklepu i kategoria). Zmiana zapisze wybór na stałe.</span>
        )}
      </div>
      <div className="field">
        <span>Kategoria</span>
        <select value={p.cat ?? ''} onChange={(e) => apply(setProduct(d, pid, { cat: e.target.value }))}>
          <option value="">—</option>
          {catsSorted(d).map(([id, c]) => (
            <option key={id} value={id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">
        {where.length ? 'W planie: ' + where.join('; ') : 'Nie ma go w planie żadnego sklepu.'}
        {bought ? ` · kupowany ${bought}×` : ''}
      </p>
    </Sheet>
  );
}

/** Odpowiedniki produktu: „Twaróg” = „ser biały”, „twarożek”… */
function AliasField({ ctx, pid }: { ctx: Ctx; pid: string }) {
  const { d, apply } = ctx;
  const p = d.products![pid];
  const aliases = aliasesOf(p);
  const [text, setText] = useState('');
  const [conflict, setConflict] = useState<{ pid: string; name: string } | null>(null);
  const add = () => {
    const fresh: string[] = [];
    let clash: { pid: string; name: string } | null = null;
    for (const part of text.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
      const other = findProduct(d, part);
      if (other === pid) {
        ctx.toast(`„${part}” – ten produkt już tak się nazywa`);
        continue;
      }
      if (other && !clash) {
        clash = { pid: other, name: part };
        continue;
      }
      fresh.push(part);
    }
    if (fresh.length) apply(setAliases(d, pid, [...aliases, ...fresh]));
    setConflict(clash);
    setText('');
  };
  const other = conflict ? d.products?.[conflict.pid] : undefined;
  const otherInfo = conflict
    ? [
        Object.values(d.items ?? {}).some((it) => it.p === conflict.pid && !it.bought) ? 'jest na liście zakupów' : '',
        storesSorted(d).some(([sid]) => layoutOf(d, sid).some((s) => s.items.includes(conflict.pid))) ? 'jest w planie sklepu' : '',
      ].filter(Boolean)
    : [];
  return (
    <div className="field">
      <span>Odpowiedniki (inne nazwy tego samego)</span>
      {aliases.length > 0 && (
        <div className="chips">
          {aliases.map((a) => (
            <span key={a} className="chip alias-chip">
              {a}
              <button
                type="button"
                className="alias-x"
                aria-label={`Usuń odpowiednik ${a}`}
                onClick={() => apply(setAliases(d, pid, aliases.filter((x) => x !== a)))}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="row">
        <input
          className="grow"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={aliases.length ? 'Kolejna nazwa…' : 'np. ser biały'}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="button" className="btn" disabled={!text.trim()} onClick={add}>
          Dodaj
        </button>
      </div>
      {conflict && other && (
        <div className="alias-conflict">
          <p>
            „{other.name}” to osobny produkt{otherInfo.length ? ` (${otherInfo.join(', ')})` : ''}. Połączyć go z „{p.name}”? Zostanie jeden
            produkt, a „{other.name}” stanie się jego odpowiednikiem.
          </p>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                apply(mergeProducts(d, pid, conflict.pid));
                ctx.toast(`Połączono: ${p.name} = ${other.name}`);
                setConflict(null);
              }}
            >
              Połącz w jeden
            </button>
            <button type="button" className="btn" onClick={() => setConflict(null)}>
              Anuluj
            </button>
          </div>
        </div>
      )}
      <span className="muted small">Wpisanie odpowiednika w „Dodaj” doda ten produkt; uwagi po zakupach też go rozpoznają.</span>
    </div>
  );
}

// ---------- sklepy i kategorie ----------

function StoresEditor({ ctx }: { ctx: Ctx }) {
  const { d, apply } = ctx;
  const stores = storesSorted(d);
  const [name, setName] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  return (
    <div className="stores-editor">
      <h3>Sklepy</h3>
      <ul className="store-list">
        {stores.map(([id, s], i) => (
          <li key={id}>
            <span className="store-dot" style={{ background: storeColor(id) }} />
            <input
              className="grow"
              defaultValue={s.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && apply([{ path: `stores/${id}/name`, value: e.target.value.trim() }])}
            />
            <button
              className="icon-btn"
              disabled={i === 0}
              onClick={() => {
                const ids = stores.map(([x]) => x);
                [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
                apply(reorderStores(ids));
              }}
              aria-label="Wyżej"
            >
              ↑
            </button>
            <ConfirmButton className="icon-btn danger" label="🗑" confirm="Usuń?" onConfirm={() => apply(deleteStore(d, id))} />
          </li>
        ))}
      </ul>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          apply(addStore(d, name.trim()).writes);
          setName('');
        }}
      >
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nowy sklep" />
        <button className="btn">Dodaj sklep</button>
      </form>
      <p className="muted small">Produkt bez przypisanego sklepu i bez kategorii trafia do: {d.stores?.biedronka ? 'Biedronka' : stores[0]?.[1].name}.</p>

      <h3>Kategorie – domyślne sklepy</h3>
      <ul className="cat-list">
        {catsSorted(d).map(([id, c]) => (
          <li key={id} onClick={() => setCat(id)}>
            <b className="grow">{c.name}</b>
            {csv(c.stores).map((s) => (
              <span key={s} className="store-tag" style={{ ['--sc' as string]: storeColor(s) }}>
                {d.stores?.[s]?.name}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <button
        className="btn"
        onClick={() => {
          const id = newId(6);
          apply(setCategory(id, { name: 'Nowa kategoria', stores: 'biedronka', words: '', order: Object.keys(d.cats ?? {}).length }));
          setCat(id);
        }}
      >
        + Kategoria
      </button>
      {cat && d.cats?.[cat] && <CategorySheet ctx={ctx} cid={cat} onClose={() => setCat(null)} />}
    </div>
  );
}

function CategorySheet({ ctx, cid, onClose }: { ctx: Ctx; cid: string; onClose: () => void }) {
  const { d, apply } = ctx;
  const c = d.cats![cid];
  const set = (patch: Partial<typeof c>) => apply(setCategory(cid, { ...c, ...patch }));
  return (
    <Sheet
      title="Kategoria"
      onClose={onClose}
      actions={
        <>
          <ConfirmButton
            label="Usuń kategorię"
            onConfirm={() => {
              apply(setCategory(cid, null));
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
        <span>Nazwa</span>
        <input defaultValue={c.name} onBlur={(e) => e.target.value.trim() && set({ name: e.target.value.trim() })} />
      </label>
      <div className="field">
        <span>Domyślne sklepy</span>
        <StoreToggles d={d} value={c.stores} onChange={(v) => set({ stores: v })} />
      </div>
      <label className="field">
        <span>Słowa rozpoznające (początki słów, po przecinku)</span>
        <textarea rows={4} defaultValue={c.words} onBlur={(e) => set({ words: e.target.value })} />
      </label>
      <label className="field">
        <span>Słowa wykluczające (np. mrożon – mrożonki nie należą do tej kategorii)</span>
        <input defaultValue={c.not ?? ''} onBlur={(e) => set({ not: e.target.value || undefined })} />
      </label>
    </Sheet>
  );
}

// ---------- import ----------

function ImportPanel({ ctx, done }: { ctx: Ctx; done: () => void }) {
  const { d, apply, toast } = ctx;
  const [sheets, setSheets] = useState<XSheet[] | null>(null);
  const [sheetIx, setSheetIx] = useState(0);
  const [store, setStore] = useState('biedronka');
  const [secs, setSecs] = useState<ImportSection[]>([]);
  const [secStore, setSecStore] = useState<string[]>([]);
  const [replace, setReplace] = useState(true);
  const [addQty, setAddQty] = useState(false);
  const [err, setErr] = useState('');

  const load = (s: XSheet[], ix: number) => {
    const sections = gridToSections(s[ix]?.grid ?? []);
    setSecs(sections);
    // ostatnia kolumna – mięso, zwykle Szubryt
    setSecStore(sections.map((_, i) => (i === sections.length - 1 && sections.length > 1 && d.stores?.szubryt ? 'szubryt' : store)));
  };

  const onFile = async (f: File) => {
    setErr('');
    try {
      let s: XSheet[];
      if (/\.(xlsx|xlsm)$/i.test(f.name)) s = readXlsx(new Uint8Array(await f.arrayBuffer()));
      else if (/\.xls$/i.test(f.name)) throw new Error('Stary format .xls – zapisz plik w Excelu jako .xlsx (Plik → Zapisz jako).');
      else s = [{ name: f.name, grid: readCsv(await f.text()) }];
      if (!s.length) throw new Error('W pliku nie ma arkuszy.');
      setSheets(s);
      setSheetIx(0);
      load(s, 0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const total = secs.reduce((n, s) => n + s.products.length, 0);
  const qtyCount = secs.reduce((n, s) => n + s.products.filter((p) => p.qty).length, 0);
  const known = useMemo(() => secs.flatMap((s) => s.products).filter((p) => findProduct(d, p.name)).length, [secs, d]);

  return (
    <div className="import">
      <p>
        Wczytaj listę wzorcową z pliku Excel (.xlsx) lub CSV. Kolumny parami: <b>nazwa produktu + ilość</b>. Każda para kolumn to jedna
        alejka – kolejność kolumn to kolejność alejek w sklepie.
      </p>
      <div className="row wrap restore">
        <ConfirmButton
          className="btn"
          label="Przywróć domyślny plan Biedronki"
          confirm="Zastąpić plan Biedronki i Szubrytu?"
          onConfirm={() => {
            const plan = BIEDRONKA_PLAN.map((x) => ({ ...x, products: x.products.map((p) => ({ ...p })) }));
            apply(
              applyImport(d, {
                store: 'biedronka',
                sections: plan,
                sectionStore: plan.map((x) => (/mięs/i.test(x.name) && d.stores?.szubryt ? 'szubryt' : 'biedronka')),
                replace: true,
                addQty: false,
              }),
            );
            toast('Wczytano domyślny plan Biedronki (plik Zakupy_Biedronka.xlsx)');
            done();
          }}
        />
        <span className="muted small">z pliku Zakupy_Biedronka.xlsx</span>
      </div>
      <label className="btn primary file-btn">
        Wybierz plik…
        <input type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </label>
      {err && <p className="error">{err}</p>}
      {sheets && (
        <>
          {sheets.length > 1 && (
            <div className="field">
              <span>Arkusz</span>
              <select
                value={sheetIx}
                onChange={(e) => {
                  setSheetIx(Number(e.target.value));
                  load(sheets, Number(e.target.value));
                }}
              >
                {sheets.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <span>Sklep</span>
            <StorePicker
              d={d}
              value={store}
              onChange={(v) => {
                setStore(v);
                setSecStore(secStore.map((x) => (x === store ? v : x)));
              }}
            />
          </div>
          <p className="muted small">
            Znaleziono {secs.length} alejek, {total} produktów ({known} już znanych)
            {qtyCount ? `, ${qtyCount} z wpisaną ilością` : ''}. Nazwy alejek możesz zmienić.
          </p>
          <div className="aisles import-preview">
            {secs.map((s, i) => (
              <div key={i} className="aisle-col">
                <div className="aisle-col-head">
                  <input
                    value={s.name}
                    onChange={(e) => setSecs(secs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                </div>
                <select value={secStore[i]} onChange={(e) => setSecStore(secStore.map((x, j) => (j === i ? e.target.value : x)))}>
                  {storesSorted(d).map(([id, st]) => (
                    <option key={id} value={id}>
                      → {st.name}
                    </option>
                  ))}
                </select>
                <ol className="aisle-items">
                  {s.products.map((p, j) => (
                    <li key={j}>
                      {p.name}
                      {p.qty ? <span className="qty-pill">{p.qty}</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <label className="toggle">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            Zastąp obecny plan sklepów (inaczej alejki dojdą na końcu)
          </label>
          {qtyCount > 0 && (
            <label className="toggle">
              <input type="checkbox" checked={addQty} onChange={(e) => setAddQty(e.target.checked)} />
              Dodaj produkty z wpisaną ilością do listy zakupów ({qtyCount})
            </label>
          )}
          <button
            className="btn primary big"
            disabled={!secs.length}
            onClick={() => {
              apply(applyImport(d, { store, sections: secs, sectionStore: secStore, replace, addQty }));
              toast(`Wczytano ${total} produktów w ${secs.length} alejkach`);
              setSheets(null);
              done();
            }}
          >
            Wczytaj do planu
          </button>
        </>
      )}
    </div>
  );
}

// ---------- wygląd ----------

function LookPanel() {
  const [cur, setCur] = useState(loadTheme);
  return (
    <div className="look">
      <h3>Paleta kolorów</h3>
      <p className="muted small">Wybór dotyczy tego urządzenia. Kolory sklepów (Biedronka, Szubryt…) zostają bez zmian.</p>
      <div className="palettes">
        {THEMES.map((t) => (
          <button
            key={t.id}
            className={'palette' + (cur === t.id ? ' on' : '')}
            onClick={() => {
              applyTheme(t.id);
              setCur(t.id);
            }}
          >
            <span className="sw">
              {t.swatch.map((c, i) => (
                <span key={i} style={{ background: c }} />
              ))}
            </span>
            {t.name}
            {cur === t.id ? ' ✓' : ''}
          </button>
        ))}
      </div>
    </div>
  );
}
