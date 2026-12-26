// Pengganti klien Supabase: menerjemahkan query aplikasi menjadi SQL ke server uji.
const phone = globalThis.__PHONE__;
const never = () => new Promise(() => {});

async function send(userId, sql, params, signal) {
  if (!phone.alive) return never();
  const aborted = new Promise((resolve) => {
    signal?.addEventListener("abort", () =>
      resolve({ data: null, status: 0, error: { message: "AbortError: Aborted" } })
    );
  });
  const response = await Promise.race([phone.server.request(userId, sql, params), aborted]);
  return phone.alive ? response : never();
}

class Query {
  constructor(table) {
    Object.assign(this, { table, where: [], params: [], tail: "", one: false });
  }
  filter(column, operator, value) {
    this.params.push(value);
    this.where.push(`${column} ${operator} $${this.params.length}`);
    return this;
  }
  select() { return this; }
  insert(values) { this.verb = "insert"; this.values = values; return this; }
  update(values) { this.verb = "update"; this.values = values; return this; }
  delete() { this.verb = "delete"; return this; }
  sql() {
    const where = this.where.length ? ` where ${this.where.join(" and ")}` : "";
    const table = `public.${this.table}`;
    if (!this.verb) return `select * from ${table}${where}${this.tail}`;
    if (this.verb === "delete") return `delete from ${table}${where} returning *`;
    const columns = Object.keys(this.values);
    const slots = columns.map((column) => `$${this.params.push(this.values[column])}`);
    if (this.verb === "insert") return `insert into ${table} (${columns}) values (${slots}) returning *`;
    return `update ${table} set ${columns.map((column, i) => `${column} = ${slots[i]}`)}${where} returning *`;
  }
  eq(column, value) { return this.filter(column, "=", value); }
  lt(column, value) { return this.filter(column, "<", value); }
  is(column) { this.where.push(`${column} is null`); return this; }
  in(column, values) { this.params.push(values); this.where.push(`${column} = any($${this.params.length})`); return this; }
  order(column, { ascending }) { this.tail += ` order by ${column} ${ascending ? "asc" : "desc"}`; return this; }
  limit(count) { this.tail += ` limit ${count}`; return this; }
  single() { this.one = true; return this; }
  async then(resolve, reject) {
    const response = await send(phone.userId, this.sql(), this.params);
    if (this.one && !response.error) {
      response.data = response.data[0] ?? null;
      if (!response.data) response.error = { message: "0 rows" };
    }
    return Promise.resolve(response).then(resolve, reject);
  }
}

class Rpc {
  constructor(name, payload) { Object.assign(this, { name, payload, userId: phone.userId }); }
  setHeader(_, value) { this.userId = value.replace("Bearer token:", ""); return this; }
  abortSignal(signal) { this.signal = signal; return this; }
  then(resolve, reject) {
    const keys = Object.keys(this.payload);
    const args = keys.map((key, i) => `${key} => $${i + 1}${key === "p_items" ? "::jsonb" : ""}`).join(", ");
    const params = keys.map((key) => (key === "p_items" ? JSON.stringify(this.payload[key]) : this.payload[key]));
    return send(this.userId, `select public.${this.name}(${args}) as result`, params, this.signal)
      .then((response) => (response.data ? { ...response, data: response.data[0]?.result } : response))
      .then(resolve, reject);
  }
}

export const supabase = {
  from: (table) => new Query(table),
  rpc: (name, payload) => new Rpc(name, payload),
  auth: {
    getSession: async () => ({
      data: { session: phone.userId ? { user: { id: phone.userId }, access_token: `token:${phone.userId}` } : null },
      error: null,
    }),
    refreshSession: async () => {
      phone.refreshed += 1;
      if (phone.server.mode === "expired") phone.server.mode = "up";
      return { data: {}, error: null };
    },
  },
};
