import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';

import { useAppColors } from '@/theme/useAppColors';

export function LoadingScreen({ label = 'Loading your account…' }: { label?: string }) {
  const colors = useAppColors();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text accessibilityLiveRegion="polite" style={[styles.label, { color: colors.secondaryText }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  label: { fontSize: 15, lineHeight: 22 },
});
