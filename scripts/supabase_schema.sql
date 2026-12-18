-- ==============================================================================
-- SKEMA BASIS DATA LENGKAP SUPABASE — KECAP MRINGIN (MODUL 4 - MODUL 6)
-- Jalankan skrip ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ==============================================================================

-- 1. TABEL PRODUK (KATALOG KECAP)
CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    price NUMERIC NOT NULL CHECK (price >= 0),
    variant TEXT NOT NULL CHECK (variant IN ('Manis', 'Asin', 'Inggris', 'Pedas')),
    in_stock BOOLEAN NOT NULL DEFAULT true,
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    size_ml INTEGER DEFAULT 250,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view products" ON public.products;
CREATE POLICY "Public can view products"
    ON public.products
    FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can modify products" ON public.products;
CREATE POLICY "Authenticated users can modify products"
    ON public.products
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);


-- 2. TABEL PESANAN (ORDERS & RIWAYAT TRANSAKSI)
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
    product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC NOT NULL CHECK (unit_price >= 0),
    subtotal NUMERIC NOT NULL CHECK (subtotal >= 0),
    discount_amount NUMERIC NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    final_price NUMERIC NOT NULL CHECK (final_price >= 0),
    promo_code TEXT,
    status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Pastikan constraint status mendukung COMPLETED jika tabel orders sudah ada sebelumnya
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check
    CHECK (status IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'));

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own orders" ON public.orders;
CREATE POLICY "Users can view their own orders"
    ON public.orders
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own orders" ON public.orders;
CREATE POLICY "Users can create their own orders"
    ON public.orders
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own orders" ON public.orders;
CREATE POLICY "Users can update their own orders"
    ON public.orders
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own orders" ON public.orders;
CREATE POLICY "Users can delete their own orders"
    ON public.orders
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);


-- 3. TABEL PUSH TOKENS (MODUL 6 - PENYIMPANAN EXPONENT PUSH TOKEN PER USER)
CREATE TABLE IF NOT EXISTS public.push_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
    expo_push_token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios', 'web')),
    device_name TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own push tokens" ON public.push_tokens;
CREATE POLICY "Users can view their own push tokens"
    ON public.push_tokens
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own push tokens" ON public.push_tokens;
CREATE POLICY "Users can insert their own push tokens"
    ON public.push_tokens
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own push tokens" ON public.push_tokens;
CREATE POLICY "Users can update their own push tokens"
    ON public.push_tokens
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own push tokens" ON public.push_tokens;
CREATE POLICY "Users can delete their own push tokens"
    ON public.push_tokens
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);


-- ==============================================================================
-- 4. SEED DATA (MIGRASI DATA LOKAL DARI productData.ts KE SUPABASE)
-- ==============================================================================
INSERT INTO public.products (id, name, price, variant, in_stock, stock, size_ml)
VALUES
    ('1', 'Kecap Mringin Manis', 15000, 'Manis', true, 5, 250),
    ('2', 'Kecap Mringin Asin', 14000, 'Asin', true, 3, 250),
    ('3', 'Kecap Inggris Mringin', 20000, 'Inggris', false, 0, 300),
    ('4', 'Kecap Mringin Pedas', 16000, 'Pedas', true, 4, 250)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price = EXCLUDED.price,
    variant = EXCLUDED.variant,
    in_stock = EXCLUDED.in_stock,
    stock = EXCLUDED.stock,
    size_ml = EXCLUDED.size_ml;
