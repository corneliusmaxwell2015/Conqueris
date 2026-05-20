import React, { createContext, useContext, useEffect, useState } from "react";
import { api, loadToken, setToken, User } from "./api";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, display_name: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({} as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const bootstrap = async () => {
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
    <Ctx.Provider value={{ user, loading, login, register, logout, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
