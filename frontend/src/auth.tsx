import React, { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import { api, loadToken, setToken, User } from "./api";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, display_name: string) => Promise<void>;
  loginWithGoogleSession: (session_token: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({} as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const exchangeSessionId = async (session_id: string) => {
    // session_id from Emergent's auth flow → call session-data → use session_token as our google login
    try {
      const r = await fetch(
        "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
        { headers: { "X-Session-ID": session_id } },
      );
      if (!r.ok) return;
      const data = await r.json();
      if (data.session_token) {
        const { token, user } = await api.googleAuth(data.session_token);
        await setToken(token);
        setUser(user);
      }
    } catch (e) {
      console.warn("google session exchange failed", e);
    }
  };

  const bootstrap = async () => {
    // Web: check for ?session_id or #session_id in URL first (Google OAuth return)
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const url = window.location.href;
      const hashMatch = window.location.hash.match(/session_id=([^&]+)/);
      const queryMatch = window.location.search.match(/session_id=([^&]+)/);
      const sid = hashMatch?.[1] || queryMatch?.[1];
      if (sid) {
        await exchangeSessionId(sid);
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch {}
        setLoading(false);
        return;
      }
    }

    const t = await loadToken();
    if (t) {
      try {
        const u = await api.me();
        setUser(u);
      } catch {
        await setToken(null);
        setUser(null);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    bootstrap();
  }, []);

  const login = async (email: string, password: string) => {
    const { token, user } = await api.login(email, password);
    await setToken(token);
    setUser(user);
  };

  const register = async (email: string, password: string, display_name: string) => {
    const { token, user } = await api.register(email, password, display_name);
    await setToken(token);
    setUser(user);
  };

  const loginWithGoogleSession = async (session_token: string) => {
    const { token, user } = await api.googleAuth(session_token);
    await setToken(token);
    setUser(user);
  };

  const logout = async () => {
    await setToken(null);
    setUser(null);
  };

  const refresh = async () => {
    try {
      const u = await api.me();
      setUser(u);
    } catch {}
  };

  return (
    <Ctx.Provider value={{ user, loading, login, register, loginWithGoogleSession, logout, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
