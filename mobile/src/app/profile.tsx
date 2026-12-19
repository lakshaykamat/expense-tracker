import { Link, Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, LogOut, Settings2, UserRound } from 'lucide-react-native';

import { AppButton } from '@/components/AppButton';
import { LoadingScreen } from '@/components/LoadingScreen';
import { useAuth } from '@/features/auth/AuthContext';
import { getErrorMessage } from '@/lib/api/errors';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

export default function ProfileScreen() {
  const colors = useAppColors();
  const { state, signOut } = useAuth();
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;

  async function handleSignOut() {
    setSignOutError('');
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/sign-in');
    } catch (error) {
      setSignOutError(getErrorMessage(error));
      setSigningOut(false);
    }
  }

  const menuItems = [
    { label: 'Personal details', detail: state.user.email, icon: UserRound, href: null },
    { label: 'Settings', detail: 'SMS detection and notifications', icon: Settings2, href: '/settings' as const },
  ];

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>Profile</Text>
        <View style={[styles.identity, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.avatar, { backgroundColor: colors.successSurface }]}><Text style={[styles.avatarText, { color: colors.primary }]}>{state.user.email.slice(0, 1).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text selectable style={[styles.value, { color: colors.text }]}>{state.user.email.split('@')[0]}</Text>
            <Text selectable style={[styles.label, { color: colors.secondaryText }]}>{state.user.email}</Text>
          </View>
        </View>
        <View style={[styles.menu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {menuItems.map((item, index) => {
            const Icon = item.icon;
            const row = <View style={[styles.menuRow, index < menuItems.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <Icon size={19} color={colors.secondaryText} strokeWidth={1.8} />
              <View style={{ flex: 1 }}><Text style={[styles.menuTitle, { color: colors.text }]}>{item.label}</Text><Text style={[styles.menuDetail, { color: colors.secondaryText }]} numberOfLines={1}>{item.detail}</Text></View>
              <ChevronRight size={18} color={colors.secondaryText} strokeWidth={1.8} />
            </View>;
            return item.href ? <Link key={item.label} href={item.href} asChild><Pressable accessibilityRole="button">{row}</Pressable></Link> : <View key={item.label}>{row}</View>;
          })}
        </View>
        {signOutError ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
            {signOutError}
          </Text>
        ) : null}
        <View style={styles.signOutSection}>
          <AppButton
            label="Sign out"
            onPress={() => void handleSignOut()}
            variant="destructive"
            fullWidth
            loading={signingOut}
            icon={<LogOut size={18} color={colors.surface} strokeWidth={2} />}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, paddingTop: 12, paddingBottom: 32, gap: 16 },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  identity: { borderWidth: 1, borderRadius: radii.card, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 52, height: 52, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' }, avatarText: { fontSize: 20, fontWeight: '700' },
  menu: { borderWidth: 1, borderRadius: radii.card, paddingHorizontal: 14 }, menuRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12 }, menuTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600' }, menuDetail: { fontSize: 12, lineHeight: 17 },
  label: { fontSize: 13, lineHeight: 19, fontWeight: '600', marginTop: 6 },
  value: { fontSize: 16, lineHeight: 24 },
  error: { fontSize: 14, lineHeight: 20 },
  signOutSection: { gap: 8, alignItems: 'stretch' },
});
