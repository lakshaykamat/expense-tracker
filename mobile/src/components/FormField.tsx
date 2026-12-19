import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { AppText as Text } from '@/components/AppText';

import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export function FormField({ label, error, style, ...inputProps }: FormFieldProps) {
  const colors = useAppColors();

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ? `Error: ${error}` : undefined}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.secondaryText}
        selectionColor={colors.primary}
        style={[
          styles.input,
          {
            backgroundColor: colors.input,
            borderColor: error ? colors.error : colors.border,
            color: colors.text,
          },
          style,
        ]}
        {...inputProps}
      />
      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 7 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: 'Inter',
  },
  error: { fontSize: 13, lineHeight: 18 },
});
