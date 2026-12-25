import { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { setActiveUserId } from "@/lib/activeUser";
import { readCache, writeCache } from "@/lib/localStore";
import { isDeviceOffline, readRemote } from "@/lib/network";
import { readStoredSession, supabase } from "@/lib/supabase";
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

/** Profil disalin ke HP agar aplikasi tetap bisa dipakai saat dibuka tanpa sinyal. */
async function fetchUserProfile(userId: string): Promise<Profile | null> {
  try {
    const profile = await readRemote(async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, role, is_active, created_at")
        .eq("id", userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) return null;
      const loaded: Profile = {
        id: data.id,
        fullName: data.full_name,
        role: data.role === "owner" ? "owner" : "sales",
        isActive: Boolean(data.is_active),
        createdAt: data.created_at,
      };
      return loaded;
    });
    void writeCache(userId, "profile", profile).catch(() => {});
    return profile;
  } catch (err: any) {
    console.warn("Profil dibaca dari HP:", err?.message);
    return readCache<Profile>(userId, "profile").catch(() => null);
  }
}

/** Saat offline, sesi yang tokennya sudah habis tetap dipakai; token diperbarui begitu ada sinyal. */
async function restoreSession(): Promise<Session | null> {
  if (await isDeviceOffline()) return readStoredSession();
  const { data, error } = await supabase.auth.getSession();
  if (!error) return data.session;
  console.warn("Gagal memulihkan sesi:", error.message);
  return readStoredSession();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lastEvent, setLastEvent] = useState<AuthChangeEvent | null>(null);

  const loadProfileForSession = useCallback(async (nextSession: Session | null) => {
    setActiveUserId(nextSession?.user?.id ?? null);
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
    void restoreSession().then(async (initialSession) => {
      if (!mounted) return;
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      await loadProfileForSession(initialSession);
      if (mounted) setIsLoading(false);
    });

    // 2) LANGGANAN REAL-TIME: dipanggil setiap login, logout, atau token diperbarui
    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Sesi awal ditangani restoreSession; event ini bernilai kosong bila token habis saat offline.
      if (event === "INITIAL_SESSION") return;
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
