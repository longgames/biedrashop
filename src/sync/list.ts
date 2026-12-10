// Wspólna lista rodziny: dane w localStorage (działa bez internetu) + Firebase `lists/<id>`.
// Zapisy trafiają najpierw lokalnie (od razu widać), potem do kolejki wysyłanej do bazy.
// Z bazy przychodzi całe drzewo listy; niewysłane jeszcze zapisy nakładamy na nie z wierzchu.
import { newId, type ListData } from '../model';
import { starterList as emptyList } from '../defaults';
import { setAt, type LinkState, type Transport } from './transport';
import type { Write } from '../ops';

export type SyncState = 'local' | LinkState | 'waiting';

const KEY_CURRENT = 'zakupownik-list';
const KEY_DATA = (id: string) => `zakupownik-data-${id}`;
const KEY_QUEUE = (id: string) => `zakupownik-queue-${id}`;

export const LIST_ID_LEN = 22;

export function newListId(): string {
  return newId(LIST_ID_LEN);
}

export function isListId(s: string | null | undefined): s is string {
  return !!s && /^[a-z0-9]{20,40}$/.test(s);
}

interface Storage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function load<T>(st: Storage, k: string): T | null {
  try {
    const s = st.getItem(k);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function save(st: Storage, k: string, v: unknown) {
  try {
    st.setItem(k, JSON.stringify(v));
  } catch {
    /* pełna pamięć – trudno */
  }
}

export class ListStore {
  /** dane z bazy (albo lokalne, gdy bazy brak) */
  private base: ListData | null;
  private queue: Write[];
  data: ListData | null;
  state: SyncState;
  private subs = new Set<() => void>();
  private stop: (() => void) | null = null;
  private flushing = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly id: string,
    private transport: Transport | null,
    private st: Storage,
    /** nowa lista (tworzona na tym urządzeniu) – wolno ją wysłać do pustej bazy */
    fresh = false,
  ) {
    this.base = load<ListData>(st, KEY_DATA(id));
    this.queue = load<Write[]>(st, KEY_QUEUE(id)) ?? [];
    if (!this.base && fresh) {
      this.base = emptyList();
      if (transport) this.queue.push({ path: '', value: this.base });
    }
    if (!this.base && !transport) this.base = emptyList();
    this.data = this.compose();
    this.state = transport ? 'waiting' : 'local';
    save(st, KEY_CURRENT, id);
    this.persist();
  }

  start() {
    if (!this.transport || this.stop) return;
    this.stop = this.transport.listen(
      `lists/${this.id}`,
      (tree) => this.onRemote(tree as ListData | null),
      (s) => {
        this.state = s;
        if (s === 'live') this.flush();
        this.emit();
      },
    );
    this.flush();
  }

  close() {
    this.stop?.();
    this.stop = null;
    if (this.retry) clearTimeout(this.retry);
  }

  subscribe(f: () => void): () => void {
    this.subs.add(f);
    return () => this.subs.delete(f);
  }

  /** Czeka na pierwsze dane z bazy (lista otwarta z linku). */
  get loading(): boolean {
    return this.data === null;
  }

  apply(writes: Write[]) {
    if (!writes.length) return;
    if (!this.base) this.base = emptyList();
    if (this.transport) {
      this.queue.push(...writes);
    } else {
      for (const w of writes) this.base = setAt(this.base, w.path, w.value) as ListData;
    }
    this.data = this.compose();
    this.persist();
    this.emit();
    this.flush();
  }

  pending(): number {
    return this.queue.length;
  }

  private onRemote(tree: ListData | null) {
    if (tree === null && !this.base) {
      // lista z linku, której nie ma w bazie – zakładamy nową pod tym adresem
      this.base = emptyList();
      this.queue.unshift({ path: '', value: this.base });
      this.flush();
    } else if (tree === null && this.base && !this.queue.some((w) => w.path === '')) {
      // baza pusta (np. pierwsze połączenie po pracy bez internetu) – wysyłamy całość
      this.queue.unshift({ path: '', value: this.base });
      this.flush();
    } else if (tree !== null) {
      this.base = tree;
    }
    this.data = this.compose();
    this.persist();
    this.emit();
  }

  private compose(): ListData | null {
    if (!this.base) return null;
    let d: unknown = this.base;
    for (const w of this.queue) d = setAt(d, w.path, w.value);
    return d as ListData;
  }

  private persist() {
    if (this.base) save(this.st, KEY_DATA(this.id), this.base);
    save(this.st, KEY_QUEUE(this.id), this.queue);
  }

  private emit() {
    this.subs.forEach((f) => f());
  }

  /** Wysyła kolejkę po kolei; błąd sieci = ponowna próba za 5 s. */
  private async flush() {
    if (!this.transport || this.flushing || !this.queue.length) return;
    this.flushing = true;
    try {
      while (this.queue.length) {
        const w = this.queue[0];
        await this.transport.set(`lists/${this.id}${w.path ? '/' + w.path : ''}`, w.value);
        // zapis przyjęty – nakładamy go na bazę (strumień i tak przyśle to samo)
        this.base = setAt(this.base, w.path, w.value) as ListData;
        this.queue.shift();
        this.persist();
      }
    } catch {
      if (this.retry) clearTimeout(this.retry);
      this.retry = setTimeout(() => this.flush(), 5000);
    } finally {
      this.flushing = false;
    }
    this.emit();
  }
}

export function currentListId(st: Storage): string | null {
  const v = load<string>(st, KEY_CURRENT);
  return isListId(v) ? v : null;
}

/** `#lista=<id>` w adresie. */
export function listFromHash(hash: string): string | null {
  const m = /[#&]lista=([a-z0-9]+)/.exec(hash);
  return m && isListId(m[1]) ? m[1] : null;
}

export function listLink(id: string, href = location.href): string {
  const u = new URL(href);
  u.hash = `lista=${id}`;
  u.search = '';
  return u.toString();
}
