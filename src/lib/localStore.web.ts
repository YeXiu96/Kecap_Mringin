import type { MediaQueueRecord, MediaQueueState, OutboxOpKind, OutboxRecord, QueueState } from "@/lib/localStore";

export const CURRENT_SCHEMA_VERSION = 1;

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

export async function enqueueOutbox(
  owner: string,
  entry: { opKind: OutboxOpKind; entityId: string; payload: Record<string, unknown> }
): Promise<void> {
  const state = load(owner);
  state.outbox.push({
    seq: state.nextSeq++,
    owner,
    opKind: entry.opKind,
    entityId: entry.entityId,
    payload: entry.payload,
    state: "pending",
    createdAt: new Date().toISOString(),
  });
  save(owner, state);
}

export async function readOutbox(owner: string): Promise<OutboxRecord[]> {
  return load(owner).outbox;
}

export async function removeOutboxEntry(seq: number): Promise<void> {
  if (typeof window === "undefined") return;
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (!k?.startsWith("mringin_sales_store_")) continue;
    const owner = k.replace("mringin_sales_store_", "");
    const state = load(owner);
    state.outbox = state.outbox.filter((o) => o.seq !== seq);
    save(owner, state);
  }
}

export async function markOutboxState(seq: number, queueState: QueueState, errorMessage?: string): Promise<void> {
  if (typeof window === "undefined") return;
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (!k?.startsWith("mringin_sales_store_")) continue;
    const owner = k.replace("mringin_sales_store_", "");
    const state = load(owner);
    state.outbox = state.outbox.map((o) =>
      o.seq === seq ? { ...o, state: queueState, errorMessage } : o
    );
    save(owner, state);
  }
}

export async function resetFailedOutbox(owner: string): Promise<void> {
  const state = load(owner);
  state.outbox = state.outbox.map((o) =>
    o.state === "failed" ? { ...o, state: "pending", errorMessage: undefined } : o
  );
  save(owner, state);
}

export async function enqueueMedia(entry: Omit<MediaQueueRecord, "state" | "createdAt">): Promise<void> {
  const state = load(entry.owner);
  state.media = [
    ...state.media.filter((m) => m.id !== entry.id),
    { ...entry, state: "pending", createdAt: new Date().toISOString() },
  ];
  save(entry.owner, state);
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
