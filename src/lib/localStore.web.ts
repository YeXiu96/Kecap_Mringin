import type { MediaQueueRecord, MediaQueueState, NewOutboxEntry, OutboxRecord, QueueState } from "@/lib/localStore";

export const CURRENT_SCHEMA_VERSION = 2;

interface WebStoreState {
  schemaVersion: number;
  cache: Record<string, unknown>;
  outbox: OutboxRecord[];
  media: MediaQueueRecord[];
  nextSeq: number;
}

const keyFor = (owner: string) => `mringin_sales_store_${owner}`;

function load(owner: string): WebStoreState {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(keyFor(owner));
  if (raw) {
    const parsed = JSON.parse(raw) as WebStoreState;
    if ((parsed.schemaVersion ?? 0) < CURRENT_SCHEMA_VERSION) {
      parsed.schemaVersion = CURRENT_SCHEMA_VERSION;
      parsed.cache = {};
    }
    return parsed;
  }
  return { schemaVersion: CURRENT_SCHEMA_VERSION, cache: {}, outbox: [], media: [], nextSeq: 1 };
}

function save(owner: string, state: WebStoreState): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(keyFor(owner), JSON.stringify(state));
  }
}

export async function getSchemaVersion(): Promise<number> {
  return CURRENT_SCHEMA_VERSION;
}

export async function writeCache<T>(owner: string, key: string, data: T): Promise<void> {
  const state = load(owner);
  state.cache[key] = data;
  save(owner, state);
}

export async function readCache<T>(owner: string, key: string): Promise<T | null> {
  const state = load(owner);
  return (state.cache[key] as T | undefined) ?? null;
}

export async function enqueueOperation(
  owner: string,
  entry: NewOutboxEntry,
  media?: Omit<MediaQueueRecord, "owner" | "state" | "createdAt">
): Promise<void> {
  const state = load(owner);
  const createdAt = new Date().toISOString();
  if (media) {
    state.media = [
      ...state.media.filter((m) => m.id !== media.id),
      { ...media, owner, state: "pending", createdAt },
    ];
  }
  state.outbox.push({ ...entry, seq: state.nextSeq++, owner, state: "pending", createdAt });
  save(owner, state);
}

export async function readOutbox(owner: string): Promise<OutboxRecord[]> {
  return load(owner).outbox;
}

export async function removeOutboxEntry({ owner, seq }: Pick<OutboxRecord, "owner" | "seq">): Promise<void> {
  const state = load(owner);
  state.outbox = state.outbox.filter((o) => o.seq !== seq);
  save(owner, state);
}

export async function markOutboxState(
  { owner, seq }: Pick<OutboxRecord, "owner" | "seq">,
  queueState: QueueState,
  errorMessage?: string
): Promise<void> {
  const state = load(owner);
  state.outbox = state.outbox.map((o) => (o.seq === seq ? { ...o, state: queueState, errorMessage } : o));
  save(owner, state);
}

export async function resetFailedOutbox(owner: string): Promise<void> {
  const state = load(owner);
  const retried = state.outbox
    .filter((o) => o.state === "failed")
    .map((o) => ({ ...o, seq: state.nextSeq++, state: "pending" as const, errorMessage: undefined }));
  state.outbox = [...state.outbox.filter((o) => o.state !== "failed"), ...retried];
  save(owner, state);
}

export async function pruneSentOutbox(owner: string, createdBefore: string): Promise<void> {
  const state = load(owner);
  state.outbox = state.outbox.filter((o) => o.state !== "sent" || o.createdAt >= createdBefore);
  save(owner, state);
}

export async function readPendingMedia(owner: string): Promise<MediaQueueRecord[]> {
  return load(owner).media.filter((m) => m.state === "pending");
}

export async function markMediaState(id: string, mediaState: MediaQueueState): Promise<void> {
  if (typeof window === "undefined") return;
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (!k?.startsWith("mringin_sales_store_")) continue;
    const owner = k.replace("mringin_sales_store_", "");
    const state = load(owner);
    state.media = state.media.map((m) => (m.id === id ? { ...m, state: mediaState } : m));
    save(owner, state);
  }
}
