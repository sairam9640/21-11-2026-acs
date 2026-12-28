import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api.js';

export interface UserContext {
  id: string;
  email: string;
  fullName: string;
  role: string;
  permissions: string[];
  companyName?: string;
  companyId?: string;
}

export interface TenantContext {
  id: string;
  name: string;
  displayName: string;
  slug: string;
  branding?: any;
  plan?: any;
}

interface AuthContextType {
  user: UserContext | null;
  tenant: TenantContext | null;
  impersonatedTenant: TenantContext | null;
  isImpersonating: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user: UserContext, tenant?: TenantContext) => void;
  logout: () => void;
  setTenantSlug: (slug: string) => void;
  impersonateTenant: (tenant: TenantContext) => void;
  exitImpersonation: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserContext | null>(null);
  const [tenant, setTenant] = useState<TenantContext | null>(null);
  const [impersonatedTenant, setImpersonatedTenant] = useState<TenantContext | null>(null);
  const [isImpersonating, setIsImpersonating] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('ai_isp_os_token');
      const savedImpersonation = localStorage.getItem('ai_isp_os_is_impersonating') === 'true';
      const savedImpersonatedTenantStr = localStorage.getItem('ai_isp_os_impersonated_tenant');

      if (savedImpersonation && savedImpersonatedTenantStr) {
        try {
          const parsed = JSON.parse(savedImpersonatedTenantStr);
          setImpersonatedTenant(parsed);
          setIsImpersonating(true);
        } catch {
          // ignore
        }
      }

      if (token) {
        api.setToken(token);
        let res = await api.getMe();
        // A server that is restarting says nothing about this sign-in: wait for it instead of signing the person out.
        for (let i = 0; i < 20 && !res.success && (!res.status || res.status >= 500 || res.status === 429); i++) {
          await new Promise((done) => setTimeout(done, 3000));
          res = await api.getMe();
        }
        if (res.success && res.user) {
          setUser({ ...res.user, companyName: res.company?.name });
          if (res.tenant) setTenant(res.tenant);
        } else if (res.status === 401 || res.status === 403 || res.status === 404) {
          api.setToken(null);
        }
      }
      setIsLoading(false);
    };
    initAuth();
  }, []);

  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = (token: string, newUser: UserContext, newTenant?: TenantContext) => {
    api.setToken(token);
    setUser(newUser);
    if (newTenant) {
      setTenant(newTenant);
      api.setTenantSlug(newTenant.slug);
    } else {
      // The operator of an earlier sign-in must not stay selected
      setTenant(null);
      api.setTenantSlug(null);
    }
  };

  const logout = () => {
    api.setToken(null);
    api.setTenantSlug(null);
    api.setImpersonation(false, null);
    localStorage.removeItem('ai_isp_os_sa_token');
    localStorage.removeItem('ai_isp_os_impersonated_tenant');
    setUser(null);
    setTenant(null);
    setImpersonatedTenant(null);
    setIsImpersonating(false);
  };

  const setTenantSlug = (slug: string) => {
    api.setTenantSlug(slug);
  };

  const impersonateTenant = (targetTenant: TenantContext) => {
    const currentToken = localStorage.getItem('ai_isp_os_token');
    if (currentToken && !isImpersonating) {
      localStorage.setItem('ai_isp_os_sa_token', currentToken);
    }
    setImpersonatedTenant(targetTenant);
    setIsImpersonating(true);
    localStorage.setItem('ai_isp_os_is_impersonating', 'true');
    localStorage.setItem('ai_isp_os_impersonated_tenant', JSON.stringify(targetTenant));
    api.setImpersonation(true, targetTenant.slug);
  };

  const exitImpersonation = () => {
    const originalSaToken = localStorage.getItem('ai_isp_os_sa_token');
    if (originalSaToken) {
      api.setToken(originalSaToken);
    }
    localStorage.removeItem('ai_isp_os_sa_token');
    localStorage.removeItem('ai_isp_os_is_impersonating');
    localStorage.removeItem('ai_isp_os_impersonated_tenant');
    setImpersonatedTenant(null);
    setIsImpersonating(false);
    api.setImpersonation(false, null);
    api.setTenantSlug(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant: isImpersonating ? impersonatedTenant : tenant,
        impersonatedTenant,
        isImpersonating,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        setTenantSlug,
        impersonateTenant,
        exitImpersonation,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
