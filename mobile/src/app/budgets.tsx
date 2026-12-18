import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, DeviceEventEmitter, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { FormField } from '@/components/FormField';
import { LoadingScreen } from '@/components/LoadingScreen';
import { MonthNavigator } from '@/components/MonthNavigator';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { useAuth } from '@/features/auth/AuthContext';
import { getBudget, getOutboxCount, saveBudget, syncOutbox } from '@/features/expenses/api';
import type { Budget, EssentialItem } from '@/features/budgets/types';
import { getErrorMessage } from '@/lib/api/errors';
import { apiClient } from '@/lib/api/client';
import { readCache, writeCache } from '@/lib/storage/cache';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';
import { currentUtcMonth, formatCurrency } from '@/lib/format';

export default function BudgetsScreen() {
  const colors = useAppColors();
  const { state } = useAuth();
  const [month, setMonth] = useState(currentUtcMonth);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [items, setItems] = useState<EssentialItem[]>([]);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const keyboardLift = useRef(new Animated.Value(0)).current;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true); setError('');
    try {
      const cached = await readCache<{ budget: Budget | null }>(`budget:${month}`).catch(() => null);
      if (currentRequest !== requestId.current) return;
      if (cached !== null) {
        setBudget(cached.budget);
        setItems(cached.budget?.essentialItems ?? []);
        setLoading(false);
      }
      const result = await getBudget(month);
      if (currentRequest !== requestId.current) return;
      setBudget(result.value); setItems(result.value?.essentialItems ?? []); setOffline(result.isOffline); setPendingCount(result.pendingCount);
    } catch (reason) { if (currentRequest === requestId.current) setError(getErrorMessage(reason)); }
    finally { if (currentRequest === requestId.current) setLoading(false); }
  }, [month]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('outbox-synced', () => void load());
    return () => subscription.remove();
  }, [load]);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, () => {
      Animated.spring(keyboardLift, { toValue: -16, useNativeDriver: true, damping: 18, stiffness: 180 }).start();
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      Animated.spring(keyboardLift, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 180 }).start();
    });
    return () => { showSubscription.remove(); hideSubscription.remove(); };
  }, [keyboardLift]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;

  function addItem() {
    const cleanName = name.trim();
    const value = amount.trim() ? Number(amount) : 0;
    if (cleanName.length < 3 || cleanName.length > 100) { setError('Item name must be between 3 and 100 characters.'); return; }
    if (amount.trim() && (!Number.isFinite(value) || value < 0.01)) { setError('Enter a valid amount of at least ₹0.01.'); return; }
    if (items.some((item) => item.name.toLowerCase() === cleanName.toLowerCase())) { setError('This essential item is already listed.'); return; }
    setItems((current) => [...current, { name: cleanName, ...(value > 0 ? { amount: value } : {}) }]);
    setName(''); setAmount(''); setError(''); setAddingItem(false);
  }

  async function save() {
    setSaving(true); setError('');
    try {
      const result = await saveBudget(month, items, budget?._id);
      setBudget(result); setItems(result.essentialItems);
      const remaining = await getOutboxCount();
      setPendingCount(remaining); setOffline(remaining > 0);
      Alert.alert(remaining > 0 ? 'Saved for sync' : 'Budget saved', remaining > 0 ? `Your ${month} budget will sync when you’re online.` : `Your ${month} budget is up to date.`);
    } catch (reason) { setError(getErrorMessage(reason)); }
    finally { setSaving(false); }
  }

  const total = items.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const spent = budget?.spentAmount ?? 0;
  const ratio = total > 0 ? Math.min(spent / total, 1) : 0;

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>Budgets</Text>
        <MonthNavigator month={month} onChange={setMonth} />
        {offline ? <Text style={[styles.muted, { color: colors.secondaryText }]}>Offline · showing saved budget</Text> : null}
        {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => { void syncOutbox().then(setPendingCount).then(() => load()); }} style={[styles.pending, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.muted, { color: colors.text }]}>{pendingCount} change{pendingCount === 1 ? '' : 's'} waiting to sync · Tap to retry</Text></Pressable> : null}
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
        {loading ? (
          <View accessibilityRole="progressbar" accessibilityLabel="Loading budget">
            <SkeletonBlock style={{ width: '100%', height: 260, borderRadius: radii.card }} />
          </View>
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.caption, { color: colors.secondaryText }]}>PLANNED ESSENTIALS</Text>
              <Text style={[styles.total, { color: colors.text }]}>{formatCurrency(total, 0)}</Text>
              <Text style={[styles.muted, { color: colors.secondaryText }]}>Spent {formatCurrency(spent, 0)}{total > 0 ? ` · ${Math.round((spent / total) * 100)}% used` : ''}</Text>
              {total > 0 ? <View accessibilityRole="progressbar" accessibilityLabel="Essential items budget used" accessibilityValue={{ min: 0, max: 100, now: Math.min(Math.round((spent / total) * 100), 100) }} style={[styles.track, { backgroundColor: colors.border }]}><View style={[styles.progress, { width: `${ratio * 100}%`, backgroundColor: spent > total ? colors.error : colors.accent }]} /></View> : null}
            </View>
            <View style={styles.section}>
              <Text style={[styles.heading, { color: colors.text }]}>{budget ? 'Essential items' : 'Plan essential items'}</Text>
              {items.length === 0 ? <Text style={[styles.muted, { color: colors.secondaryText }]}>Add essentials such as rent, groceries, and utilities.</Text> : items.map((item) => (
                <View key={item.name} style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={{ flex: 1 }}><Text style={[styles.itemName, { color: colors.text }]}>{item.name}</Text><Text style={[styles.muted, { color: colors.secondaryText }]}>{item.amount ? formatCurrency(item.amount, 0) : 'Amount not set'}</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={() => setItems((current) => current.filter((entry) => entry.name !== item.name))} style={[styles.remove, { backgroundColor: colors.errorSurface }]}><Trash2 size={18} color={colors.error} strokeWidth={1.9} /></Pressable>
                </View>
              ))}
            </View>
            <AppButton label={budget ? 'Save budget' : 'Create budget'} loading={saving} onPress={() => void save()} />
            {budget ? <Pressable accessibilityRole="button" onPress={() => Alert.alert('Delete budget?', `Delete the budget for ${month}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void apiClient.delete(`/budgets/${budget._id}`).then(async () => { setBudget(null); setItems([]); await writeCache(`budget:${month}`, { budget: null }); }).catch((reason) => setError(getErrorMessage(reason))); } }])} style={styles.delete}><Text style={[styles.deleteText, { color: colors.error }]}>Delete this month’s budget</Text></Pressable> : null}
          </>
        )}
      </ScrollView>
      {!loading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add budget item"
          onPress={() => { setError(''); setAddingItem(true); }}
          style={({ pressed }) => [styles.fab, { backgroundColor: colors.primary, opacity: pressed ? 0.84 : 1 }]}
        >
          <Plus size={25} color={colors.onPrimary} strokeWidth={2} />
        </Pressable>
      ) : null}
      <Modal visible={addingItem} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setAddingItem(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <Animated.View style={[styles.modalAnimatedCard, { transform: [{ translateY: keyboardLift }] }]}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.modalHeading}>
                <Text style={[styles.heading, { color: colors.text }]}>Add an essential</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close add budget item" onPress={() => setAddingItem(false)} style={styles.closeButton}>
                  <X size={20} color={colors.secondaryText} strokeWidth={2} />
                </Pressable>
              </View>
              {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
              <View style={styles.modalFields}>
                <FormField label="Name" value={name} onChangeText={setName} placeholder="e.g. Rent" maxLength={100} />
                <FormField label="Monthly amount (₹)" value={amount} onChangeText={setAmount} placeholder="Optional" keyboardType="decimal-pad" />
              </View>
              <AppButton label="Add item" onPress={addItem} />
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, content: { padding: 20, paddingTop: 12, paddingBottom: 104, gap: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 }, card: { padding: 18, borderRadius: radii.card, borderWidth: 1, gap: 8 }, caption: { fontSize: 11, letterSpacing: 1, fontWeight: '700' }, total: { fontSize: 30, lineHeight: 38, fontWeight: '700' }, muted: { fontSize: 14, lineHeight: 21 }, track: { height: 8, overflow: 'hidden', borderRadius: radii.full, marginTop: 8 }, progress: { height: '100%', borderRadius: radii.full },
  section: { gap: 10 }, heading: { fontSize: 18, fontWeight: '700' }, item: { borderWidth: 1, borderRadius: radii.card, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, itemName: { fontSize: 15, fontWeight: '700' }, remove: { width: 44, height: 44, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center' }, error: { fontSize: 14, lineHeight: 20 }, delete: { alignItems: 'center', minHeight: 44, justifyContent: 'center' }, deleteText: { fontSize: 14, fontWeight: '600' },
  pending: { minHeight: 44, borderWidth: 1, borderRadius: radii.control, justifyContent: 'center', paddingHorizontal: 12 },
  fab: { position: 'absolute', right: 22, bottom: 18, width: 56, height: 56, borderRadius: radii.full, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', elevation: 5, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)', padding: 24 }, modalAnimatedCard: { width: '100%', maxWidth: 520 }, modalCard: { width: '100%', maxWidth: 520, borderRadius: radii.card, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 24, gap: 16, elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }, modalHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, modalFields: { gap: 16 }, closeButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
});
