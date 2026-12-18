import * as SecureStore from 'expo-secure-store';

import type { AuthTokens } from '@/lib/api/types';

const STORAGE_KEY = 'expense-tracker.auth-session.v1';

function isAuthTokens(value: unknown): value is AuthTokens {
  if (!value || typeof value !== 'object') return false;

  const tokens = value as Partial<AuthTokens>;
  return (
    typeof tokens.accessToken === 'string' &&
    tokens.accessToken.length > 0 &&
    typeof tokens.refreshToken === 'string' &&
    tokens.refreshToken.length > 0
  );
}

export const tokenStorage = {
  async read(): Promise<AuthTokens | null> {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!stored) return null;

    try {
      const value: unknown = JSON.parse(stored);
      if (isAuthTokens(value)) return value;
    } catch {
      // A partial or old value should not prevent the user from signing in again.
    }

    await SecureStore.deleteItemAsync(STORAGE_KEY);
    return null;
  },

  async write(tokens: AuthTokens): Promise<void> {
    if (!isAuthTokens(tokens)) {
      throw new Error('The server returned invalid authentication tokens.');
    }

    const available = await SecureStore.isAvailableAsync();
    if (!available) {
      throw new Error('Secure credential storage is unavailable on this device.');
    }

    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(tokens));
  },

  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  },
};
