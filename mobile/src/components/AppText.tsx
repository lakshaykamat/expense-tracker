import { memo } from 'react';
import { Text as NativeText, StyleSheet, type TextProps } from 'react-native';

export const AppText = memo(function AppText({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[styles.base, style]} />;
});

const styles = StyleSheet.create({
  base: { fontFamily: 'Inter' },
});
