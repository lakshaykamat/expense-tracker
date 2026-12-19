import { Stack, useSegments } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState, DeviceEventEmitter, StatusBar, useColorScheme } from 'react-native';
import { useEffect } from 'react';
import * as Network from 'expo-network';
import { SWRConfig } from 'swr';
import { useSWRConfig } from 'swr';

import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { BottomNavigation } from '@/components/BottomNavigation';
import { syncOutbox } from '@/features/expenses/api';
import { getNextOutboxRetryAt } from '@/lib/storage/outbox';
import { darkColors, lightColors } from '@/theme/colors';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isUserQuery } from '@/features/expenses/queryKeys';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const colors = colorScheme === 'dark' ? darkColors : lightColors;

  return (
    <SWRConfig value={nativeSWRConfig}>
      <SafeAreaProvider>
        <AuthProvider>
          <SyncCoordinator />
          <SWRRefreshCoordinator />
          <StatusBar barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'} />
          <AppNavigation backgroundColor={colors.background} />
        </AuthProvider>
      </SafeAreaProvider>
    </SWRConfig>
  );
}

function SWRRefreshCoordinator() {
  const { state } = useAuth();
  const { mutate } = useSWRConfig();
  const userId = state.status === 'signed-in' ? state.user.id : null;

  useEffect(() => {
    if (!userId) return;
    const subscription = DeviceEventEmitter.addListener('outbox-synced', () => {
      void mutate((key) => isUserQuery(key, userId));
    });
    return () => subscription.remove();
  }, [mutate, userId]);

  return null;
}

let networkIsAvailable = true;
const swrCache = new Map();
const nativeSWRConfig = {
  provider: () => swrCache,
  isVisible: () => AppState.currentState === 'active',
  isOnline: () => networkIsAvailable,
  initFocus: (revalidate: () => void) => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') revalidate();
    });
    return () => subscription.remove();
  },
  initReconnect: (revalidate: () => void) => {
    let wasOnline = networkIsAvailable;
    let receivedNetworkEvent = false;
    const subscription = Network.addNetworkStateListener((state) => {
      receivedNetworkEvent = true;
      const isOnline = Boolean(state.isConnected && state.isInternetReachable !== false);
      networkIsAvailable = isOnline;
      if (!wasOnline && isOnline) revalidate();
      wasOnline = isOnline;
    });
    void Network.getNetworkStateAsync().then((state) => {
      if (!receivedNetworkEvent) networkIsAvailable = Boolean(state.isConnected && state.isInternetReachable !== false);
    }).catch(() => undefined);
    return () => subscription.remove();
  },
};

function AppNavigation({ backgroundColor }: { backgroundColor: string }) {
  const { state } = useAuth();
  const reducedMotion = useReducedMotion();
  const segments = useSegments();
  const route = segments[segments.length - 1];
  const tabRoutes = ['index', 'budgets', 'analysis', 'profile', 'settings'];
  const showTabs = state.status === 'signed-in' && tabRoutes.includes(route ?? 'index');

  return (
    <View style={{ flex: 1, backgroundColor }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor },
          animation: reducedMotion ? 'none' : 'fade_from_bottom',
          animationDuration: 200,
        }}
      />
      {showTabs ? <BottomNavigation /> : null}
    </View>
  );
}

function SyncCoordinator() {
  const { state } = useAuth();
  useEffect(() => {
    if (state.status !== 'signed-in') return;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const syncAndSchedule = async () => {
      try {
        await syncOutbox();
        DeviceEventEmitter.emit('outbox-synced');
      } catch {
        // The persisted outbox remains available for the next retry.
      }
      if (!active) return;
      if (retryTimer) clearTimeout(retryTimer);
      try {
        const nextRetryAt = await getNextOutboxRetryAt();
        if (!active || nextRetryAt === null) return;
        retryTimer = setTimeout(() => { void syncAndSchedule(); }, Math.max(0, nextRetryAt - Date.now()));
      } catch {
        // Network and app-resume events still provide retry opportunities if scheduling fails.
      }
    };

    const networkSubscription = Network.addNetworkStateListener((network) => {
      if (network.isConnected && network.isInternetReachable !== false) {
        void syncAndSchedule();
      }
    });
    const appStateSubscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') void syncAndSchedule();
    });
    void Network.getNetworkStateAsync().then((network) => {
      if (network.isConnected && network.isInternetReachable !== false) void syncAndSchedule();
    }).catch(() => undefined);
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      networkSubscription.remove();
      appStateSubscription.remove();
    };
  }, [state.status]);

  return null;
}
