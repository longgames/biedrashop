import { useCallback, useEffect, useRef, useState } from 'react';
import { ListStore, currentListId, listFromHash, newListId } from '../sync/list';
import { firebaseTransport } from '../sync/firebase';
import { LIST_DB } from '../sync/config';
import { cleanup, migrateCats, type Write } from '../ops';
import { openItems } from '../model';
import { useList, type Ctx } from './common';
import { AddScreen } from './AddScreen';
import { ShopScreen } from './ShopScreen';
import { PlannerScreen } from './PlannerScreen';
import { IconCart, IconPlan, IconPlus } from './icons';

type Tab = 'add' | 'shop' | 'plan';

function openList(): ListStore {
  const transport = LIST_DB ? firebaseTransport(LIST_DB) : null;
  const fromLink = listFromHash(location.hash);
  const cur = currentListId(localStorage);
  let l: ListStore;
  if (location.hash === '#nowa-lista') l = new ListStore(newListId(), transport, localStorage, true);
  else if (fromLink) l = new ListStore(fromLink, transport, localStorage);
  else if (cur) l = new ListStore(cur, transport, localStorage);
  else l = new ListStore(newListId(), transport, localStorage, true);
  // adres zawsze z linkiem listy: iPhone instaluje aplikację z bieżącego adresu (osobna pamięć),
  // więc zainstalowana aplikacja od razu otworzy tę samą listę
  history.replaceState(null, '', `${location.pathname}${location.search}#lista=${l.id}`);
  return l;
}

export function App() {
  const [list, setList] = useState<ListStore>(openList);
  const [tab, setTab] = useState<Tab>('add');
  const [toastMsg, setToastMsg] = useState<{ msg: string; undo?: () => void; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const d = useList(list);
  const listRef = useRef(list);
  listRef.current = list;

  useEffect(() => {
    list.start();
    return () => list.close();
  }, [list]);

  // link do listy wklejony w otwartej aplikacji
  useEffect(() => {
    const f = () => {
      const id = listFromHash(location.hash);
      if ((id && id !== listRef.current.id) || location.hash === '#nowa-lista') {
        setList(openList());
        setTab('add');
      }
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  // sprzątanie starych kupionych pozycji raz po otwarciu
  const cleaned = useRef(false);
  useEffect(() => {
    if (d && !cleaned.current) {
      cleaned.current = true;
      list.apply(cleanup(d));
    }
  }, [d, list]);

  // nowe wbudowane kategorie dla starszych list – dopiero na danych z bazy (albo gdy bazy brak)
  const migrated = useRef<string | null>(null);
  useEffect(() => {
    if (!d || migrated.current === list.id || (list.state !== 'live' && list.state !== 'local')) return;
    migrated.current = list.id;
    const w = migrateCats(d);
    if (w.length) list.apply(w);
  }, [d, list, list.state]);

  const apply = useCallback((w: Write[]) => list.apply(w), [list]);
  const toast = useCallback((msg: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setToastMsg({ msg, undo, key: Date.now() });
    timer.current = setTimeout(() => setToastMsg(null), undo ? 5000 : 2500);
  }, []);

  if (!d) {
    return (
      <div className="loading">
        <p>Wczytywanie listy…</p>
        {list.state === 'offline' && <p className="muted">Brak połączenia. Lista pojawi się, gdy wróci internet.</p>}
        {(list.state === 'denied' || list.state === 'missing') && <p className="muted">Nie udało się otworzyć listy.</p>}
      </div>
    );
  }

  const ctx: Ctx = { d, list, apply, toast };
  const count = openItems(d).length;
  const syncDot = list.state === 'live' ? (list.pending() ? 'sync' : 'ok') : list.state === 'local' ? 'local' : list.state === 'waiting' ? 'sync' : 'off';

  return (
    <div className={'app tab-' + tab}>
      <header className="top no-print">
        <h1>
          <img src="./icons/favicon-32.png" alt="" width="24" height="24" />
          Zakupownik
        </h1>
        <nav className="tabs">
          <TabButtons tab={tab} setTab={setTab} count={count} />
        </nav>
        <span
          className={'sync-dot ' + syncDot}
          title={
            { ok: 'Połączono z listą rodziny', sync: 'Wysyłanie…', local: 'Lista tylko na tym urządzeniu', off: 'Brak połączenia' }[syncDot]
          }
        />
      </header>
      <main>
        {tab === 'add' && <AddScreen ctx={ctx} />}
        {tab === 'shop' && <ShopScreen ctx={ctx} />}
        {tab === 'plan' && <PlannerScreen ctx={ctx} />}
      </main>
      <nav className="bottom-tabs no-print">
        <TabButtons tab={tab} setTab={setTab} count={count} />
      </nav>
      {toastMsg && (
        <div className="toast no-print" key={toastMsg.key}>
          <span>{toastMsg.msg}</span>
          {toastMsg.undo && (
            <button
              className="btn ghost"
              onClick={() => {
                toastMsg.undo!();
                setToastMsg(null);
              }}
            >
              Cofnij
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function TabButtons({ tab, setTab, count }: { tab: Tab; setTab: (t: Tab) => void; count: number }) {
  return (
    <>
      <button className={tab === 'add' ? 'on' : ''} onClick={() => setTab('add')}>
        <span className="ti"><IconPlus size={22} /></span>
        <span>Dodaj</span>
      </button>
      <button className={tab === 'shop' ? 'on' : ''} onClick={() => setTab('shop')}>
        <span className="ti"><IconCart size={22} /></span>
        <span>Kup{count ? <span className="badge">{count}</span> : null}</span>
      </button>
      <button className={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}>
        <span className="ti"><IconPlan size={22} /></span>
        <span>Planer</span>
      </button>
    </>
  );
}
