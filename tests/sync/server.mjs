// Server uji: PostgreSQL (PGlite) dengan skema dan policy RLS proyek ini, di balik REST API minimal
// yang melayani empat jenis permintaan supabase-js yang dipakai aplikasi.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import http from "node:http";

const COLUMNS = new Set([
  "order_id", "user_id", "product_name", "quantity", "subtotal", "discount_amount", "final_price", "status", "created_at",
]);

export async function startServer(root) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('test.user', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  `);
  for (const file of ["supabase_orders.sql", "supabase_orders_sync.sql"]) {
    await db.exec(fs.readFileSync(`${root}/${file}`, "utf8"));
  }

  // "up", "down" (koneksi putus), "lose" (diproses, tetapi jawabannya hilang), "hang", atau "error" (HTTP 500).
  const network = { mode: () => "up" };

  async function execute(request, body) {
    const url = new URL(request.url, "http://test");
    const token = (request.headers.authorization ?? "").replace("Bearer ", "");
    const user = token === "anon" ? "" : token;
    const params = [];
    const bind = (value) => `$${params.push(value)}`;
    const names = (row) => {
      const keys = Object.keys(row);
      if (!keys.every((key) => COLUMNS.has(key))) throw new Error("unknown column");
      return keys;
    };
    const where = [...url.searchParams]
      .filter(([key, value]) => COLUMNS.has(key) && value.startsWith("eq."))
      .map(([key, value]) => `${key}::text = ${bind(value.slice(3))}`)
      .join(" AND ");

    let sql;
    if (request.method === "GET") {
      sql = `SELECT * FROM orders WHERE ${where} ORDER BY created_at DESC LIMIT ${bind(+(url.searchParams.get("limit") ?? 1000))}`;
    } else if (request.method === "POST") {
      const row = Array.isArray(body) ? body[0] : body;
      const keys = names(row);
      sql = `INSERT INTO orders (${keys}) VALUES (${keys.map((key) => bind(row[key]))})`;
      if (request.headers.prefer?.includes("ignore-duplicates")) sql += " ON CONFLICT (order_id) DO NOTHING";
    } else if (request.method === "PATCH") {
      sql = `UPDATE orders SET ${names(body).map((key) => `${key} = ${bind(body[key])}`)} WHERE ${where}`;
    } else {
      sql = `DELETE FROM orders WHERE ${where}`;
    }

    return db.transaction(async (tx) => {
      await tx.query("SELECT set_config('test.user', $1, true)", [user]);
      await tx.exec(`SET LOCAL ROLE ${user ? "authenticated" : "anon"}`);
      return (await tx.query(sql, params)).rows;
    });
  }

  const server = http.createServer(async (request, response) => {
    const mode = network.mode();
    let raw = "";
    for await (const chunk of request) raw += chunk;
    if (mode === "down") return request.socket.destroy();
    if (mode === "hang") return;
    const reply = (status, data) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(data === undefined ? "" : JSON.stringify(data));
    };
    if (mode === "error") return reply(500, { message: "simulated failure" });
    try {
      const rows = await execute(request, raw ? JSON.parse(raw) : null);
      if (mode === "lose") return request.socket.destroy();
      if (request.method === "GET") reply(200, rows);
      else reply(request.method === "POST" ? 201 : 204);
    } catch (error) {
      reply(400, { message: error.message, code: error.code });
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return { db, network, port: server.address().port };
}
