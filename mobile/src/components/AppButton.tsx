import { ActivityIndicator, Animated, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { useAppColors } from '@/theme/useAppColors';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { radii } from '@/theme/radii';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface AppButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'destructive';
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function AppButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  icon,
  fullWidth = false,
}: AppButtonProps) {
  const colors = useAppColors();
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const isPrimary = variant === 'primary';
  const isDestructive = variant === 'destructive';
  const backgroundColor = disabled
    ? colors.disabled
    : isPrimary
      ? colors.primary
      : isDestructive
        ? colors.error
        : colors.surface;
  const foregroundColor = isPrimary ? colors.onPrimary : isDestructive ? colors.surface : colors.text;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      onPressIn={() => {
        if (!reducedMotion && !disabled && !loading) {
          Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 30, bounciness: 0 }).start();
        }
      }}
      onPressOut={() => {
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 0 }).start();
      }}
      style={[
        styles.button,
        fullWidth && styles.fullWidth,
        { transform: [{ scale }], backgroundColor },
        {
          borderColor: isPrimary ? backgroundColor : isDestructive ? colors.error : colors.border,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foregroundColor} />
      ) : (
        <View style={styles.contents}>
          {icon}
          <Text style={[styles.label, { color: foregroundColor }]}>{label}</Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { width: '100%' },
  contents: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
});
