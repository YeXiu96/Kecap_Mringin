import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-phase-e-"));
const outFile = path.join(tempDir, "syncService.cjs");

// Mock window.localStorage untuk menggunakan localStore.web.ts di Node
const storage = new Map();
globalThis.window = {
  localStorage: {
    get length() {
      return storage.size;
    },
    key(i) {
      return [...storage.keys()][i] ?? null;
    },
    getItem(k) {
      return storage.has(k) ? storage.get(k) : null;
    },
    setItem(k, v) {
      storage.set(k, v);
    },
  },
};

const uploadedPhotos = [];
const rpcCalls = [];
let networkOnline = false;
let rejectNextRpc = false;

const mediaStub = path.join(tempDir, "mediaStub.js");
const supabaseStub = path.join(tempDir, "supabaseStub.js");
const networkStub = path.join(tempDir, "networkStub.js");

fs.writeFileSync(networkStub, "export const getNetworkStateAsync = async () => ({ isConnected: true });");

fs.writeFileSync(
  mediaStub,
  `
  export async function uploadPhotoToStorage(base64, folder, recordId) {
    if (!globalThis.__TEST_HOOKS__.isOnline()) {
      throw new Error("Network request failed");
    }
    globalThis.__TEST_HOOKS__.uploadedPhotos.push({ base64, folder, recordId });
    return folder + "/" + recordId + ".jpg";
  }
`
);

fs.writeFileSync(
  supabaseStub,
  `
  export const supabase = {
    auth: {
      async getSession() {
        return { data: { session: { user: { id: "sales-1" }, access_token: "tok" } }, error: null };
      }
    },
    rpc(name, payload) {
      const respond = () => {
        if (!globalThis.__TEST_HOOKS__.isOnline()) {
          return { status: 0, error: { message: "Network request failed" } };
        }
        if (globalThis.__TEST_HOOKS__.shouldReject()) {
          return { status: 400, error: { message: "Jumlah botol dibayar melebihi sisa titipan." } };
        }
        globalThis.__TEST_HOOKS__.rpcCalls.push({ name, payload });
        return { status: 200, error: null };
      };
      const request = { setHeader: () => request, abortSignal: async () => respond() };
      return request;
    }
  };
`
);

globalThis.__TEST_HOOKS__ = {
  isOnline: () => networkOnline,
  shouldReject: () => {
    const v = rejectNextRpc;
    rejectNextRpc = false;
    return v;
  },
  uploadedPhotos,
  rpcCalls,
};

await build({
  entryPoints: [path.join(root, "src/services/syncService.ts")],
  outfile: outFile,
  bundle: true,
  platform: "node",
  format: "cjs",
  alias: {
    "@/lib/localStore": path.join(root, "src/lib/localStore.web.ts"),
    "@/lib/supabase": supabaseStub,
    "@/services/mediaService": mediaStub,
    "expo-network": networkStub,
    "@": path.join(root, "src"),
  },
});

const require = createRequire(import.meta.url);
const sync = require(outFile);

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

await test("Saat offline, foto dan nota disimpan di media_queue & outbox lalu ditunda tanpa hilang", async () => {
  networkOnline = false;
  const submitted = await sync.submitOperation({
    userId: "sales-1",
    opKind: "CREATE_NOTE",
    entityId: "note-uuid-1",
    payload: { p_note_id: "note-uuid-1" },
    localPhoto: {
      id: "note-uuid-1",
      localUri: "file:///tmp/nota1.jpg",
      base64: "Zm90bw==",
      folder: "notes",
      remotePath: "notes/note-uuid-1.jpg",
    },
  });

  assert.equal(submitted.queued, true);

  const res = await sync.syncAll("sales-1");
  assert.equal(res, "offline");
  const status = await sync.getSyncStatus("sales-1");
  assert.equal(status.pendingMedia, 1);
  assert.equal(status.pendingOutbox, 1);
  assert.equal(uploadedPhotos.length, 0);
  assert.equal(rpcCalls.length, 0);
});

await test("Saat jaringan pulih, media_queue diupload lebih dulu sebelum outbox FIFO dikirim", async () => {
  networkOnline = true;
  const res = await sync.syncAll("sales-1");
  assert.equal(res, "synced");
  assert.equal(uploadedPhotos.length, 1);
  assert.equal(uploadedPhotos[0].recordId, "note-uuid-1");
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, "create_distribution_note");
  assert.equal(rpcCalls[0].payload.p_note_id, "note-uuid-1");

  const status = await sync.getSyncStatus("sales-1");
  assert.deepEqual(status, { pendingOutbox: 0, failedOutbox: 0, pendingMedia: 0 });
});

await test("Penolakan permanen server menandai outbox sebagai failed tanpa menghentikan antrean lain", async () => {
  networkOnline = false;
  await sync.submitOperation({
    userId: "sales-1",
    opKind: "RECORD_PAYMENT",
    entityId: "pay-uuid-1",
    payload: { p_payment_id: "pay-uuid-1" },
  });
  networkOnline = true;
  rejectNextRpc = true;
  await sync.syncAll("sales-1");
  const status = await sync.getSyncStatus("sales-1");
  assert.equal(status.failedOutbox, 1);
  assert.equal(status.pendingOutbox, 0);
});

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (e) lolos.`);
