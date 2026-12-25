// Pengganti expo-sqlite untuk Node: SQLite sungguhan, satu file per HP uji.
import { DatabaseSync } from "node:sqlite";

const phone = globalThis.__PHONE__;
const turn = () =>
  new Promise((resolve) =>
    setImmediate(() => {
      if (phone.alive) resolve();
    })
  );

export async function openDatabaseAsync() {
  const file = new DatabaseSync(phone.file);
  phone.closeDatabase = () => file.close();
  const db = {
    async execAsync(sql) { await turn(); file.exec(sql); },
    async runAsync(sql, params = []) {
      await turn();
      return { lastInsertRowId: Number(file.prepare(sql).run(...params).lastInsertRowid) };
    },
    async getAllAsync(sql, params = []) { await turn(); return file.prepare(sql).all(...params); },
    async getFirstAsync(sql, params = []) { await turn(); return file.prepare(sql).get(...params) ?? null; },
    async withTransactionAsync(task) {
      await db.execAsync("BEGIN");
      try {
        await task();
        await db.execAsync("COMMIT");
      } catch (error) {
        await db.execAsync("ROLLBACK");
        throw error;
      }
    },
  };
  return db;
}
