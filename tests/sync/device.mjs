// Satu "HP" dalam proses terpisah, sehingga bisa dimatikan paksa seperti aplikasi sungguhan.
// eslint-disable-next-line import/no-unresolved -- diisi oleh run.mjs dengan versi yang diuji
import * as service from "SERVICE";
import { signOut } from "@/lib/supabase";

console.log = () => {};
console.warn = () => {};

process.on("message", async ({ id, method, args }) => {
  try {
    const result = method === "signOut" ? signOut() : await service[method](...args);
    process.send({ id, result });
  } catch (error) {
    process.send({ id, error: String(error?.stack ?? error) });
  }
});
process.send({ ready: true });
