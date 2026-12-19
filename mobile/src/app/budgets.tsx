import { Redirect } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, X } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { FormField } from '@/components/FormField';
import { LoadingScreen } from '@/components/LoadingScreen';
import { MonthNavigator } from '@/components/MonthNavigator';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { useAuth } from '@/features/auth/AuthContext';
import { syncOutbox } from '@/features/expenses/api';
import { useBudget, useBudgetActions, useExpenses } from '@/features/expenses/hooks';
import type { EssentialItem } from '@/features/budgets/types';
import { getErrorMessage } from '@/lib/api/errors';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';
import { currentUtcMonth, formatCurrency } from '@/lib/format';

export default function BudgetsScreen() {
  const colors = useAppColors();
  const { state } = useAuth();
  const [month, setMonth] = useState(currentUtcMonth);
  const accountId = state.status === 'signed-in' ? state.user.id : null;
  const budgetQuery = useBudget(accountId, month);
  const expensesQuery = useExpenses(accountId, month);
  const budgetActions = useBudgetActions(accountId ?? '');
  const budget = budgetQuery.data?.value ?? null;
  const loading = budgetQuery.isLoading;
  const pendingCount = budgetQuery.pendingCount;
  const { mutate: refreshBudget } = budgetQuery;
  const [items, setItems] = useState<EssentialItem[]>([]);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const keyboardLift = useRef(new Animated.Value(0)).current;
  const saveQueue = useRef(Promise.resolve());
  const pendingSaveCount = useRef(0);
  const editVersion = useRef(0);
  const budgetIds = useRef<Record<string, string | undefined>>({});
  const activeMonth = useRef(month);
  activeMonth.current = month;
  const [error, setError] = useState('');
  const queryError = budgetQuery.error ? getErrorMessage(budgetQuery.error) : '';

  useEffect(() => {
    setItems([]);
    budgetIds.current[month] = undefined;
    editVersion.current += 1;
  }, [month]);
  useEffect(() => {
    if (budgetQuery.data === undefined) return;
    const currentBudget = budget?.month === month ? budget : null;
    budgetIds.current[month] = currentBudget?._id;
    if (pendingSaveCount.current === 0) setItems(currentBudget?.essentialItems ?? []);
  }, [budget, budgetQuery.data, month]);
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

  const saveItems = useCallback((nextItems: EssentialItem[]) => {
    const saveMonth = month;
    const version = ++editVersion.current;
    pendingSaveCount.current += 1;
    setError('');

    const request = saveQueue.current.catch(() => undefined).then(async () => {
      const result = await budgetActions.save(saveMonth, nextItems, budgetIds.current[saveMonth]);
      budgetIds.current[saveMonth] = result._id;
      if (activeMonth.current === saveMonth && editVersion.current === version) {
        setItems(result.essentialItems);
      }
    });
    saveQueue.current = request.catch(() => undefined);
    void request.catch((reason) => {
      if (activeMonth.current === saveMonth && editVersion.current === version) setError(getErrorMessage(reason));
    }).finally(() => {
      pendingSaveCount.current = Math.max(0, pendingSaveCount.current - 1);
    });
  }, [budgetActions, month]);

  function addItem() {
    const cleanName = name.trim();
    const value = amount.trim() ? Number(amount) : 0;
    if (cleanName.length < 3 || cleanName.length > 100) { setError('Item name must be between 3 and 100 characters.'); return; }
    if (amount.trim() && (!Number.isFinite(value) || value < 0.01)) { setError('Enter a valid amount of at least ₹0.01.'); return; }
    if (items.some((item) => item.name.toLowerCase() === cleanName.toLowerCase())) { setError('This essential item is already listed.'); return; }
    const nextItems = [...items, { name: cleanName, ...(value > 0 ? { amount: value } : {}) }];
    setItems(nextItems);
    saveItems(nextItems);
    setName(''); setAmount(''); setError(''); setAddingItem(false);
  }

  const total = items.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const spent = expensesQuery.data?.value.reduce((sum, expense) => sum + expense.amount, 0) ?? budget?.spentAmount ?? 0;
  const ratio = total > 0 ? Math.min(spent / total, 1) : 0;
  const removeItem = useCallback((name: string) => {
    const nextItems = items.filter((item) => item.name !== name);
    setItems(nextItems);
    saveItems(nextItems);
  }, [items, saveItems]);
  const renderItem = useCallback(({ item, index }: { item: EssentialItem; index: number }) => (
    <BudgetItemRow item={item} colors={colors} onRemove={removeItem} first={index === 0} />
  ), [colors, removeItem]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(item) => item.name}
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={BudgetItemSeparator}
        ListHeaderComponent={(
          <View style={styles.sectionContent}>
            <Text style={[styles.title, { color: colors.text }]}>Budgets</Text>
            <MonthNavigator month={month} onChange={setMonth} />
            {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => { void syncOutbox().then(() => refreshBudget()); }} style={[styles.pending, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.muted, { color: colors.text }]}>{pendingCount} change{pendingCount === 1 ? '' : 's'} waiting to sync · Tap to retry</Text></Pressable> : null}
            {error || queryError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error || queryError}</Text> : null}
            {loading ? (
              <View accessibilityRole="progressbar" accessibilityLabel="Loading budget">
                <SkeletonBlock style={{ width: '100%', height: 148, borderRadius: radii.card }} />
              </View>
            ) : (
              <>
                <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.caption, { color: colors.secondaryText }]}>PLANNED ESSENTIALS</Text>
                  <Text style={[styles.total, { color: colors.text }]}>{formatCurrency(total, 0)}</Text>
                  <Text style={[styles.muted, { color: colors.secondaryText }]}>Spent {formatCurrency(spent, 0)}{total > 0 ? ` · ${Math.round((spent / total) * 100)}% used` : ''}</Text>
                  {total > 0 ? <View accessibilityRole="progressbar" accessibilityLabel="Essential items budget used" accessibilityValue={{ min: 0, max: 100, now: Math.min(Math.round((spent / total) * 100), 100) }} style={[styles.track, { backgroundColor: colors.border }]}><View style={[styles.progress, { width: `${ratio * 100}%`, backgroundColor: spent > total ? colors.error : colors.accent }]} /></View> : null}
                </View>
                <View style={styles.sectionHeading}>
                  <Text style={[styles.heading, { color: colors.text }]}>{budget ? 'Essential items' : 'Plan essential items'}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add budget item"
                    onPress={() => { setError(''); setAddingItem(true); }}
                    style={[styles.addButton, { backgroundColor: colors.primary }]}
                  >
                    <Plus size={20} color={colors.onPrimary} strokeWidth={2} />
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}
        renderItem={renderItem}
        ListEmptyComponent={!loading ? <Text style={[styles.muted, styles.emptyItems, { color: colors.secondaryText }]}>Add essentials such as rent, groceries, and utilities.</Text> : undefined}
      />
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
        {error || queryError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error || queryError}</Text> : null}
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
  safe: { flex: 1 }, content: { padding: 20, paddingTop: 12, paddingBottom: 32, width: '100%', maxWidth: 600, alignSelf: 'center' }, sectionContent: { gap: 16 }, sectionHeading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, addButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' }, itemDetails: { flex: 1 }, itemSeparator: { height: 10 }, emptyItems: { marginTop: 16, marginBottom: 16 },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 }, card: { padding: 18, borderRadius: radii.card, borderWidth: 1, gap: 8 }, caption: { fontSize: 11, letterSpacing: 1, fontWeight: '700' }, total: { fontSize: 30, lineHeight: 38, fontWeight: '700' }, muted: { fontSize: 14, lineHeight: 21 }, track: { height: 8, overflow: 'hidden', borderRadius: radii.full, marginTop: 8 }, progress: { height: '100%', borderRadius: radii.full },
  heading: { fontSize: 18, fontWeight: '700' }, item: { borderWidth: 1, borderRadius: radii.card, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, firstItem: { marginTop: 16 }, itemName: { fontSize: 15, fontWeight: '700' }, remove: { width: 44, height: 44, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center' }, error: { fontSize: 14, lineHeight: 20 },
  pending: { minHeight: 44, borderWidth: 1, borderRadius: radii.control, justifyContent: 'center', paddingHorizontal: 12 },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)', padding: 24 }, modalAnimatedCard: { width: '100%', maxWidth: 520 }, modalCard: { width: '100%', maxWidth: 520, borderRadius: radii.card, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 24, gap: 16, elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }, modalHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, modalFields: { gap: 16 }, closeButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
});

function BudgetItemSeparator() {
  return <View style={styles.itemSeparator} />;
}

const BudgetItemRow = memo(function BudgetItemRow({ item, colors, onRemove, first }: {
  item: EssentialItem;
  colors: ReturnType<typeof useAppColors>;
  onRemove(name: string): void;
  first: boolean;
}) {
  const handleRemove = useCallback(() => onRemove(item.name), [item.name, onRemove]);
  return (
    <View style={[styles.item, first && styles.firstItem, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.itemDetails}><Text style={[styles.itemName, { color: colors.text }]}>{item.name}</Text><Text style={[styles.muted, { color: colors.secondaryText }]}>{item.amount ? formatCurrency(item.amount, 0) : 'Amount not set'}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={handleRemove} style={[styles.remove, { backgroundColor: colors.errorSurface }]}><Trash2 size={18} color={colors.error} strokeWidth={1.9} /></Pressable>
    </View>
  );
});
