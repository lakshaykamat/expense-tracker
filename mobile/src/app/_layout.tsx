import { Stack, useSegments } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState, DeviceEventEmitter, StatusBar, useColorScheme } from 'react-native';
import { useEffect, useState } from 'react';
import * as Network from 'expo-network';
import { SWRConfig } from 'swr';
import { useSWRConfig } from 'swr';

import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { BottomNavigation } from '@/components/BottomNavigation';
import { refreshCachedData, syncOutbox } from '@/features/expenses/api';
import { useExpenses } from '@/features/expenses/hooks';
import { hydrateSWRFromSQLite } from '@/features/expenses/query-cache';
import { clearMonthlySpendingWidget, updateMonthlySpendingWidget } from '@/features/widgets/monthly-spending';
import { getNextOutboxRetryAt } from '@/lib/storage/outbox';
import { currentUtcMonth } from '@/lib/format';
import { darkColors, lightColors } from '@/theme/colors';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const colors = colorScheme === 'dark' ? darkColors : lightColors;

  return (
    <SWRConfig value={nativeSWRConfig}>
      <SafeAreaProvider>
        <AuthProvider>
          <SyncCoordinator />
          <SWRRefreshCoordinator />
          <MonthlySpendingWidgetCoordinator />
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
    const subscription = DeviceEventEmitter.addListener('local-cache-updated', () => {
      void hydrateSWRFromSQLite(mutate, userId);
    });
    return () => subscription.remove();
  }, [mutate, userId]);

  return null;
}

function MonthlySpendingWidgetCoordinator() {
  const { state } = useAuth();
  const userId = state.status === 'signed-in' ? state.user.id : null;
  const [month, setMonth] = useState(currentUtcMonth);
  const { data } = useExpenses(userId, month);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') setMonth(currentUtcMonth());
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (state.status === 'signed-out' || state.status === 'restore-error') {
      clearMonthlySpendingWidget();
      return;
    }
    if (userId && data?.value) updateMonthlySpendingWidget(data.value, month);
  }, [data, month, state.status, userId]);

  return null;
}

const swrCache = new Map();
const nativeSWRConfig = {
  provider: () => swrCache,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  isVisible: () => AppState.currentState === 'active',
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
          animation: reducedMotion ? 'none' : 'fade',
          animationDuration: 120,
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

    const syncAndSchedule = async (forceCacheRefresh = false) => {
      let online = false;
      try {
        const network = await Network.getNetworkStateAsync();
        online = Boolean(network.isConnected && network.isInternetReachable !== false);
      } catch {
        // Network state can be checked again when the app resumes.
      }
      if (online) {
        try {
          await syncOutbox();
        } catch {
          // The persisted outbox remains available for the next retry.
        }
        try {
          await refreshCachedData(forceCacheRefresh);
        } catch {
          // A later app-resume or reconnect event retries the quiet refresh.
        }
        DeviceEventEmitter.emit('local-cache-updated');
      }
      if (!active) return;
      if (retryTimer) clearTimeout(retryTimer);
      try {
        const nextRetryAt = await getNextOutboxRetryAt();
        if (!active || nextRetryAt === null) return;
        retryTimer = setTimeout(() => { void syncAndSchedule(true); }, Math.max(0, nextRetryAt - Date.now()));
      } catch {
        // Network and app-resume events still provide retry opportunities if scheduling fails.
      }
    };

    let wasOnline = false;
    const networkSubscription = Network.addNetworkStateListener((network) => {
      if (network.isConnected && network.isInternetReachable !== false) {
        void syncAndSchedule(!wasOnline);
      }
      wasOnline = Boolean(network.isConnected && network.isInternetReachable !== false);
    });
    const appStateSubscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') void syncAndSchedule();
    });
    void Network.getNetworkStateAsync().then((network) => {
      wasOnline = Boolean(network.isConnected && network.isInternetReachable !== false);
      if (wasOnline) void syncAndSchedule();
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
