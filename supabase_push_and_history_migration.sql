-- ============================================================================
-- MIGRASI PUSH NOTIFICATION LINTAS PERAN (OWNER <-> SALES) & RIWAYAT TAMBAH STOK
-- Jalankan sekali di Supabase -> SQL Editor
-- ============================================================================

-- 1. Simpan ExponentPushToken di tabel profiles
alter table public.profiles
  add column if not exists expo_push_token text;

-- 2. RPC untuk menyimpan token push milik user yang sedang login
create or replace function public.save_my_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  update public.profiles
  set expo_push_token = p_token
  where id = auth.uid();
end;
$$;

-- 3. RPC untuk mengambil token push berdasarkan role (mis. Sales mengirim notif ke semua Owner aktif)
create or replace function public.get_push_tokens_by_role(p_role text)
returns table(expo_push_token text)
language sql
stable
security definer
set search_path = public
as $$
  select p.expo_push_token
  from public.profiles p
  where public.is_active_user()
    and p.role = p_role
    and p.is_active = true
    and p.id <> auth.uid()
    and p.expo_push_token is not null
    and length(trim(p.expo_push_token)) > 0;
$$;

-- 4. RPC untuk mengambil token push milik 1 user tertentu (mis. Owner mengirim notif ke Sales)
create or replace function public.get_user_push_token(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.expo_push_token
  from public.profiles p
  where public.is_active_user()
    and p.id = p_user_id
    and p.id <> auth.uid()
    and p.is_active = true
    and p.expo_push_token is not null
    and length(trim(p.expo_push_token)) > 0
  limit 1;
$$;

-- 5. Izinkan tipe movement WAREHOUSE_RESTOCK agar Tambah Stok Gudang tercatat di Riwayat Aktivitas
alter table public.stock_movements
  drop constraint if exists stock_movements_movement_type_check;

alter table public.stock_movements
  add constraint stock_movements_movement_type_check check (
    movement_type in (
      'WAREHOUSE_TO_SALES',
      'WAREHOUSE_RESTOCK',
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

-- 6. Perbarui RPC adjust_warehouse_stock agar otomatis mencatat ke stock_movements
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

  update public.products
  set
    warehouse_stock = greatest(0, warehouse_stock + p_delta),
    updated_at = now()
  where id = p_product_id
  returning warehouse_stock into v_stock;

  if not found then
    raise exception 'Produk tidak ditemukan.';
  end if;

  if p_delta <> 0 then
    insert into public.stock_movements (product_id, movement_type, qty, created_by)
    values (p_product_id, 'WAREHOUSE_RESTOCK', p_delta, auth.uid());
  end if;

  return v_stock;
end;
$$;
