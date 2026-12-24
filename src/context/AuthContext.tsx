import { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Profile } from "@/types/domain";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isLoading: boolean;
  lastEvent: AuthChangeEvent | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function fetchUserProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.warn("Gagal memuat profil role:", error.message);
    return null;
  }
  if (!data) return null;

  return {
    id: data.id,
    fullName: data.full_name,
    role: data.role === "owner" ? "owner" : "sales",
    isActive: Boolean(data.is_active),
    createdAt: data.created_at,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lastEvent, setLastEvent] = useState<AuthChangeEvent | null>(null);

  const loadProfileForSession = useCallback(async (nextSession: Session | null) => {
    if (!nextSession?.user?.id) {
      setProfile(null);
      return;
    }
    const loaded = await fetchUserProfile(nextSession.user.id);
    setProfile(loaded);
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfileForSession(session);
  }, [loadProfileForSession, session]);

  useEffect(() => {
    let mounted = true;

    // 1) REHIDRASI: saat aplikasi dibuka, baca sesi tersimpan di SecureStore
    supabase.auth.getSession().then(async ({ data: { session: initialSession }, error }) => {
      if (!mounted) return;
      if (error) console.warn("Gagal memulihkan sesi:", error.message);
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      await loadProfileForSession(initialSession);
      if (mounted) setIsLoading(false);
    });

    // 2) LANGGANAN REAL-TIME: dipanggil setiap login, logout, atau token diperbarui
    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setLastEvent(event);
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      void loadProfileForSession(nextSession).finally(() => {
        if (mounted) setIsLoading(false);
      });
    });

    // 3) Berhenti berlangganan saat provider dilepas (mencegah listener ganda)
    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadProfileForSession]);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, isLoading, lastEvent, refreshProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth harus dipakai di dalam <AuthProvider>!");
  }
  return context;
}
