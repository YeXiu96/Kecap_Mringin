import { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;                  
  lastEvent: AuthChangeEvent | null;   
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lastEvent, setLastEvent] = useState<AuthChangeEvent | null>(null);

  useEffect(() => {
    // 1) REHIDRASI: saat aplikasi dibuka, baca sesi tersimpan di SecureStore
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error) console.warn("Gagal memulihkan sesi:", error.message);
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);
    });

    // 2) LANGGANAN REAL-TIME: dipanggil setiap login, logout, atau token diperbarui
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setLastEvent(event);
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);
    });

    // 3) Berhenti berlangganan saat provider dilepas (mencegah listener ganda)
    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider value={{ user, session, isLoading, lastEvent, signOut }}>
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