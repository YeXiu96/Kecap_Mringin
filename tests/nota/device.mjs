// HP uji: service aplikasi yang asli dengan SQLite sungguhan. Setiap openDevice() sama dengan membuka aplikasi.
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);

export async function buildApp(root, outfile) {
  const here = path.join(root, "tests/nota");
  await build({
    stdin: {
      contents: `
        export * as notes from "@/services/noteService";
        export * as inventory from "@/services/inventoryService";
        export * as settlements from "@/services/settlementService";
        export * as sync from "@/services/syncService";
        export { setActiveUserId } from "@/lib/activeUser";
        export { readOutbox } from "@/lib/localStore";
      `,
      resolveDir: root,
    },
    outfile,
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["node:sqlite", "node:crypto"],
    // Jeda di aplikasi (5 detik, 60 detik, ...) dipercepat 100 kali.
    define: { setTimeout: "globalThis.__fastTimeout" },
    alias: {
      "@/lib/supabase": path.join(here, "stubs/supabase.mjs"),
      "@/services/mediaService": path.join(here, "stubs/media.mjs"),
      "expo-sqlite": path.join(here, "stubs/expo-sqlite.mjs"),
      "expo-crypto": path.join(here, "stubs/expo-crypto.mjs"),
      "expo-network": path.join(here, "stubs/expo-network.mjs"),
      "@": path.join(root, "src"),
    },
  });
}

globalThis.__fastTimeout = (fn, ms) => setTimeout(fn, ms / 100);

export function openDevice(appFile, server, file, userId) {
  const phone = { alive: true, server, file, userId, refreshed: 0 };
  globalThis.__PHONE__ = phone;
  delete require.cache[require.resolve(appFile)];
  const app = require(appFile);
  app.setActiveUserId(userId);
  return {
    ...app,
    phone,
    login(nextUserId) {
      phone.userId = nextUserId;
      app.setActiveUserId(nextUserId);
    },
    /** Aplikasi dimatikan paksa: request berhenti dan SQLite tertutup, transaksi yang belum selesai batal. */
    kill() {
      phone.alive = false;
      phone.closeDatabase?.();
    },
  };
}
