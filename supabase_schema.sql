-- ============================================================================
-- SKEMA DATABASE NOTA SALES MRINGIN (Supabase PostgreSQL + RLS + RPC)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES & ROLE-BASED ACCESS CONTROL
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'sales' check (role in ('owner', 'sales')),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper: cek apakah user saat ini owner aktif
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner' and is_active = true
  );
$$;

-- Helper: cek apakah user saat ini pengguna aktif (owner atau sales)
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  );
$$;

-- Trigger signup: setiap pendaftaran baru default role = 'sales' dan is_active = false
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, is_active)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    'sales',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Proteksi ekstra: sales tidak boleh mengubah role atau is_active miliknya sendiri
create or replace function public.prevent_role_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
      raise exception 'Hanya owner yang dapat mengubah role atau status aktif akun.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_self_escalation on public.profiles;
create trigger trg_prevent_role_self_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_self_escalation();

drop policy if exists "profiles_select_own_or_owner" on public.profiles;
create policy "profiles_select_own_or_owner"
  on public.profiles for select
  using (auth.uid() = id or public.is_owner());

drop policy if exists "profiles_update_own_or_owner" on public.profiles;
create policy "profiles_update_own_or_owner"
  on public.profiles for update
  using (auth.uid() = id or public.is_owner())
  with check (auth.uid() = id or public.is_owner());

-- RPC untuk owner mengaktifkan/menonaktifkan akun sales
create or replace function public.owner_set_account_status(
  p_user_id uuid,
  p_is_active boolean
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.profiles;
begin
  if not public.is_owner() then
    raise exception 'Akses ditolak: hanya owner yang dapat mengaktifkan akun.';
  end if;

  update public.profiles
  set is_active = p_is_active
  where id = p_user_id
  returning * into v_updated;

  if not found then
    raise exception 'Profil pengguna tidak ditemukan.';
  end if;

  return v_updated;
end;
$$;

-- Owner menghapus akun sales. Akun yang sudah punya riwayat hanya dinonaktifkan.
create or replace function public.owner_delete_sales_account(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Akses ditolak: hanya owner yang dapat menghapus akun.';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id and role = 'sales') then
    raise exception 'Akun sales tidak ditemukan.';
  end if;

  begin
    delete from auth.users where id = p_user_id;
    return 'deleted';
  exception when foreign_key_violation then
    update public.profiles set is_active = false where id = p_user_id;
    return 'deactivated';
  end;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. PRODUK, TOKO, & STOK 3 LOKASI
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  variant text not null,
  size_ml int not null check (size_ml > 0),
  warehouse_stock int not null default 0 check (warehouse_stock >= 0),
  factory_price int not null check (factory_price >= 0),
  sales_margin int not null check (sales_margin >= 0),
  store_price int not null check (store_price >= 0),
  retail_price int not null check (retail_price >= 0),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.products enable row level security;

drop policy if exists "products_select_active_users" on public.products;
create policy "products_select_active_users"
  on public.products for select
  using (public.is_active_user());

drop policy if exists "products_manage_owner" on public.products;
create policy "products_manage_owner"
  on public.products for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  phone text not null default '',
  maps_url text,
  photo_path text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.stores enable row level security;

drop policy if exists "stores_select_active_users" on public.stores;
create policy "stores_select_active_users"
  on public.stores for select
  using (public.is_active_user());

drop policy if exists "stores_insert_active_users" on public.stores;
create policy "stores_insert_active_users"
  on public.stores for insert
  with check (public.is_active_user() and created_by = auth.uid());

-- Toko diubah atau dihapus oleh owner atau sales yang mendaftarkannya. Toko yang sudah punya nota
-- tidak bisa dihapus karena masih dirujuk nota tersebut.
drop policy if exists "stores_update_owner" on public.stores;
drop policy if exists "stores_update_active_users" on public.stores;
create policy "stores_update_active_users"
  on public.stores for update
  using (public.is_active_user())
  with check (public.is_active_user());

drop policy if exists "stores_delete_active_users" on public.stores;
create policy "stores_delete_active_users"
  on public.stores for delete
  using (public.is_active_user());

create table if not exists public.sales_inventory (
  sales_id uuid not null references public.profiles(id),
  product_id uuid not null references public.products(id),
  good_qty int not null default 0 check (good_qty >= 0),
  damaged_qty int not null default 0 check (damaged_qty >= 0),
  updated_at timestamptz not null default now(),
  primary key (sales_id, product_id)
);

alter table public.sales_inventory enable row level security;

drop policy if exists "sales_inventory_select" on public.sales_inventory;
create policy "sales_inventory_select"
  on public.sales_inventory for select
  using (public.is_owner() or (public.is_active_user() and sales_id = auth.uid()));

-- ----------------------------------------------------------------------------
-- 3. NOTA, ITEM NOTA (SNAPSHOT HARGA), & PEMBAYARAN APPEND-ONLY
-- ----------------------------------------------------------------------------
create table if not exists public.notes (
  id uuid primary key,
  store_id uuid not null references public.stores(id),
  creator_sales_id uuid not null references public.profiles(id),
  assigned_sales_id uuid not null references public.profiles(id),
  note_type text not null check (note_type in ('UPFRONT', 'CONSIGNMENT')),
  color_status text not null check (color_status in ('WHITE', 'RED')),
  lifecycle_status text not null default 'ACTIVE' check (lifecycle_status in ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  photo_path text,
  cancel_reason text,
  cancelled_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;

drop policy if exists "notes_select" on public.notes;
create policy "notes_select"
  on public.notes for select
  using (
    public.is_owner()
    or (
      public.is_active_user()
      and (creator_sales_id = auth.uid() or assigned_sales_id = auth.uid())
    )
  );

-- Nota hanya berubah lewat RPC di bawah, supaya status, stok, dan pembayaran selalu cocok.
drop policy if exists "notes_insert_creator" on public.notes;
drop policy if exists "notes_update_creator_or_owner" on public.notes;

create table if not exists public.note_items (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  qty_initial int not null check (qty_initial > 0),
  qty_paid int not null default 0 check (qty_paid >= 0),
  qty_withdrawn int not null default 0 check (qty_withdrawn >= 0),
  qty_damaged int not null default 0 check (qty_damaged >= 0),
  factory_price_snapshot int not null check (factory_price_snapshot >= 0),
  sales_margin_snapshot int not null check (sales_margin_snapshot >= 0),
  store_price_snapshot int not null check (store_price_snapshot >= 0),
  constraint chk_note_item_qty_balance
    check (qty_paid + qty_withdrawn + qty_damaged <= qty_initial)
);

alter table public.note_items enable row level security;

drop policy if exists "note_items_select" on public.note_items;
create policy "note_items_select"
  on public.note_items for select
  using (
    exists (
      select 1 from public.notes n
      where n.id = note_items.note_id
        and (public.is_owner() or (public.is_active_user() and (n.creator_sales_id = auth.uid() or n.assigned_sales_id = auth.uid())))
    )
  );

-- ----------------------------------------------------------------------------
-- 4. SETORAN HARIAN, PEMBAYARAN APPEND-ONLY, & RETUR
-- ----------------------------------------------------------------------------
create table if not exists public.settlements (
  id uuid primary key,
  sales_id uuid not null references public.profiles(id),
  settlement_date date not null default current_date,
  expected_cash int not null check (expected_cash >= 0),
  submitted_cash int not null check (submitted_cash >= 0),
  expected_good_stock int not null check (expected_good_stock >= 0),
  submitted_good_stock int not null check (submitted_good_stock >= 0),
  submitted_damaged_stock int not null check (submitted_damaged_stock >= 0),
  discrepancy_note text,
  status text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'DISCREPANCY')),
  confirmed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Diisi saat barang rusak diserahkan ke owner, supaya koreksi verifikasi tidak menyerahkannya dua kali.
alter table public.settlements add column if not exists damaged_received_at timestamptz;
update public.settlements set damaged_received_at = created_at
where status = 'CONFIRMED' and damaged_received_at is null;

alter table public.settlements enable row level security;

drop policy if exists "settlements_select" on public.settlements;
create policy "settlements_select"
  on public.settlements for select
  using (public.is_owner() or (public.is_active_user() and sales_id = auth.uid()));

create table if not exists public.note_payments (
  id uuid primary key,
  note_id uuid not null references public.notes(id) on delete cascade,
  note_item_id uuid not null references public.note_items(id) on delete cascade,
  qty_paid int not null check (qty_paid > 0),
  amount_received int not null check (amount_received >= 0),
  factory_amount int not null check (factory_amount >= 0),
  sales_amount int not null check (sales_amount >= 0),
  received_by uuid not null references public.profiles(id),
  settlement_id uuid references public.settlements(id),
  photo_path text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.note_payments enable row level security;

drop policy if exists "note_payments_select" on public.note_payments;
create policy "note_payments_select"
  on public.note_payments for select
  using (
    exists (
      select 1 from public.notes n
      where n.id = note_payments.note_id
        and (public.is_owner() or (public.is_active_user() and (n.creator_sales_id = auth.uid() or n.assigned_sales_id = auth.uid())))
    )
  );

-- Validasi append-only payment di server: tolak jika qty_paid melebihi sisa titipan
create or replace function public.enforce_payment_within_remaining()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.note_items;
  v_remaining int;
begin
  select * into v_item
  from public.note_items
  where id = new.note_item_id and note_id = new.note_id
  for update;

  if not found then
    raise exception 'Item nota tidak ditemukan.';
  end if;

  v_remaining := v_item.qty_initial - v_item.qty_paid - v_item.qty_withdrawn - v_item.qty_damaged;
  if new.qty_paid > v_remaining then
    raise exception 'Jumlah botol dibayar (%) melebihi sisa titipan (%).', new.qty_paid, v_remaining;
  end if;

  update public.note_items
  set qty_paid = qty_paid + new.qty_paid
  where id = new.note_item_id;

  return new;
end;
$$;

drop trigger if exists trg_enforce_payment_within_remaining on public.note_payments;
create trigger trg_enforce_payment_within_remaining
  before insert on public.note_payments
  for each row execute function public.enforce_payment_within_remaining();

create table if not exists public.returns (
  id uuid primary key,
  note_id uuid not null references public.notes(id) on delete cascade,
  note_item_id uuid not null references public.note_items(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  sales_id uuid not null references public.profiles(id),
  qty int not null check (qty > 0),
  reason text not null,
  resolution text not null check (resolution in ('REPLACE_GOOD', 'PRODUCTION_LOSS')),
  photo_path text,
  created_at timestamptz not null default now()
);

alter table public.returns enable row level security;

drop policy if exists "returns_select" on public.returns;
create policy "returns_select"
  on public.returns for select
  using (public.is_owner() or (public.is_active_user() and sales_id = auth.uid()));

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  sales_id uuid references public.profiles(id),
  store_id uuid references public.stores(id),
  note_id uuid references public.notes(id),
  movement_type text not null check (
    movement_type in (
      'WAREHOUSE_TO_SALES',
      'SALES_PICKUP',
      'SALES_RETURN_WAREHOUSE',
      'SALES_PICKUP_CANCELLED',
      'SALES_RETURN_CANCELLED',
      'SOLD_UPFRONT',
      'CONSIGNMENT_OUT',
      'CONSIGNMENT_SOLD',
      'CONSIGNMENT_RETURN_GOOD',
      'RETURN_DAMAGED',
      'SETTLEMENT_RETURN'
    )
  ),
  qty int not null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancel_reason text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.stock_movements enable row level security;

-- Migrasi aman untuk database lama yang tabel stock_movements-nya sudah terlanjur dibuat
alter table public.stock_movements add column if not exists cancelled_at timestamptz;
alter table public.stock_movements add column if not exists cancelled_by uuid references public.profiles(id);
alter table public.stock_movements add column if not exists cancel_reason text;

alter table public.stock_movements drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check check (
  movement_type in (
    'WAREHOUSE_TO_SALES',
    'SALES_PICKUP',
    'SALES_RETURN_WAREHOUSE',
    'SALES_PICKUP_CANCELLED',
    'SALES_RETURN_CANCELLED',
    'SOLD_UPFRONT',
    'CONSIGNMENT_OUT',
    'CONSIGNMENT_SOLD',
    'CONSIGNMENT_RETURN_GOOD',
    'RETURN_DAMAGED',
    'SETTLEMENT_RETURN'
  )
);

drop policy if exists "stock_movements_select" on public.stock_movements;
create policy "stock_movements_select"
  on public.stock_movements for select
  using (public.is_owner() or (public.is_active_user() and sales_id = auth.uid()));

-- ----------------------------------------------------------------------------
-- 5. RPC STOK & DISTRIBUSI (TAHAP B)
-- ----------------------------------------------------------------------------

-- Owner menyerahkan stok dari gudang ke stok bawaan sales secara atomik
create or replace function public.warehouse_to_sales(
  p_sales_id uuid,
  p_product_id uuid,
  p_qty int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse_stock int;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang dapat menyerahkan barang dari gudang.';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Jumlah serah terima harus lebih dari 0.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_sales_id and role = 'sales' and is_active = true
  ) then
    raise exception 'Akun sales tidak ditemukan atau belum aktif.';
  end if;

  select warehouse_stock into v_warehouse_stock
  from public.products
  where id = p_product_id and is_active = true
  for update;

  if not found then
    raise exception 'Produk tidak ditemukan atau tidak aktif.';
  end if;

  if v_warehouse_stock < p_qty then
    raise exception 'Stok gudang tidak mencukupi (tersedia: %, diminta: %).', v_warehouse_stock, p_qty;
  end if;

  update public.products
  set warehouse_stock = warehouse_stock - p_qty,
      updated_at = now()
  where id = p_product_id;

  insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
  values (p_sales_id, p_product_id, p_qty, 0, now())
  on conflict (sales_id, product_id) do update
    set good_qty = public.sales_inventory.good_qty + p_qty,
        updated_at = now();

  insert into public.stock_movements (product_id, sales_id, movement_type, qty, created_by)
  values (p_product_id, p_sales_id, 'WAREHOUSE_TO_SALES', p_qty, auth.uid());
end;
$$;

-- Owner menambah (atau mengoreksi dengan angka minus) stok gudang tanpa menimpa pengambilan sales
create or replace function public.adjust_warehouse_stock(
  p_product_id uuid,
  p_delta int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stock int;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang dapat mengubah stok gudang.';
  end if;

  if p_delta is null or p_delta = 0 then
    raise exception 'Jumlah perubahan stok tidak boleh 0.';
  end if;

  select warehouse_stock into v_stock from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produk tidak ditemukan.';
  end if;

  if v_stock + p_delta < 0 then
    raise exception 'Stok gudang tinggal % botol, tidak bisa dikurangi %.', v_stock, -p_delta;
  end if;

  update public.products
  set warehouse_stock = v_stock + p_delta, updated_at = now()
  where id = p_product_id;
  return v_stock + p_delta;
end;
$$;

-- Sales mengambil stok langsung dari gudang ke stok bawaan sendiri (ALUR_TERBARU Bagian 4)
create or replace function public.sales_pickup_stock(
  p_movement_id uuid,
  p_product_id uuid,
  p_qty int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_warehouse_stock int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Jumlah pengambilan harus lebih dari 0.';
  end if;

  if exists (select 1 from public.stock_movements where id = p_movement_id) then
    return p_movement_id; -- Idempotent
  end if;

  select warehouse_stock into v_warehouse_stock
  from public.products
  where id = p_product_id and is_active = true
  for update;

  if not found then
    raise exception 'Produk tidak ditemukan atau tidak aktif.';
  end if;

  if v_warehouse_stock < p_qty then
    raise exception 'Stok gudang tidak mencukupi (tersedia: %, diminta: %).', v_warehouse_stock, p_qty;
  end if;

  update public.products
  set warehouse_stock = warehouse_stock - p_qty,
      updated_at = now()
  where id = p_product_id;

  insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
  values (v_uid, p_product_id, p_qty, 0, now())
  on conflict (sales_id, product_id) do update
    set good_qty = public.sales_inventory.good_qty + p_qty,
        updated_at = now();

  insert into public.stock_movements (id, product_id, sales_id, movement_type, qty, created_by)
  values (p_movement_id, p_product_id, v_uid, 'SALES_PICKUP', p_qty, v_uid);

  return p_movement_id;
end;
$$;

-- Sales mengembalikan sisa stok layak ke gudang (ALUR_TERBARU Bagian 4)
create or replace function public.sales_return_to_warehouse(
  p_movement_id uuid,
  p_product_id uuid,
  p_qty int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sales_good int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Jumlah pengembalian harus lebih dari 0.';
  end if;

  if exists (select 1 from public.stock_movements where id = p_movement_id) then
    return p_movement_id; -- Idempotent
  end if;

  select good_qty into v_sales_good
  from public.sales_inventory
  where sales_id = v_uid and product_id = p_product_id
  for update;

  if not found or v_sales_good < p_qty then
    raise exception 'Stok bawaan sales tidak mencukupi (tersedia: %, diminta: %).', coalesce(v_sales_good, 0), p_qty;
  end if;

  update public.sales_inventory
  set good_qty = good_qty - p_qty,
      updated_at = now()
  where sales_id = v_uid and product_id = p_product_id;

  update public.products
  set warehouse_stock = warehouse_stock + p_qty,
      updated_at = now()
  where id = p_product_id;

  insert into public.stock_movements (id, product_id, sales_id, movement_type, qty, created_by)
  values (p_movement_id, p_product_id, v_uid, 'SALES_RETURN_WAREHOUSE', p_qty, v_uid);

  return p_movement_id;
end;
$$;

-- Membatalkan salah input ambil/kembalikan barang di hari yang sama (tetap tercatat di riwayat)
create or replace function public.cancel_stock_movement_same_day(
  p_movement_id uuid,
  p_reason text default 'Salah input'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mov public.stock_movements;
  v_sales_good int;
  v_warehouse_stock int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  select * into v_mov
  from public.stock_movements
  where id = p_movement_id
  for update;

  if not found then
    raise exception 'Catatan pergerakan stok tidak ditemukan.';
  end if;

  if v_mov.cancelled_at is not null then
    raise exception 'Catatan ini sudah dibatalkan sebelumnya.';
  end if;

  if v_mov.movement_type not in ('SALES_PICKUP', 'SALES_RETURN_WAREHOUSE') then
    raise exception 'Hanya catatan ambil atau kembalikan barang yang dapat dibatalkan.';
  end if;

  if not public.is_owner() and v_mov.sales_id <> v_uid and v_mov.created_by <> v_uid then
    raise exception 'Anda tidak memiliki izin membatalkan catatan ini.';
  end if;

  if (v_mov.created_at at time zone 'Asia/Jakarta')::date <> (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Pembatalan salah input hanya diperbolehkan di hari yang sama.';
  end if;

  if v_mov.movement_type = 'SALES_PICKUP' then
    select good_qty into v_sales_good
    from public.sales_inventory
    where sales_id = v_mov.sales_id and product_id = v_mov.product_id
    for update;

    if coalesce(v_sales_good, 0) < v_mov.qty then
      raise exception 'Stok sales sudah terpakai, tidak dapat membatalkan pengambilan ini.';
    end if;

    update public.sales_inventory
    set good_qty = good_qty - v_mov.qty, updated_at = now()
    where sales_id = v_mov.sales_id and product_id = v_mov.product_id;

    update public.products
    set warehouse_stock = warehouse_stock + v_mov.qty, updated_at = now()
    where id = v_mov.product_id;
  else
    select warehouse_stock into v_warehouse_stock
    from public.products
    where id = v_mov.product_id
    for update;

    if coalesce(v_warehouse_stock, 0) < v_mov.qty then
      raise exception 'Stok gudang sudah berkurang, tidak dapat membatalkan pengembalian ini.';
    end if;

    update public.products
    set warehouse_stock = warehouse_stock - v_mov.qty, updated_at = now()
    where id = v_mov.product_id;

    insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
    values (v_mov.sales_id, v_mov.product_id, v_mov.qty, 0, now())
    on conflict (sales_id, product_id) do update
      set good_qty = public.sales_inventory.good_qty + v_mov.qty, updated_at = now();
  end if;

  update public.stock_movements
  set cancelled_at = now(),
      cancelled_by = v_uid,
      cancel_reason = coalesce(nullif(trim(p_reason), ''), 'Salah input')
  where id = p_movement_id;
end;
$$;

-- Sales (atau owner) membuat nota distribusi multi-item dengan snapshot harga & potong stok sales
create or replace function public.create_distribution_note(
  p_note_id uuid,
  p_store_id uuid,
  p_note_type text,
  p_photo_path text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_product public.products;
  v_sales_good int;
  v_qty int;
  v_note_item_id uuid;
  v_color text;
  v_lifecycle text;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_note_type not in ('UPFRONT', 'CONSIGNMENT') then
    raise exception 'Jenis nota tidak valid.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Nota harus memiliki minimal 1 item produk.';
  end if;

  if exists (select 1 from public.notes where id = p_note_id) then
    return p_note_id; -- Idempotent jika pengiriman ulang
  end if;

  v_color := case when p_note_type = 'UPFRONT' then 'WHITE' else 'RED' end;
  v_lifecycle := case when p_note_type = 'UPFRONT' then 'COMPLETED' else 'ACTIVE' end;

  insert into public.notes (
    id, store_id, creator_sales_id, assigned_sales_id,
    note_type, color_status, lifecycle_status, photo_path
  )
  values (
    p_note_id, p_store_id, v_uid, v_uid,
    p_note_type, v_color, v_lifecycle, p_photo_path
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::int;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Jumlah per item harus lebih dari 0.';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid and is_active = true;

    if not found then
      raise exception 'Produk tidak ditemukan atau nonaktif.';
    end if;

    select good_qty into v_sales_good
    from public.sales_inventory
    where sales_id = v_uid and product_id = v_product.id
    for update;

    if not found or v_sales_good < v_qty then
      raise exception 'Stok bawaan sales untuk % tidak mencukupi (tersedia: %, diminta: %).',
        v_product.name, coalesce(v_sales_good, 0), v_qty;
    end if;

    update public.sales_inventory
    set good_qty = good_qty - v_qty,
        updated_at = now()
    where sales_id = v_uid and product_id = v_product.id;

    -- qty_paid dimulai dari 0; untuk UPFRONT trigger trg_enforce_payment_within_remaining
    -- akan menaikkan qty_paid = v_qty secara atomik saat note_payments dimasukkan di bawah.
    insert into public.note_items (
      note_id, product_id, product_name_snapshot,
      qty_initial, qty_paid, qty_withdrawn, qty_damaged,
      factory_price_snapshot, sales_margin_snapshot, store_price_snapshot
    )
    values (
      p_note_id, v_product.id, v_product.name,
      v_qty, 0, 0, 0,
      v_product.factory_price, v_product.sales_margin, v_product.store_price
    )
    returning id into v_note_item_id;

    -- Nota UPFRONT juga membuat baris note_payments agar masuk hitungan setoran
    if p_note_type = 'UPFRONT' then
      insert into public.note_payments (
        id, note_id, note_item_id, qty_paid,
        amount_received, factory_amount, sales_amount,
        received_by, settlement_id, photo_path
      )
      values (
        gen_random_uuid(), p_note_id, v_note_item_id, v_qty,
        v_qty * v_product.store_price,
        v_qty * v_product.factory_price,
        v_qty * v_product.sales_margin,
        v_uid, null, p_photo_path
      );
    end if;

    insert into public.stock_movements (product_id, sales_id, store_id, note_id, movement_type, qty, created_by)
    values (
      v_product.id, v_uid, p_store_id, p_note_id,
      case when p_note_type = 'UPFRONT' then 'SOLD_UPFRONT' else 'CONSIGNMENT_OUT' end,
      v_qty, v_uid
    );
  end loop;

  return p_note_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC PEMBAYARAN APPEND-ONLY, PENARIKAN TITIPAN, & RETUR (TAHAP C)
-- ----------------------------------------------------------------------------

-- Helper internal (ALUR_TERBARU Bagian 5):
-- 1. Nota Titip Jual berubah menjadi WHITE sejak pembayaran pertama (qty_paid > 0).
-- 2. Nota baru COMPLETED saat seluruh item memiliki sisa = 0.
create or replace function public.refresh_consignment_completion(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_remaining boolean;
  v_has_payment boolean;
begin
  select exists (
    select 1 from public.note_items
    where note_id = p_note_id
      and (qty_initial - qty_paid - qty_withdrawn - qty_damaged) > 0
  ) into v_has_remaining;

  select exists (
    select 1 from public.note_items
    where note_id = p_note_id and qty_paid > 0
  ) into v_has_payment;

  if not v_has_remaining then
    update public.notes
    set color_status = 'WHITE',
        lifecycle_status = 'COMPLETED'
    where id = p_note_id and note_type = 'CONSIGNMENT' and lifecycle_status = 'ACTIVE';
  elsif v_has_payment then
    update public.notes
    set color_status = 'WHITE'
    where id = p_note_id and note_type = 'CONSIGNMENT' and lifecycle_status = 'ACTIVE';
  end if;
end;
$$;

-- Pembayaran append-only per note_item oleh creator atau assigned_sales.
-- Owner tidak ikut mencatat: uang dan botolnya akan masuk ke akun owner yang tidak pernah menyetor.
create or replace function public.record_consignment_payment(
  p_payment_id uuid,
  p_note_id uuid,
  p_note_item_id uuid,
  p_qty_paid int,
  p_photo_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.notes;
  v_item public.note_items;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_qty_paid is null or p_qty_paid <= 0 then
    raise exception 'Jumlah botol dibayar harus lebih dari 0.';
  end if;

  if exists (select 1 from public.note_payments where id = p_payment_id) then
    return p_payment_id; -- Idempotent
  end if;

  select * into v_note from public.notes where id = p_note_id for update;
  if not found then
    raise exception 'Nota tidak ditemukan.';
  end if;

  if v_note.note_type <> 'CONSIGNMENT' or v_note.lifecycle_status <> 'ACTIVE' then
    raise exception 'Pembayaran hanya dapat ditambahkan ke nota titip jual yang masih aktif.';
  end if;

  if v_note.creator_sales_id <> v_uid and v_note.assigned_sales_id <> v_uid then
    raise exception 'Anda tidak memiliki izin mencatat pembayaran untuk nota ini.';
  end if;

  select * into v_item
  from public.note_items
  where id = p_note_item_id and note_id = p_note_id;
  if not found then
    raise exception 'Item nota tidak ditemukan.';
  end if;

  -- Trigger trg_enforce_payment_within_remaining memvalidasi sisa & menambah qty_paid
  insert into public.note_payments (
    id, note_id, note_item_id, qty_paid,
    amount_received, factory_amount, sales_amount,
    received_by, settlement_id, photo_path
  )
  values (
    p_payment_id, p_note_id, p_note_item_id, p_qty_paid,
    p_qty_paid * v_item.store_price_snapshot,
    p_qty_paid * v_item.factory_price_snapshot,
    p_qty_paid * v_item.sales_margin_snapshot,
    v_uid, null, p_photo_path
  );

  -- Kartu foto di detail nota menampilkan foto nota terbaru; foto lama tetap tersimpan di pembayarannya.
  if p_photo_path is not null then
    update public.notes
    set photo_path = p_photo_path
    where id = p_note_id;
  end if;

  insert into public.stock_movements (product_id, sales_id, store_id, note_id, movement_type, qty, created_by)
  values (v_item.product_id, v_uid, v_note.store_id, p_note_id, 'CONSIGNMENT_SOLD', p_qty_paid, v_uid);

  perform public.refresh_consignment_completion(p_note_id);
  return p_payment_id;
end;
$$;

-- Penarikan sisa titipan (idempotent via p_withdraw_id; boleh sebagian; nota COMPLETED jika sisa = 0)
create or replace function public.withdraw_consignment_stock(
  p_note_id uuid,
  p_note_item_id uuid,
  p_qty int,
  p_withdraw_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.notes;
  v_item public.note_items;
  v_remaining int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Jumlah penarikan harus lebih dari 0.';
  end if;

  if p_withdraw_id is not null and exists (select 1 from public.stock_movements where id = p_withdraw_id) then
    return; -- Idempotent jika retry dari antrean offline
  end if;

  select * into v_note from public.notes where id = p_note_id for update;
  if not found or v_note.note_type <> 'CONSIGNMENT' or v_note.lifecycle_status <> 'ACTIVE' then
    raise exception 'Nota titip jual aktif tidak ditemukan.';
  end if;

  if v_note.creator_sales_id <> v_uid and v_note.assigned_sales_id <> v_uid then
    raise exception 'Anda tidak memiliki izin menarik titipan dari nota ini.';
  end if;

  select * into v_item
  from public.note_items
  where id = p_note_item_id and note_id = p_note_id
  for update;
  if not found then
    raise exception 'Item nota tidak ditemukan.';
  end if;

  v_remaining := v_item.qty_initial - v_item.qty_paid - v_item.qty_withdrawn - v_item.qty_damaged;
  if p_qty > v_remaining then
    raise exception 'Jumlah penarikan (%) melebihi sisa titipan (%).', p_qty, v_remaining;
  end if;

  update public.note_items
  set qty_withdrawn = qty_withdrawn + p_qty
  where id = p_note_item_id;

  insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
  values (v_uid, v_item.product_id, p_qty, 0, now())
  on conflict (sales_id, product_id) do update
    set good_qty = public.sales_inventory.good_qty + p_qty,
        updated_at = now();

  insert into public.stock_movements (id, product_id, sales_id, store_id, note_id, movement_type, qty, created_by)
  values (coalesce(p_withdraw_id, gen_random_uuid()), v_item.product_id, v_uid, v_note.store_id, p_note_id, 'CONSIGNMENT_RETURN_GOOD', p_qty, v_uid);

  perform public.refresh_consignment_completion(p_note_id);
end;
$$;

-- Retur barang cacat / rusak (UPFRONT = ganti stok layak sales; CONSIGNMENT = kerugian produksi)
create or replace function public.record_return(
  p_return_id uuid,
  p_note_id uuid,
  p_note_item_id uuid,
  p_qty int,
  p_reason text,
  p_photo_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.notes;
  v_item public.note_items;
  v_remaining int;
  v_sales_good int;
  v_resolution text;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Jumlah retur harus lebih dari 0.';
  end if;

  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Alasan retur wajib diisi.';
  end if;

  if exists (select 1 from public.returns where id = p_return_id) then
    return p_return_id; -- Idempotent
  end if;

  select * into v_note from public.notes where id = p_note_id for update;
  if not found or v_note.lifecycle_status = 'CANCELLED' then
    raise exception 'Nota tidak ditemukan atau sudah dibatalkan.';
  end if;

  if v_note.creator_sales_id <> v_uid and v_note.assigned_sales_id <> v_uid then
    raise exception 'Anda tidak memiliki izin mencatat retur untuk nota ini.';
  end if;

  select * into v_item
  from public.note_items
  where id = p_note_item_id and note_id = p_note_id
  for update;
  if not found then
    raise exception 'Item nota tidak ditemukan.';
  end if;

  if v_note.note_type = 'UPFRONT' then
    v_resolution := 'REPLACE_GOOD';
    select v_item.qty_initial - coalesce(sum(qty), 0) into v_remaining
    from public.returns
    where note_item_id = p_note_item_id;
    if p_qty > v_remaining then
      raise exception 'Jumlah retur (%) melebihi botol yang belum diretur (%).', p_qty, v_remaining;
    end if;

    select good_qty into v_sales_good
    from public.sales_inventory
    where sales_id = v_uid and product_id = v_item.product_id
    for update;

    if not found or v_sales_good < p_qty then
      raise exception 'Stok layak bawaan sales tidak cukup untuk mengganti retur (%).', coalesce(v_sales_good, 0);
    end if;

    update public.sales_inventory
    set good_qty = good_qty - p_qty,
        damaged_qty = damaged_qty + p_qty,
        updated_at = now()
    where sales_id = v_uid and product_id = v_item.product_id;
  else
    v_resolution := 'PRODUCTION_LOSS';
    v_remaining := v_item.qty_initial - v_item.qty_paid - v_item.qty_withdrawn - v_item.qty_damaged;
    if p_qty > v_remaining then
      raise exception 'Jumlah retur titipan (%) melebihi sisa titipan (%).', p_qty, v_remaining;
    end if;

    update public.note_items
    set qty_damaged = qty_damaged + p_qty
    where id = p_note_item_id;

    insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
    values (v_uid, v_item.product_id, 0, p_qty, now())
    on conflict (sales_id, product_id) do update
      set damaged_qty = public.sales_inventory.damaged_qty + p_qty,
          updated_at = now();
  end if;

  insert into public.returns (
    id, note_id, note_item_id, store_id, sales_id,
    qty, reason, resolution, photo_path
  )
  values (
    p_return_id, p_note_id, p_note_item_id, v_note.store_id, v_uid,
    p_qty, trim(p_reason), v_resolution, p_photo_path
  );

  insert into public.stock_movements (product_id, sales_id, store_id, note_id, movement_type, qty, created_by)
  values (v_item.product_id, v_uid, v_note.store_id, p_note_id, 'RETURN_DAMAGED', p_qty, v_uid);

  if v_note.note_type = 'CONSIGNMENT' then
    perform public.refresh_consignment_completion(p_note_id);
  end if;

  return p_return_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC SETORAN HARIAN, KONFIRMASI OWNER, PINDAH TUGAS, & BATAL (TAHAP D)
-- ----------------------------------------------------------------------------

-- Sales menyetor uang & melaporkan sisa barang (mengikat note_payments ke settlement_id)
create or replace function public.submit_daily_settlement(
  p_settlement_id uuid,
  p_submitted_cash int,
  p_submitted_good_stock int,
  p_submitted_damaged_stock int,
  p_discrepancy_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expected_cash int;
  v_expected_good int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if exists (select 1 from public.settlements where id = p_settlement_id) then
    return p_settlement_id; -- Idempotent
  end if;

  select coalesce(sum(factory_amount), 0) into v_expected_cash
  from public.note_payments
  where received_by = v_uid and settlement_id is null;

  select coalesce(sum(good_qty), 0) into v_expected_good
  from public.sales_inventory
  where sales_id = v_uid;

  insert into public.settlements (
    id, sales_id, expected_cash, submitted_cash,
    expected_good_stock, submitted_good_stock, submitted_damaged_stock,
    discrepancy_note, status
  )
  values (
    p_settlement_id, v_uid, v_expected_cash, greatest(0, p_submitted_cash),
    v_expected_good, greatest(0, p_submitted_good_stock), greatest(0, p_submitted_damaged_stock),
    nullif(trim(coalesce(p_discrepancy_note, '')), ''), 'PENDING'
  );

  -- Tandai seluruh pembayaran yang belum disetor agar tidak terhitung di dua setoran
  update public.note_payments
  set settlement_id = p_settlement_id
  where received_by = v_uid and settlement_id is null;

  return p_settlement_id;
end;
$$;

-- Owner mengonfirmasi setoran (cocok atau catat selisih, sekaligus bisa koreksi angka diterima)
drop function if exists public.confirm_settlement(uuid, boolean, text);
create or replace function public.confirm_settlement(
  p_settlement_id uuid,
  p_is_match boolean,
  p_discrepancy_note text default null,
  p_submitted_cash int default null,
  p_submitted_good_stock int default null,
  p_submitted_damaged_stock int default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settlement public.settlements;
  v_inv record;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang dapat mengonfirmasi setoran.';
  end if;

  select * into v_settlement
  from public.settlements
  where id = p_settlement_id
  for update;

  if not found then
    raise exception 'Data setoran tidak ditemukan.';
  end if;

  if p_is_match and (
    coalesce(p_submitted_cash, v_settlement.submitted_cash) <> v_settlement.expected_cash
    or coalesce(p_submitted_good_stock, v_settlement.submitted_good_stock) <> v_settlement.expected_good_stock
  ) then
    raise exception 'Uang atau barang belum sama dengan catatan aplikasi. Gunakan Catat Selisih.';
  end if;

  update public.settlements
  set status = case when p_is_match then 'CONFIRMED' else 'DISCREPANCY' end,
      submitted_cash = coalesce(p_submitted_cash, submitted_cash),
      submitted_good_stock = coalesce(p_submitted_good_stock, submitted_good_stock),
      submitted_damaged_stock = coalesce(p_submitted_damaged_stock, submitted_damaged_stock),
      discrepancy_note = case
        when p_is_match then null
        else coalesce(nullif(trim(coalesce(p_discrepancy_note, '')), ''), discrepancy_note)
      end,
      confirmed_by = auth.uid(),
      damaged_received_at = coalesce(damaged_received_at, case when p_is_match then now() end)
  where id = p_settlement_id;

  -- Jika setoran cocok, catat penyerahan barang rusak ke owner. Retur yang dicatat
  -- setelah setoran dikirim belum diserahkan, jadi tetap ada di stok rusak sales.
  if p_is_match and v_settlement.damaged_received_at is null then
    for v_inv in
      select si.product_id, si.damaged_qty - coalesce((
        select sum(r.qty)
        from public.returns r
        join public.note_items ni on ni.id = r.note_item_id
        where r.sales_id = si.sales_id
          and ni.product_id = si.product_id
          and r.created_at > v_settlement.created_at
      ), 0) as damaged_qty
      from public.sales_inventory si
      where si.sales_id = v_settlement.sales_id and si.damaged_qty > 0
      for update of si
    loop
      continue when v_inv.damaged_qty <= 0;
      insert into public.stock_movements (product_id, sales_id, movement_type, qty, created_by)
      values (v_inv.product_id, v_settlement.sales_id, 'SETTLEMENT_RETURN', v_inv.damaged_qty, auth.uid());

      update public.sales_inventory
      set damaged_qty = damaged_qty - v_inv.damaged_qty, updated_at = now()
      where sales_id = v_settlement.sales_id and product_id = v_inv.product_id;
    end loop;
  end if;
end;
$$;

-- Owner memindahkan tugas tagih nota titip jual ke sales lain
create or replace function public.handover_note_assignment(
  p_note_id uuid,
  p_new_sales_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang dapat memindahkan tugas tagih.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_new_sales_id and role = 'sales' and is_active = true
  ) then
    raise exception 'Sales pengganti tidak ditemukan atau belum aktif.';
  end if;

  update public.notes
  set assigned_sales_id = p_new_sales_id
  where id = p_note_id and note_type = 'CONSIGNMENT' and lifecycle_status = 'ACTIVE';

  if not found then
    raise exception 'Nota titip jual aktif tidak ditemukan.';
  end if;
end;
$$;

-- Pembatalan nota (soft-cancel). Jika sudah ada pembayaran/setoran, hanya owner yang boleh.
create or replace function public.cancel_note(
  p_note_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.notes;
  v_has_payments boolean;
  v_item public.note_items;
  v_restore_qty int;
begin
  if not public.is_active_user() then
    raise exception 'Akun Anda belum aktif.';
  end if;

  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Alasan pembatalan wajib diisi.';
  end if;

  select * into v_note from public.notes where id = p_note_id for update;
  if not found or v_note.lifecycle_status = 'CANCELLED' then
    raise exception 'Nota tidak ditemukan atau sudah dibatalkan.';
  end if;

  select exists (
    select 1 from public.note_payments where note_id = p_note_id
  ) into v_has_payments;

  if not public.is_owner() then
    if v_has_payments then
      raise exception 'Nota yang sudah dibayar atau disetor hanya dapat dibatalkan oleh owner.';
    end if;
    if v_note.creator_sales_id <> v_uid then
      raise exception 'Hanya pembuat nota atau owner yang dapat membatalkan nota ini.';
    end if;
  end if;

  -- Kembalikan botol ke stok layak sales pembuat nota: sisa titipan, atau seluruh isi nota bayar di awal
  if v_note.note_type in ('CONSIGNMENT', 'UPFRONT') then
    for v_item in
      select * from public.note_items
      where note_id = p_note_id
      for update
    loop
      v_restore_qty := case
        when v_note.note_type = 'UPFRONT' then v_item.qty_initial
        else v_item.qty_initial - v_item.qty_paid - v_item.qty_withdrawn - v_item.qty_damaged
      end;
      if v_restore_qty > 0 then
        insert into public.sales_inventory (sales_id, product_id, good_qty, damaged_qty, updated_at)
        values (v_note.creator_sales_id, v_item.product_id, v_restore_qty, 0, now())
        on conflict (sales_id, product_id) do update
          set good_qty = public.sales_inventory.good_qty + v_restore_qty,
              updated_at = now();

        insert into public.stock_movements (product_id, sales_id, store_id, note_id, movement_type, qty, created_by)
        values (v_item.product_id, v_note.creator_sales_id, v_note.store_id, p_note_id, 'CONSIGNMENT_RETURN_GOOD', v_restore_qty, v_uid);
      end if;
    end loop;
  end if;

  -- Penjualan bayar di awal yang batal tidak boleh ikut ditagih saat setoran
  if v_note.note_type = 'UPFRONT' then
    delete from public.note_payments where note_id = p_note_id and settlement_id is null;
  end if;

  update public.notes
  set lifecycle_status = 'CANCELLED',
      cancel_reason = trim(p_reason),
      cancelled_by = v_uid,
      cancelled_at = now()
  where id = p_note_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. STORAGE BUCKET & RLS POLICY (FOTO NOTA, PEMBAYARAN, RETUR)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('mringin-media', 'mringin-media', false)
on conflict (id) do nothing;

drop policy if exists "mringin_media_select_active_users" on storage.objects;
create policy "mringin_media_select_active_users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'mringin-media' and public.is_active_user());

drop policy if exists "mringin_media_insert_active_users" on storage.objects;
create policy "mringin_media_insert_active_users"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'mringin-media' and public.is_active_user());

drop policy if exists "mringin_media_update_active_users" on storage.objects;
create policy "mringin_media_update_active_users"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'mringin-media' and public.is_active_user())
  with check (bucket_id = 'mringin-media' and public.is_active_user());

-- ----------------------------------------------------------------------------
-- 9. INDEX PERFORMA UNTUK FOREIGN KEY & QUERY OPERASIONAL
-- ----------------------------------------------------------------------------
create index if not exists idx_notes_store_id on public.notes (store_id);
create index if not exists idx_notes_creator_sales_id on public.notes (creator_sales_id);
create index if not exists idx_notes_assigned_sales_id on public.notes (assigned_sales_id);
create index if not exists idx_notes_created_at_desc on public.notes (created_at desc);

create index if not exists idx_note_items_note_id on public.note_items (note_id);
create index if not exists idx_note_items_product_id on public.note_items (product_id);

create index if not exists idx_note_payments_note_id on public.note_payments (note_id);
create index if not exists idx_note_payments_unsettled_by_receiver
  on public.note_payments (received_by, paid_at desc)
  where settlement_id is null;

create index if not exists idx_returns_note_id on public.returns (note_id);
create index if not exists idx_settlements_sales_created_at on public.settlements (sales_id, created_at desc);
create index if not exists idx_stock_movements_sales_created_at on public.stock_movements (sales_id, created_at desc);
create index if not exists idx_stock_movements_product_id on public.stock_movements (product_id);

-- ----------------------------------------------------------------------------
-- 10. RPC AGREGASI KPI OWNER SERVER-SIDE (AKURAT TANPA BATAS LIMIT CLIENT)
-- ----------------------------------------------------------------------------
create or replace function public.get_owner_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total_warehouse bigint;
  v_active_products bigint;
  v_active_billing bigint;
  v_pending_settlements bigint;
  v_active_sales bigint;
  v_total_sales_accounts bigint;
  v_total_sales_value bigint;
  v_unsettled_cash bigint;
  v_unsettled_sales bigint;
  v_daily_sales_7d jsonb;
  v_sales_performance jsonb;
begin
  if not public.is_owner() then
    raise exception 'Akses ditolak: hanya owner yang dapat melihat ringkasan gudang.';
  end if;

  select coalesce(sum(warehouse_stock), 0), count(*)
  into v_total_warehouse, v_active_products
  from public.products
  where is_active = true;

  select count(*)
  into v_active_billing
  from public.notes
  where note_type = 'CONSIGNMENT' and lifecycle_status = 'ACTIVE';

  select count(*)
  into v_pending_settlements
  from public.settlements
  where status = 'PENDING';

  select count(*) filter (where is_active = true), count(*)
  into v_active_sales, v_total_sales_accounts
  from public.profiles
  where role = 'sales';

  select coalesce(sum(ni.qty_paid * ni.store_price_snapshot), 0)
  into v_total_sales_value
  from public.note_items ni
  join public.notes n on n.id = ni.note_id
  where not (n.note_type = 'UPFRONT' and n.lifecycle_status = 'CANCELLED');

  select coalesce(sum(np.factory_amount), 0), count(distinct np.received_by)
  into v_unsettled_cash, v_unsettled_sales
  from public.note_payments np
  where np.settlement_id is null;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.day, 'YYYY-MM-DD'),
        'bottles', coalesce(day_sales.bottles, 0)
      )
      order by d.day asc
    ),
    '[]'::jsonb
  )
  into v_daily_sales_7d
  from generate_series(
    (now() at time zone 'Asia/Jakarta')::date - interval '6 days',
    (now() at time zone 'Asia/Jakarta')::date,
    interval '1 day'
  ) as d(day)
  left join lateral (
    select coalesce(sum(np.qty_paid), 0) as bottles
    from public.note_payments np
    join public.notes n on n.id = np.note_id
    where not (n.note_type = 'UPFRONT' and n.lifecycle_status = 'CANCELLED')
      and (np.paid_at at time zone 'Asia/Jakarta')::date = d.day::date
  ) day_sales on true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'fullName', p.full_name,
        'isActive', p.is_active,
        'bottles', coalesce(perf.bottles, 0),
        'revenue', coalesce(perf.revenue, 0)
      )
      order by p.full_name asc
    ),
    '[]'::jsonb
  )
  into v_sales_performance
  from public.profiles p
  left join lateral (
    select
      coalesce(sum(np.qty_paid), 0) as bottles,
      coalesce(sum(np.amount_received), 0) as revenue
    from public.note_payments np
    join public.notes n on n.id = np.note_id
    where np.received_by = p.id
      and not (n.note_type = 'UPFRONT' and n.lifecycle_status = 'CANCELLED')
  ) perf on true
  where p.role = 'sales';

  return jsonb_build_object(
    'totalWarehouse', v_total_warehouse,
    'activeProductsCount', v_active_products,
    'activeBillingCount', v_active_billing,
    'totalPendingSettlements', v_pending_settlements,
    'activeSalesCount', v_active_sales,
    'totalSalesAccountsCount', v_total_sales_accounts,
    'totalSalesValue', v_total_sales_value,
    'unsettledCash', v_unsettled_cash,
    'unsettledSalesCount', v_unsettled_sales,
    'dailySales7d', v_daily_sales_7d,
    'salesPerformance', v_sales_performance
  );
end;
$$;
