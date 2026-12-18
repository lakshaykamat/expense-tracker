import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  return <View accessible={false} style={[styles.block, { backgroundColor: colors.subtle }, style]} />;
}

const styles = StyleSheet.create({
  block: { height: 16, borderRadius: radii.subtle },
});
