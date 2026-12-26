// Server uji: supabase_schema.sql asli di PostgreSQL (PGlite), dengan gangguan jaringan yang bisa diatur.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SUPABASE_ENVIRONMENT = `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
  grant usage on schema auth, storage, public to anon, authenticated;
`;

export const OWNER = "00000000-0000-4000-8000-000000000001";
export const SALES_A = "00000000-0000-4000-8000-00000000000a";
export const SALES_B = "00000000-0000-4000-8000-00000000000b";

const plain = (rows) => JSON.parse(JSON.stringify(rows));
const failure = (status, message, code) => ({ data: null, status, error: { message, code } });

export async function startServer(schemaPath) {
  const db = new PGlite();
  await db.exec(SUPABASE_ENVIRONMENT);
  // PGlite tidak menyertakan pgcrypto; gen_random_uuid() sudah bawaan PostgreSQL.
  await db.exec(fs.readFileSync(schemaPath, "utf8").replace(/^create extension.*$/gim, ""));
  await db.exec("grant select, insert, update, delete on all tables in schema public to authenticated;");

  let queue = Promise.resolve();
  const exclusive = (task) => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  const server = {
    /** up | offline | hang | lost-reply | error-500 | expired */
    mode: "up",
    /** Dipanggil untuk tiap request; dipakai uji acak untuk mengganti gangguan. */
    nextMode: null,
    photoMode: "up",
    query: (sql, params) => exclusive(async () => plain((await db.query(sql, params)).rows)),

    async request(userId, sql, params) {
      const mode = server.nextMode?.() ?? server.mode;
      if (mode === "offline") return failure(0, "TypeError: Network request failed");
      if (mode === "error-500") return failure(500, "Internal Server Error");
      if (mode === "expired") return failure(401, "JWT expired");
      if (mode === "hang") return new Promise(() => {});
      const response = await exclusive(async () => {
        try {
          const rows = await db.transaction(async (tx) => {
            await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
            await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
            return (await tx.query(sql, params)).rows;
          });
          return { data: plain(rows), status: 200, error: null };
        } catch (error) {
          return failure(400, error.message, error.code);
        }
      });
      return mode === "lost-reply" ? failure(0, "TypeError: Network request failed") : response;
    },

    async reset({ warehouse = 1000, stock = 100 } = {}) {
      Object.assign(server, { mode: "up", nextMode: null, photoMode: "up" });
      await exclusive(async () => {
        await db.exec(`
          truncate auth.users, public.profiles, public.products, public.stores, public.sales_inventory, public.notes,
            public.note_items, public.settlements, public.note_payments, public.returns, public.stock_movements cascade;
        `);
        for (const [id, role] of [[OWNER, "owner"], [SALES_A, "sales"], [SALES_B, "sales"]]) {
          await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@uji.test`]);
          await db.query("alter table public.profiles disable trigger user");
          await db.query(
            `insert into public.profiles (id, full_name, role, is_active) values ($1, $2, $3, true)
             on conflict (id) do update set role = excluded.role, is_active = true`,
            [id, `Uji ${role}`, role]
          );
          await db.query("alter table public.profiles enable trigger user");
        }
        await db.query(
          `insert into public.products (name, variant, size_ml, warehouse_stock, factory_price, sales_margin, store_price, retail_price)
           values ('Kecap Manis', 'Manis', 240, $1, 8000, 1500, 9500, 11000)`,
          [warehouse]
        );
        await db.query("insert into public.stores (name, address, phone, created_by) values ('Toko Uji', 'Jl. Uji', '0812', $1)", [OWNER]);
        for (const id of [SALES_A, SALES_B]) {
          await db.query(
            "insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty) select $1, id, $2, 0 from public.products",
            [id, stock]
          );
        }
      });
    },
  };
  return server;
}
