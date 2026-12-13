import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  loginApi,
  logoutApi,
  purgeLegacyAuthStorage,
  refreshSessionApi,
  registerApi,
  registerSessionExpiredHandler,
  registerSessionRefreshedHandler,
  setAccessToken,
} from '../api/client';
import type { UserProfile } from '../types';

export interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isLoading: boolean;
  isInitializing?: boolean;
  login: (email: string, password: string) => Promise<UserProfile | void>;
  register: (name: string, email: string, password: string) => Promise<UserProfile | void>;
  logout: () => Promise<void> | void;
  logoutAll?: () => Promise<void>;
  updateUser?: (user: UserProfile) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const sessionEpochRef = useRef(0);

  useEffect(() => {
    purgeLegacyAuthStorage();
    let mounted = true;
    const mountEpoch = sessionEpochRef.current;

    registerSessionRefreshedHandler((auth) => {
      if (!mounted) {
        return;
      }
      setToken(auth.token);
      setUser(auth.user);
    });

    registerSessionExpiredHandler(() => {
      sessionEpochRef.current += 1;
      setAccessToken(null);
      if (mounted) {
        setToken(null);
        setUser(null);
      }
    });

    const restoreSession = async () => {
      try {
        const res = await refreshSessionApi();
        if (mounted && sessionEpochRef.current === mountEpoch) {
          setAccessToken(res.token);
          setToken(res.token);
          setUser(res.user);
        }
      } catch {
        if (mounted && sessionEpochRef.current === mountEpoch) {
          setAccessToken(null);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (mounted) {
          setIsInitializing(false);
        }
      }
    };

    void restoreSession();

    return () => {
      mounted = false;
      registerSessionRefreshedHandler(null);
      registerSessionExpiredHandler(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    sessionEpochRef.current += 1;
    try {
      const res = await loginApi(email, password);
      setAccessToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setIsInitializing(false);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    setIsLoading(true);
    sessionEpochRef.current += 1;
    try {
      const res = await registerApi(name, email, password);
      setAccessToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setIsInitializing(false);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const performLogout = useCallback(async (allDevices: boolean) => {
    sessionEpochRef.current += 1;
    try {
      await logoutApi(allDevices);
    } catch {
      // Clear local auth state even if network or session cookie revocation fails.
    } finally {
      setAccessToken(null);
      purgeLegacyAuthStorage();
      setToken(null);
      setUser(null);
      setIsInitializing(false);
    }
  }, []);

  const logout = useCallback(() => performLogout(false), [performLogout]);
  const logoutAll = useCallback(() => performLogout(true), [performLogout]);

  const updateUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isInitializing,
        login,
        register,
        logout,
        logoutAll,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
