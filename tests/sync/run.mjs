// Uji sinkronisasi pesanan: versi awal (tag baseline-offline) dibandingkan dengan versi outbox (kode saat ini).
// Jalankan: npm run test:sync
import { build } from "esbuild";
import { execFileSync, fork } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./server.mjs";

const ROUNDS = 10;
const RANDOM_RUNS = 120;
const OPERATIONS_PER_RUN = 25;
const SEED = 12345;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "order-sync-"));
const { db, network, port } = await startServer(root);

const setNetwork = (mode) => {
  network.mode = () => mode;
};

async function bundle(version, service) {
  const stub = (name) => path.join(here, "stubs", name);
  await build({
    entryPoints: [path.join(here, "device.mjs")],
    outfile: path.join(temp, `${version}.cjs`),
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["node:sqlite"],
    nodePaths: [path.join(root, "node_modules")],
    logLevel: "error",
    alias: {
      SERVICE: service,
      "expo-sqlite": stub("expo-sqlite.mjs"),
      "@/lib/secureStorage": stub("secureStorage.mjs"),
      "@/lib/supabase": stub("supabase.mjs"),
      "@/lib/orderStore": path.join(root, "src/lib/orderStore.ts"),
    },
  });
}

const servicePath = "src/services/orderHistoryService.ts";
const baselineService = path.join(temp, "baselineService.ts");
fs.writeFileSync(baselineService, execFileSync("git", ["show", `baseline-offline:${servicePath}`], { cwd: root }));
await bundle("baseline", baselineService);
await bundle("outbox", path.join(root, servicePath));

let deviceCount = 0;
const newDevice = () => path.join(temp, `device-${++deviceCount}`);

async function newUser() {
  const id = crypto.randomUUID();
  await db.query("INSERT INTO auth.users VALUES ($1)", [id]);
  return id;
}

async function openApp(version, user, device) {
  const child = fork(path.join(temp, `${version}.cjs`), {
    env: { ...process.env, DEVICE: device, USER_ID: user, SERVER_PORT: String(port), NODE_NO_WARNINGS: "1" },
  });
  await new Promise((resolve) => child.once("message", resolve));
  const waiting = new Map();
  let nextId = 0;
  child.on("message", ({ id, result, error }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(result);
  });
  const call = (method, ...args) =>
    new Promise((resolve, reject) => {
      waiting.set(++nextId, { resolve, reject });
      child.send({ id: nextId, method, args });
    });
  return {
    create: (order) => call("saveOrder", order, user),
    cancel: (order) => call("deleteOrder", order.orderId, user),
    complete: (order) => call("updateOrderStatus", order.orderId, "COMPLETED", user),
    openOrders: () => call("getOrderHistory", user),
    readLocal: () => call("getLocalOrders", user),
    sync: () => call("syncOrders", user),
    signOut: () => call("signOut"),
    kill: () =>
      new Promise((resolve) => {
        child.once("exit", resolve);
        child.kill("SIGKILL");
      }),
  };
}

let clock = Date.parse("2026-12-24T00:00:00Z");
const newOrder = (changes = {}) => ({
  orderId: crypto.randomUUID(), productName: "Kecap Mringin", quantity: 1, remainingStock: 1, subtotal: 15000,
  discountAmount: 0, finalPrice: 15000, status: "CONFIRMED", timestamp: "", createdAt: new Date((clock += 1000)).toISOString(),
  ...changes,
});

const statuses = (orders) => orders.map((o) => `${o.orderId}=${o.status}`).sort().join();
const expected = (map) => [...map].map(([id, status]) => `${id}=${status}`).sort().join();
async function serverStatuses(user) {
  const { rows } = await db.query("SELECT order_id, status FROM orders WHERE user_id = $1", [user]);
  return rows.map((row) => `${row.order_id}=${row.status}`).sort().join();
}

/** Internet kembali, layar Pesanan dibuka dua kali, lalu HP dan server dibandingkan dengan hasil yang seharusnya. */
async function correctAfterReconnect(app, user, model) {
  setNetwork("up");
  await app.openOrders();
  const phone = statuses(await app.openOrders());
  return phone === expected(model) && (await serverStatuses(user)) === expected(model);
}

const scenarios = {
  "Cancel while offline": async (version, user, device) => {
    const app = await openApp(version, user, device);
    const a = newOrder();
    await app.create(a);
    await app.openOrders();
    setNetwork("down");
    await app.cancel(a);
    return [app, new Map()];
  },
  "Complete while offline": async (version, user, device) => {
    const app = await openApp(version, user, device);
    const b = newOrder();
    await app.create(b);
    await app.openOrders();
    setNetwork("down");
    await app.complete(b);
    return [app, new Map([[b.orderId, "COMPLETED"]])];
  },
  "Create while offline": async (version, user, device) => {
    const app = await openApp(version, user, device);
    const c = newOrder();
    setNetwork("down");
    await app.create(c);
    return [app, new Map([[c.orderId, "CONFIRMED"]])];
  },
  "App killed before synchronization": async (version, user, device) => {
    const app = await openApp(version, user, device);
    const [a, b, c] = [newOrder(), newOrder(), newOrder()];
    await app.create(a);
    await app.create(b);
    await app.openOrders();
    setNetwork("down");
    await app.create(c);
    await app.cancel(a);
    await app.complete(b);
    await app.kill();
    return [await openApp(version, user, device), new Map([[b.orderId, "COMPLETED"], [c.orderId, "CONFIRMED"]])];
  },
  "Response lost after server commit": async (version, user, device) => {
    const app = await openApp(version, user, device);
    const d = newOrder();
    setNetwork("lose");
    await app.create(d);
    await app.openOrders();
    return [app, new Map([[d.orderId, "CONFIRMED"]])];
  },
};

console.log(`Correct final state on phone and server, out of ${ROUNDS} rounds`);
const summary = {};
let failed = false;
for (const [name, scenario] of Object.entries(scenarios)) {
  summary[name] = {};
  for (const version of ["baseline", "outbox"]) {
    let correct = 0;
    for (let round = 0; round < ROUNDS; round++) {
      setNetwork("up");
      const user = await newUser();
      const [app, model] = await scenario(version, user, newDevice());
      if (await correctAfterReconnect(app, user, model)) correct++;
      await app.kill();
    }
    summary[name][version] = `${correct}/${ROUNDS}`;
    if (version === "outbox" && correct < ROUNDS) failed = true;
  }
}
console.table(summary);

async function check(name, test) {
  setNetwork("up");
  const passed = await test();
  if (!passed) failed = true;
  console.log(passed ? "PASS" : "FAIL", name);
}

await check("signed-out session never discards queued changes", async () => {
  const [user, device, b] = [await newUser(), newDevice(), newOrder()];
  let app = await openApp("outbox", user, device);
  await app.create(b);
  await app.openOrders();
  // Logout dua kali diuji: tepat saat sinkronisasi berjalan, lalu saat antrean masih berisi.
  for (const network of ["up", "down"]) {
    setNetwork(network);
    await app.complete(b);
    await app.signOut();
    setNetwork("up");
    await app.sync();
    await app.kill();
    app = await openApp("outbox", user, device);
  }
  const correct = await correctAfterReconnect(app, user, new Map([[b.orderId, "COMPLETED"]]));
  await app.kill();
  return correct;
});

await check("rejected order stays on the phone as failed and does not block others", async () => {
  const user = await newUser();
  const app = await openApp("outbox", user, newDevice());
  const [bad, good] = [newOrder({ quantity: "abc" }), newOrder()];
  await app.create(bad);
  await app.create(good);
  await app.openOrders();
  const phone = new Map((await app.readLocal()).map((o) => [o.orderId, o.syncState]));
  await app.kill();
  return phone.get(bad.orderId) === "failed" && phone.get(good.orderId) === undefined
    && (await serverStatuses(user)) === `${good.orderId}=CONFIRMED`;
});

let state = SEED;
const random = () => (state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
let mismatches = 0;
for (let run = 0; run < RANDOM_RUNS; run++) {
  const [user, device, model] = [await newUser(), newDevice(), new Map()];
  let app = await openApp("outbox", user, device);
  network.mode = () => {
    const x = random();
    return x < 0.45 ? "up" : x < 0.65 ? "down" : x < 0.85 ? "lose" : "error";
  };
  for (let i = 0; i < OPERATIONS_PER_RUN; i++) {
    const ids = [...model.keys()];
    const target = { orderId: ids[Math.floor(random() * ids.length)] };
    const action = random();
    if (ids.length === 0 || action < 0.4) {
      const order = newOrder();
      await app.create(order);
      model.set(order.orderId, "CONFIRMED");
    } else if (action < 0.6) {
      await app.cancel(target);
      model.delete(target.orderId);
    } else if (action < 0.8) {
      await app.complete(target);
      model.set(target.orderId, "COMPLETED");
    } else if (action < 0.9) {
      await app.openOrders();
    } else {
      await app.kill();
      app = await openApp("outbox", user, device);
    }
  }
  if (!(await correctAfterReconnect(app, user, model))) mismatches++;
  await app.kill();
}
if (mismatches > 0) failed = true;
console.log(`Random faults: ${RANDOM_RUNS} runs, ${RANDOM_RUNS * OPERATIONS_PER_RUN} operations, ${mismatches} mismatches`);

fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit(failed ? 1 : 0);
