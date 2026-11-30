-- ==============================================================================
-- CODELAB 5: Papan Misi Taktis - Skema Database & Row Level Security (RLS)
-- Jalankan skrip ini di Dashboard Supabase -> SQL Editor -> New Query -> Run
-- ==============================================================================

-- 1. Create missions table
CREATE TABLE IF NOT EXISTS missions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users NOT NULL DEFAULT auth.uid(),
  title TEXT NOT NULL,
  reward_points INTEGER DEFAULT 100,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE missions ENABLE ROW LEVEL SECURITY;

-- 3. Isolate CRUD access strictly by authenticated user_id
-- Policy: SELECT (Read)
CREATE POLICY "Users can only view their own missions"
  ON missions FOR SELECT
  USING (auth.uid() = user_id);

-- Policy: INSERT (Create)
CREATE POLICY "Users can insert their own missions"
  ON missions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Policy: UPDATE (Update)
CREATE POLICY "Users can update their own missions"
  ON missions FOR UPDATE
  USING (auth.uid() = user_id);

-- Policy: DELETE (Delete)
CREATE POLICY "Users can delete their own missions"
  ON missions FOR DELETE
  USING (auth.uid() = user_id);
