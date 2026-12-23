-- Fondasi sinkronisasi offline untuk tabel orders.
-- Jalankan SETELAH supabase_orders.sql, di Supabase Dashboard -> SQL Editor.
-- Aman dijalankan lebih dari sekali.

-- 1. Satu order_id hanya boleh tersimpan satu kali, supaya pengiriman ulang tidak membuat pesanan ganda.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_id_key;
ALTER TABLE public.orders ADD CONSTRAINT orders_order_id_key UNIQUE (order_id);

-- 2. User boleh mengubah pesanannya sendiri.
DROP POLICY IF EXISTS "Users can update their own orders" ON public.orders;
CREATE POLICY "Users can update their own orders"
ON public.orders FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 3. User boleh menghapus pesanannya sendiri.
DROP POLICY IF EXISTS "Users can delete their own orders" ON public.orders;
CREATE POLICY "Users can delete their own orders"
ON public.orders FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
