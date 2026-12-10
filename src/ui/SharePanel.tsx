// Wspólna lista rodziny: link do listy (jak pokój w grze), dołączanie, stan połączenia.
import { useState } from 'react';
import { listLink, listFromHash } from '../sync/list';
import { LIST_DB } from '../sync/config';
import { ConfirmButton, type Ctx } from './common';

export function SharePanel({ ctx }: { ctx: Ctx }) {
  const { list, toast } = ctx;
  const link = listLink(list.id);
  const [join, setJoin] = useState('');
  const share = async () => {
    const data = { title: 'Zakupownik – nasza lista zakupów', text: 'Dołącz do naszej listy zakupów:', url: link };
    try {
      if (navigator.share) return await navigator.share(data);
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      toast('Link skopiowany – wyślij go rodzinie');
    } catch {
      toast('Skopiuj link ręcznie');
    }
  };
  const state = {
    local: 'tylko na tym urządzeniu',
    waiting: 'łączenie…',
    live: 'połączono – zmiany widzi cała rodzina',
    offline: 'brak internetu – zmiany wyślą się później',
    denied: 'baza odmówiła dostępu',
    missing: 'nie ma bazy pod tym adresem',
  }[list.state];
  return (
    <div className="share">
      <h3>Wspólna lista rodziny</h3>
      {!LIST_DB ? (
        <p className="warn">
          Wspólna baza nie jest jeszcze ustawiona – lista działa na razie tylko na tym urządzeniu. Gdy baza zostanie podłączona, ta sama
          lista (z tym linkiem) pojawi się na wszystkich telefonach.
        </p>
      ) : (
        <p>
          Stan: <b>{state}</b>
          {list.pending() ? ` · do wysłania: ${list.pending()}` : ''}
        </p>
      )}
      <p className="muted small">Każdy, kto otworzy ten link, widzi i zmienia tę samą listę. Wyślij go domownikom.</p>
      <div className="link-box">
        <code>{link}</code>
      </div>
      <div className="row wrap">
        <button className="btn primary" onClick={share}>
          Udostępnij link
        </button>
      </div>
      <h3>Dołącz do innej listy</h3>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const id = listFromHash('#' + (join.split('#')[1] ?? join));
          if (!id) return toast('To nie wygląda na link do listy');
          location.hash = `lista=${id}`;
          setJoin('');
        }}
      >
        <input className="grow" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="Wklej link od domownika" />
        <button className="btn">Dołącz</button>
      </form>
      <h3>Nowa, pusta lista</h3>
      <p className="muted small">Zakłada osobną listę (obecna zostaje pod swoim linkiem).</p>
      <ConfirmButton className="btn" label="Załóż nową listę" confirm="Na pewno nowa lista?" onConfirm={() => (location.hash = 'nowa-lista')} />
    </div>
  );
}
