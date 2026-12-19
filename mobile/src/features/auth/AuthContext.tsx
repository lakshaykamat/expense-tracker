import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { apiClient } from '@/lib/api/client';
import { SessionExpiredError } from '@/lib/api/errors';
import type { UserProfile } from '@/lib/api/types';
import { tokenStorage } from '@/lib/auth/token-storage';
import { clearLocalData, ensureCacheOwner } from '@/lib/storage/cache';
import { getOutboxCount } from '@/lib/storage/outbox';
import { getSmsReviewCount } from '@/features/detection/store';
import { setDailySummaryEnabled } from '@/features/detection/nativeCapture';
import { useSWRConfig } from 'swr';
import { isUserQuery } from '@/features/expenses/queryKeys';

type AuthState =
  | { status: 'loading' }
  | { status: 'restore-error'; message: string }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: UserProfile };

interface AuthContextValue {
  state: AuthState;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  retryRestore(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const { mutate } = useSWRConfig();
  const userId = state.status === 'signed-in' ? state.user.id : null;

  const restoreSession = useCallback(async () => {
    setState({ status: 'loading' });

    try {
      const tokens = await tokenStorage.read();
      if (!tokens) {
        setState({ status: 'signed-out' });
        return;
      }

      const user = await apiClient.getProfile();
      await ensureCacheOwner(user.id);
      setState({ status: 'signed-in', user });
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        setState({ status: 'signed-out' });
      } else {
        setState({
          status: 'restore-error',
          message: error instanceof Error ? error.message : 'Unable to restore your session.',
        });
      }
    }
  }, []);

  useEffect(() => {
    apiClient.setSessionExpiredHandler(() => setState({ status: 'signed-out' }));
    void restoreSession();

    return () => apiClient.setSessionExpiredHandler(null);
  }, [restoreSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await apiClient.login({ email, password });
    await ensureCacheOwner(response.user.id);
    await apiClient.saveTokens(response);
    setState({ status: 'signed-in', user: response.user });
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const response = await apiClient.register({ email, password });
    await ensureCacheOwner(response.user.id);
    await apiClient.saveTokens(response);
    setState({ status: 'signed-in', user: response.user });
  }, []);

  const signOut = useCallback(async () => {
    if (await getOutboxCount() > 0) {
      throw new Error('Sync pending changes before signing out. Connect to the internet and retry sync from Expenses or Budgets.');
    }
    if (await getSmsReviewCount() > 0) {
      throw new Error('Review or clear detected transactions before signing out.');
    }
    await setDailySummaryEnabled(false);
    await clearLocalData();
    if (userId) await mutate((key) => isUserQuery(key, userId), undefined, { revalidate: false });
    await apiClient.logout();
    setState({ status: 'signed-out' });
  }, [mutate, userId]);

  const value = useMemo<AuthContextValue>(
    () => ({ state, signIn, signUp, signOut, retryRestore: restoreSession }),
    [state, signIn, signUp, signOut, restoreSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
