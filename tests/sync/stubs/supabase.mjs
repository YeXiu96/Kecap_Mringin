// Klien supabase-js asli yang diarahkan ke server uji. Token login disederhanakan menjadi ID user;
// tanpa sesi, supabase-js memakai kunci "anon" seperti pada aplikasi sungguhan.
import { createClient } from "@supabase/supabase-js";

let userId = process.env.USER_ID;

export const supabase = createClient(`http://127.0.0.1:${process.env.SERVER_PORT}`, "anon", {
  auth: { persistSession: false, autoRefreshToken: false },
});

supabase.auth.getSession = async () => ({
  data: { session: userId ? { access_token: userId, user: { id: userId } } : null },
  error: null,
});

export const signOut = () => {
  userId = "";
};
