import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';

interface Props {
  value: number;
  trackColor: string;
  fillColor: string;
  height: number;
  accessibilityLabel: string;
}

export function AnimatedProgressBar({ value, trackColor, fillColor, height, accessibilityLabel }: Props) {
  const progress = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();
  const normalizedValue = Math.min(Math.max(value, 0), 1);

  useEffect(() => {
    progress.stopAnimation();
    if (reducedMotion) {
      progress.setValue(normalizedValue);
      return;
    }

    const animation = Animated.timing(progress, {
      toValue: normalizedValue,
      duration: 550,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [normalizedValue, progress, reducedMotion]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(normalizedValue * 100) }}
      style={[styles.track, { height, backgroundColor: trackColor }]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
            backgroundColor: fillColor,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: '100%', overflow: 'hidden', borderRadius: 999 },
  fill: { height: '100%', borderRadius: 999 },
});
