/* Zakupownik – połączenie ze wspólną bazą (Firebase Realtime Database, REST + strumień zdarzeń).
 * Nie wymaga biblioteki Firebase. Listy leżą pod /lists/<id>, id to długi losowy ciąg z linku. */
(function () {
  const DB = 'https://zakupownik-1807a-default-rtdb.europe-west1.firebasedatabase.app';
  const url = (path) => `${DB}/${path.split('/').map(encodeURIComponent).join('/')}.json`;

  function setAt(root, path, value) {
    const keys = path.split('/').filter(Boolean);
    if (!keys.length) return value;
    const out = root && typeof root === 'object' ? { ...root } : {};
    let cur = out;
    for (let i = 0; i < keys.length - 1; i++) {
      const next = cur[keys[i]];
      cur = cur[keys[i]] = next && typeof next === 'object' ? { ...next } : {};
    }
    const last = keys[keys.length - 1];
    if (value === null || value === undefined) delete cur[last];
    else cur[last] = value;
    return Object.keys(out).length ? out : null;
  }

  async function probe(path) {
    if (navigator.onLine === false) return 'offline';
    try {
      const r = await fetch(url(path) + '?shallow=true', { cache: 'no-store' });
      if (r.status === 401 || r.status === 403) return 'denied';
      if (r.status === 404) return 'missing';
      return r.ok ? 'waiting' : 'offline';
    } catch {
      return 'offline';
    }
  }

  window.zakupownikTransport = {
    listen(path, onValue, onState) {
      let es = null, snap = null, closed = false, timer = null;
      const open = () => {
        if (closed) return;
        es = new EventSource(url(path));
        const change = (merge) => (e) => {
          let msg;
          try { msg = JSON.parse(e.data); } catch { return; }
          if (!msg) return;
          if (merge) for (const [k, v] of Object.entries(msg.data || {})) snap = setAt(snap, msg.path + '/' + k, v);
          else snap = setAt(snap, msg.path, msg.data);
          onState('live');
          onValue(snap === null ? null : structuredClone(snap));
        };
        es.addEventListener('put', change(false));
        es.addEventListener('patch', change(true));
        es.addEventListener('cancel', () => { es.close(); onState('denied'); retry(30000); });
        es.addEventListener('auth_revoked', () => { es.close(); retry(1000); });
        es.onerror = async () => {
          onState(await probe(path));
          if (es.readyState === EventSource.CLOSED) retry(10000);
        };
      };
      const retry = (ms) => { clearTimeout(timer); timer = setTimeout(() => { if (!closed) open(); }, ms); };
      const online = () => { if (es && es.readyState === EventSource.CLOSED) retry(0); };
      window.addEventListener('online', online);
      open();
      return () => { closed = true; clearTimeout(timer); es?.close(); window.removeEventListener('online', online); };
    },
    async set(path, value) {
      const r = await fetch(url(path), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value ?? null),
      });
      if (!r.ok) throw new Error(`Baza: ${r.status}`);
    },
  };
})();
