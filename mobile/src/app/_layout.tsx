import { Stack, useSegments } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState, DeviceEventEmitter, StatusBar, useColorScheme } from 'react-native';
import { useEffect } from 'react';
import * as Network from 'expo-network';

import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { BottomNavigation } from '@/components/BottomNavigation';
import { syncOutbox } from '@/features/expenses/api';
import { getNextOutboxRetryAt } from '@/lib/storage/outbox';
import { darkColors, lightColors } from '@/theme/colors';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const colors = colorScheme === 'dark' ? darkColors : lightColors;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SyncCoordinator />
        <StatusBar barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'} />
        <AppNavigation backgroundColor={colors.background} />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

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
