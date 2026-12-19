import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChartPie, IndianRupee, UserRound, Wallet } from 'lucide-react-native';
import { useAppColors } from '@/theme/useAppColors';

const tabs = [
  { route: 'index', label: 'Expenses', icon: IndianRupee },
  { route: 'budgets', label: 'Budgets', icon: Wallet },
  { route: 'analysis', label: 'Insights', icon: ChartPie },
  { route: 'profile', label: 'Profile', icon: UserRound },
] as const;

export function BottomNavigation() {
  const colors = useAppColors();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safe, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      <View style={styles.row}>
        {tabs.map((tab) => {
          const selected = pathname === (tab.route === 'index' ? '/' : `/${tab.route}`);
          const Icon = tab.icon;
          return (
            <Pressable
              key={tab.route}
              onPress={() => router.navigate(tab.route === 'index' ? '/' : `/${tab.route}`)}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <View style={styles.iconWrap}>
                <Icon size={21} strokeWidth={selected ? 2.25 : 1.8} color={selected ? colors.primary : colors.secondaryText} />
              </View>
              <Text style={[styles.label, { color: selected ? colors.primary : colors.secondaryText, fontWeight: selected ? '700' : '500' }]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingHorizontal: 8, paddingTop: 6 },
  item: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconWrap: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  label: { width: '100%', textAlign: 'center', fontSize: 11, lineHeight: 15 },
  pressed: { opacity: 0.68 },
});
