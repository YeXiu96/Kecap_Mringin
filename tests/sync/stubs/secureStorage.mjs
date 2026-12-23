// Pengganti SecureStore: file JSON per perangkat uji.
import fs from "node:fs";

const file = `${process.env.DEVICE}.secure.json`;
const load = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {});
const save = (data) => fs.writeFileSync(file, JSON.stringify(data));

export const ExpoSecureStoreAdapter = {
  getItem: async (key) => load()[key] ?? null,
  setItem: async (key, value) => save({ ...load(), [key]: value }),
  removeItem: async (key) => {
    const data = load();
    delete data[key];
    save(data);
  },
};
