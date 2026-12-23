// Pengganti expo-sqlite untuk Node: SQLite sungguhan, disimpan dalam file per perangkat uji.
import { DatabaseSync } from "node:sqlite";

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

export async function openDatabaseAsync() {
  const file = new DatabaseSync(`${process.env.DEVICE}.db`);
  const db = {
    async execAsync(sql) {
      await nextTick();
      file.exec(sql);
    },
    async runAsync(sql, params) {
      await nextTick();
      file.prepare(sql).run(...params);
    },
    async getAllAsync(sql, params) {
      await nextTick();
      return file.prepare(sql).all(...params);
    },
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
