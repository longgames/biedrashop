import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ListStore } from '../sync/list';
import { csv, storesSorted, type ListData } from '../model';
import type { Write } from '../ops';

export interface Ctx {
  d: ListData;
  list: ListStore;
  apply: (w: Write[]) => void;
  toast: (msg: string, undo?: () => void) => void;
}

export function useList(list: ListStore): ListData | null {
  return useSyncExternalStore(
    (f) => list.subscribe(f),
    () => list.data,
  );
}

/** Stos otwartych okienek – Esc zamyka to na wierzchu. */
const escStack: (() => void)[] = [];
export function useEscape(onClose: (() => void) | undefined) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!onClose) return;
    const f = () => ref.current?.();
    escStack.push(f);
    return () => {
      const i = escStack.lastIndexOf(f);
      if (i >= 0) escStack.splice(i, 1);
    };
  }, [!onClose]); // eslint-disable-line react-hooks/exhaustive-deps
}
if (typeof window !== 'undefined')
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && escStack.length) {
      e.preventDefault();
      escStack[escStack.length - 1]();
    }
  });

export function Sheet(props: { title?: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  useEscape(props.onClose);
  return (
    <div className="sheet-back" onClick={props.onClose}>
      <div className={'sheet' + (props.wide ? ' wide' : '')} onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sheet-head">
          <h2>{props.title}</h2>
          <button className="icon-btn" onClick={props.onClose} aria-label="Zamknij">
            ✕
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
        {props.actions && <div className="sheet-actions">{props.actions}</div>}
      </div>
    </div>
  );
}

/** Przycisk z potwierdzeniem (drugie stuknięcie) – zamiast window.confirm. */
export function ConfirmButton(props: { label: string; confirm?: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={(props.className ?? 'btn danger') + (armed ? ' armed' : '')}
      onClick={() => {
        if (armed) {
          setArmed(false);
          props.onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? (props.confirm ?? 'Na pewno?') : props.label}
    </button>
  );
}

/** Kolor sklepu (stały dla nazwy). */
const STORE_COLORS: Record<string, string> = {
  biedronka: '#d6403a',
  szubryt: '#8a4b2a',
  warzywniak: '#3d8b3d',
  internet: '#3a6fb0',
};
const EXTRA_COLORS = ['#8a5bb0', '#c07a1c', '#2a8a8a', '#b0487a', '#5a6a7a'];
export function storeColor(id: string): string {
  if (STORE_COLORS[id]) return STORE_COLORS[id];
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA_COLORS[h % EXTRA_COLORS.length];
}

export function StoreTag({ d, id, onClick, dim }: { d: ListData; id: string; onClick?: () => void; dim?: boolean }) {
  const s = d.stores?.[id];
  if (!s) return null;
  return (
    <span
      className={'store-tag' + (dim ? ' dim' : '') + (onClick ? ' clickable' : '')}
      style={{ ['--sc' as string]: storeColor(id) }}
      onClick={onClick}
    >
      {s.name}
    </span>
  );
}

/** Przełączniki sklepów (wiele naraz). */
export function StoreToggles({ d, value, onChange, min = 1 }: { d: ListData; value: string; onChange: (v: string) => void; min?: number }) {
  const cur = csv(value);
  return (
    <div className="chips">
      {storesSorted(d).map(([id, s]) => {
        const on = cur.includes(id);
        return (
          <button
            key={id}
            className={'chip store' + (on ? ' on' : '')}
            style={{ ['--sc' as string]: storeColor(id) }}
            onClick={() => {
              const next = on ? cur.filter((x) => x !== id) : [...cur, id];
              if (next.length >= min) onChange(next.join(','));
            }}
          >
            {on ? '✓ ' : ''}
            {s.name}
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1 }: { value: number | undefined; onChange: (v: number | undefined) => void; step?: number }) {
  const v = value ?? 0;
  return (
    <div className="stepper">
      <button className="icon-btn" onClick={() => onChange(v - step <= 0 ? undefined : Math.round((v - step) * 100) / 100)} aria-label="Mniej">
        −
      </button>
      <input
        inputMode="decimal"
        value={value === undefined ? '' : String(value).replace('.', ',')}
        placeholder="–"
        onChange={(e) => {
          const t = e.target.value.replace(',', '.').trim();
          const n = Number(t);
          onChange(t === '' || !Number.isFinite(n) || n <= 0 ? undefined : n);
        }}
      />
      <button className="icon-btn" onClick={() => onChange(Math.round((v + step) * 100) / 100)} aria-label="Więcej">
        +
      </button>
    </div>
  );
}

export const UNITS = ['', 'szt', 'kg', 'g', 'dag', 'l', 'ml', 'op', 'paczka', 'puszka', 'but', 'słoik', 'kostka', 'pęczek', 'bochenek', 'karton', 'zgrzewka', 'worek'];
