import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { formatMonth } from '@/lib/format';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

interface Props { month: string; onChange(month: string): void }

export function MonthNavigator({ month, onChange }: Props) {
  const colors = useAppColors();
  const [year, monthNumber] = month.split('-').map(Number);
  const label = formatMonth(month);
  const shift = (amount: number) => {
    const next = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
    onChange(next.toISOString().slice(0, 7));
  };

  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={8} onPress={() => shift(-1)} style={[styles.arrow, { borderColor: colors.border }]}>
        <ChevronLeft size={19} color={colors.secondaryText} strokeWidth={1.8} />
      </Pressable>
      <View style={styles.monthLabel}><CalendarDays size={17} color={colors.secondaryText} strokeWidth={1.8} /><Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.label, { color: colors.text }]}>{label}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={8} onPress={() => shift(1)} style={[styles.arrow, { borderColor: colors.border }]}>
        <ChevronRight size={19} color={colors.secondaryText} strokeWidth={1.8} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 4, borderWidth: 1, borderRadius: radii.control },
  arrow: { width: 36, height: 36, borderRadius: radii.subtle, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
