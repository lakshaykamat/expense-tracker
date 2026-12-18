import { Redirect, router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, DeviceEventEmitter, FlatList, PanResponder, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, CarFront, Clapperboard, Dumbbell, GraduationCap, Heart, House, Laptop, Pencil, Plane, Pizza, Plus, Receipt, Shirt, Sparkles, Trash2, Utensils, WalletCards, Users } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { LoadingScreen } from '@/components/LoadingScreen';
import { MonthNavigator } from '@/components/MonthNavigator';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { ReviewTransactionCard, type ReviewValues } from '@/features/detection/ReviewTransactionCard';
import { listSmsReviewQueue, removeSmsReviewItem, syncNativeSmsCandidates, syncNativeSmsSettings, type ReviewTransaction } from '@/features/detection/store';
import { updateDailySummary } from '@/features/detection/nativeCapture';
import { useAuth } from '@/features/auth/AuthContext';
import { deleteExpense, getBudget, listExpenses, saveExpense, syncOutbox } from '@/features/expenses/api';
import { EXPENSE_CATEGORIES, type Expense, type ExpenseInput } from '@/features/expenses/types';
import { getErrorMessage } from '@/lib/api/errors';
import { currentUtcMonth, formatCurrency, formatExpenseDate } from '@/lib/format';
import { readCache } from '@/lib/storage/cache';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';


export default function HomeScreen() {
  const colors = useAppColors();
  const { state, retryRestore, signOut } = useAuth();
  const [month, setMonth] = useState(currentUtcMonth);
  const [showAllExpenses, setShowAllExpenses] = useState(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [budgetLimit, setBudgetLimit] = useState(0);
  const [reviewItems, setReviewItems] = useState<ReviewTransaction[]>([]);
  const [reviewBusyId, setReviewBusyId] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [error, setError] = useState('');
  const [signOutError, setSignOutError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const currentRequest = ++requestId.current;
    if (refresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [cachedExpenses, cachedBudget] = await Promise.all([
        readCache<Expense[]>(`expenses:${month}`).catch(() => null),
        readCache<{ budget: Awaited<ReturnType<typeof getBudget>>['value'] }>(`budget:${month}`).catch(() => null),
      ]);
      if (currentRequest !== requestId.current) return;
      if (cachedExpenses !== null) {
        setExpenses(cachedExpenses);
        setLoading(false);
      }
      if (cachedBudget !== null) {
        setBudgetLimit(cachedBudget.budget?.essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0) ?? 0);
      }
      const result = await listExpenses(month);
      if (currentRequest !== requestId.current) return;
      setExpenses(result.value);
      if (month === currentUtcMonth()) {
        const dateParts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
        const datePart = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value ?? '';
        const today = `${datePart('year')}-${datePart('month')}-${datePart('day')}`;
        const dailyTotal = result.value.reduce((sum, expense) => sum + (expense.date.slice(0, 10) === today ? expense.amount : 0), 0);
        await updateDailySummary(today, dailyTotal);
      }
      setIsOffline(result.isOffline);
      setPendingCount(result.pendingCount);
      const reviewQueue = syncNativeSmsSettings().then(() => syncNativeSmsCandidates()).then(() => listSmsReviewQueue());
      const [budgetResult, reviewResult] = await Promise.allSettled([getBudget(month), reviewQueue]);
      if (currentRequest === requestId.current) {
        if (budgetResult.status === 'fulfilled') setBudgetLimit(budgetResult.value.value?.essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0) ?? 0);
        if (reviewResult.status === 'fulfilled') setReviewItems(reviewResult.value);
      }
    } catch (reason) {
      if (currentRequest !== requestId.current) return;
      setError(getErrorMessage(reason));
    } finally {
      if (currentRequest === requestId.current) { setLoading(false); setRefreshing(false); }
    }
  }, [month]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => { setShowAllExpenses(false); }, [month]);
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('outbox-synced', () => void load(true));
    return () => subscription.remove();
  }, [load]);

  const confirmDelete = useCallback((expense: Expense) => {
    Alert.alert('Delete expense?', `“${expense.title}” will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void deleteExpense(expense._id, month).then(async (queued) => { if (queued) setPendingCount(await syncOutbox()); await load(true); }).catch((reason) => setError(getErrorMessage(reason))); } },
    ]);
  }, [load, month]);

  const visibleExpenses = useMemo(() => showAllExpenses ? expenses : expenses.slice(0, 10), [expenses, showAllExpenses]);
  const renderExpense = useCallback(({ item }: { item: Expense }) => (
    <SwipeableExpenseRow
      expense={item}
      colors={colors}
      onEdit={() => router.push({ pathname: '/expense-form', params: { id: item._id } })}
      onDelete={() => confirmDelete(item)}
    />
  ), [colors, confirmDelete]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.restoreError}>
        <Text style={[styles.title, { color: colors.text }]}>Can’t reach your account</Text>
        <Text style={[styles.meta, { color: colors.secondaryText }]}>{state.message}</Text>
        <AppButton label="Try again" onPress={() => void retryRestore()} />
        <AppButton label="Sign out on this device" variant="secondary" onPress={() => { setSignOutError(''); void signOut().catch((reason) => setSignOutError(getErrorMessage(reason))); }} />
        {signOutError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{signOutError}</Text> : null}
      </View>
    </SafeAreaView>
  );

  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);

  async function confirmSmsExpense(item: ReviewTransaction, values: ReviewValues) {
    const amount = Number(values.amount);
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(values.date) ? new Date(`${values.date}T00:00:00.000Z`) : null;
    if (values.title.trim().length < 3 || values.title.trim().length > 100 || !Number.isFinite(amount) || amount <= 0 || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== values.date || !(EXPENSE_CATEGORIES as readonly string[]).includes(values.category)) {
      setReviewError('Enter a title, a positive amount, and a valid date.');
      return;
    }
    setReviewBusyId(item.fingerprint);
    setReviewError('');
    try {
      const input: ExpenseInput = { title: values.title.trim(), amount, date: values.date, category: values.category, source: 'mobile_sms' };
      await saveExpense(input, undefined, `sms-${item.mutationId}`);
      await removeSmsReviewItem(item.fingerprint);
      setReviewItems((current) => current.filter((entry) => entry.fingerprint !== item.fingerprint));
      await load(true);
    } catch (reason) {
      setReviewError(getErrorMessage(reason));
    } finally {
      setReviewBusyId('');
    }
  }

  async function dismissSmsExpense(item: ReviewTransaction) {
    await removeSmsReviewItem(item.fingerprint);
    setReviewItems((current) => current.filter((entry) => entry.fingerprint !== item.fingerprint));
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.screen}>
      <FlatList
        data={visibleExpenses}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
        ListHeaderComponent={(
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Expenses</Text>
            <MonthNavigator month={month} onChange={setMonth} />
            {loading && expenses.length === 0 ? (
              <View accessibilityRole="progressbar" accessibilityLabel="Loading expense summary">
                <SkeletonBlock style={{ width: '100%', height: 112, borderRadius: radii.card }} />
              </View>
            ) : (
              <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.summaryTop}>
                  <View>
                    <Text style={[styles.summaryAmount, { color: colors.text }]}>{formatCurrency(total, 0)}</Text>
                  </View>
                </View>
                {loading ? (
                  <View accessibilityRole="progressbar" accessibilityLabel="Loading budget">
                    <SkeletonBlock style={{ width: '100%', height: 44, borderRadius: radii.control }} />
                  </View>
                ) : budgetLimit > 0 ? <>
                  <View style={[styles.progressTrack, { backgroundColor: colors.subtle }]}><View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${Math.min((total / budgetLimit) * 100, 100)}%` }]} /></View>
                  <View style={styles.budgetMeta}><Text style={[styles.summaryCount, styles.budgetMetaText, { color: colors.secondaryText }]}>{formatCurrency(Math.max(budgetLimit - total, 0), 0)} remaining</Text><Text style={[styles.summaryCount, styles.budgetMetaText, { color: colors.secondaryText }]}>Budget: {formatCurrency(budgetLimit, 0)}</Text></View>
                </> : null}
              </View>
            )}
            {reviewItems.length > 0 ? <View style={styles.reviewSection}>
              <View style={styles.reviewHeading}><Bell size={18} color={colors.primary} strokeWidth={1.9} /><Text style={[styles.sectionTitle, { color: colors.text }]}>Needs review ({reviewItems.length})</Text></View>
              {reviewError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{reviewError}</Text> : null}
              {reviewItems.map((item) => <ReviewTransactionCard key={item.fingerprint} item={item} busy={reviewBusyId === item.fingerprint} onConfirm={(values) => confirmSmsExpense(item, values)} onDismiss={() => dismissSmsExpense(item)} onActionError={(reason) => setReviewError(getErrorMessage(reason))} />)}
            </View> : null}
            {isOffline ? <Text style={[styles.offline, { color: colors.secondaryText }]}>Offline · showing saved expenses</Text> : null}
            {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => { void syncOutbox().then(setPendingCount).then(() => load(true)); }} style={[styles.syncBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.offline, { color: colors.text }]}>{pendingCount} change{pendingCount === 1 ? '' : 's'} waiting to sync · Tap to retry</Text></Pressable> : null}
            {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
            <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: colors.text }]}>Recent expenses</Text>{expenses.length > 10 ? <Pressable accessibilityRole="button" onPress={() => setShowAllExpenses((current) => !current)} hitSlop={8}><Text style={[styles.seeAll, { color: colors.primary }]}>{showAllExpenses ? 'Show less' : 'Show all'}</Text></Pressable> : null}</View>
          </View>
        )}
        ListEmptyComponent={loading ? (
          <View accessibilityRole="progressbar" accessibilityLabel="Loading recent expenses" style={styles.expenseSkeletonList}>
            {Array.from({ length: 4 }, (_, index) => (
              <View key={index} style={[styles.expenseSkeletonRow, { borderBottomColor: colors.border }]}>
                <SkeletonBlock style={styles.expenseSkeletonIcon} />
                <View style={styles.expenseSkeletonDetails}>
                  <SkeletonBlock style={{ width: '68%', height: 15, borderRadius: radii.full }} />
                  <SkeletonBlock style={{ width: '46%', height: 12, borderRadius: radii.full }} />
                </View>
                <SkeletonBlock style={{ width: 58, height: 16, borderRadius: radii.full }} />
              </View>
            ))}
          </View>
        ) : <View style={[styles.empty, { borderColor: colors.border }]}>
          <View accessible={false} style={styles.emptyIllustration}>
            <View style={[styles.emptyIllustrationCircle, { backgroundColor: colors.subtle }]}><Receipt size={34} color={colors.primary} strokeWidth={1.7} /></View>
            <View style={[styles.emptySparkle, { backgroundColor: colors.background }]}><Sparkles size={17} color={colors.primary} strokeWidth={1.8} /></View>
            <View style={[styles.emptyPlus, { backgroundColor: colors.primary, borderColor: colors.background }]}><Plus size={14} color={colors.onPrimary} strokeWidth={2.5} /></View>
          </View>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{error ? 'Expenses unavailable' : 'No expenses yet'}</Text>
          <Text style={[styles.emptyText, { color: colors.secondaryText }]}>{error || 'Add an expense to start tracking this month.'}</Text>
        </View>}
        renderItem={renderExpense}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="Add expense" onPress={() => router.push('/expense-form')} style={({ pressed }) => [styles.fab, { backgroundColor: colors.primary, opacity: pressed ? 0.84 : 1 }]}><Plus size={25} color={colors.onPrimary} strokeWidth={2} /></Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, screen: { flex: 1 }, listContent: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 104, gap: 0 },
  restoreError: { flex: 1, padding: 24, justifyContent: 'center', gap: 16 },
  header: { gap: 16, paddingBottom: 16 },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  summary: { padding: 16, borderRadius: radii.card, borderWidth: 1, gap: 12 }, summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, summaryAmount: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 }, summaryCount: { fontSize: 12, lineHeight: 18, overflow: 'hidden', borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 }, progressTrack: { height: 7, borderRadius: radii.full, overflow: 'hidden' }, progressFill: { height: '100%', borderRadius: radii.full }, budgetMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, budgetMetaText: { paddingHorizontal: 0, paddingVertical: 0 },
  reviewSection: { gap: 12 }, reviewHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  expenseSkeletonList: { gap: 0 }, expenseSkeletonRow: { minHeight: 70, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }, expenseSkeletonIcon: { width: 42, height: 42, borderRadius: radii.full }, expenseSkeletonDetails: { flex: 1, gap: 7 },
  offline: { fontSize: 13 }, error: { fontSize: 14, lineHeight: 20 }, sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' }, sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 4 }, seeAll: { fontSize: 13, fontWeight: '700' },
  syncBanner: { minHeight: 44, borderWidth: 1, borderRadius: radii.control, justifyContent: 'center', paddingHorizontal: 12 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radii.card, padding: 24, alignItems: 'center', gap: 8 }, emptyIllustration: { width: 88, height: 78, alignItems: 'center', justifyContent: 'center', marginBottom: 2 }, emptyIllustrationCircle: { width: 64, height: 64, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' }, emptySparkle: { position: 'absolute', top: 0, right: 2, width: 30, height: 30, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' }, emptyPlus: { position: 'absolute', bottom: 1, left: 2, width: 26, height: 26, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', borderWidth: 2 }, emptyTitle: { fontSize: 17, fontWeight: '700' }, emptyText: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  expenseCard: { minHeight: 70, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }, expenseMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }, categoryIcon: { width: 42, height: 42, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' }, expenseDetails: { flex: 1, gap: 3 }, expenseTitleRow: { flexDirection: 'row', alignItems: 'center' }, expenseTitle: { fontSize: 15, fontWeight: '600', flex: 1 }, amount: { fontSize: 17, lineHeight: 23, fontWeight: '700', textAlign: 'right' }, meta: { fontSize: 12, lineHeight: 17 },
  swipeRow: { overflow: 'hidden' }, swipeAction: { position: 'absolute', top: 10, bottom: 10, width: 58, alignItems: 'center', justifyContent: 'center', borderRadius: radii.card }, swipeEdit: { right: 8 }, swipeDelete: { left: 8 }, swipeForeground: { backgroundColor: 'transparent' }, fab: { position: 'absolute', right: 22, bottom: 18, width: 56, height: 56, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', elevation: 5, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});

const categoryIcons = {
  Food: Utensils,
  'Fast Food': Pizza,
  'Health & Fitness': Dumbbell,
  Housing: House,
  Transportation: CarFront,
  Financial: WalletCards,
  Family: Users,
  Relationship: Heart,
  'Personal Care': Sparkles,
  Electronics: Laptop,
  Clothing: Shirt,
  Entertainment: Clapperboard,
  Education: GraduationCap,
  Travel: Plane,
  Miscellaneous: Receipt,
} as const;

const SwipeableExpenseRow = memo(function SwipeableExpenseRow({ expense, colors, onEdit, onDelete }: { expense: Expense; colors: ReturnType<typeof useAppColors>; onEdit: () => void; onDelete: () => void }) {
  const translateX = useRef(new Animated.Value(0)).current;
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderMove: (_, gesture) => translateX.setValue(Math.max(-120, Math.min(120, gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      const action = gesture.dx <= -80 ? onEdit : gesture.dx >= 80 ? onDelete : null;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
      action?.();
    },
    onPanResponderTerminate: () => Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
  }), [onDelete, onEdit, translateX]);
  const CategoryIcon = categoryIcons[expense.category as keyof typeof categoryIcons] ?? Receipt;
  return (
    <View style={[styles.swipeRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${expense.title}`} onPress={onEdit} style={[styles.swipeAction, styles.swipeEdit, { backgroundColor: colors.primary }]}><Pencil size={19} color={colors.onPrimary} strokeWidth={2.1} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${expense.title}`} onPress={onDelete} style={[styles.swipeAction, styles.swipeDelete, { backgroundColor: colors.error }]}><Trash2 size={19} color={colors.background} strokeWidth={2.1} /></Pressable>
      <Animated.View {...panResponder.panHandlers} style={[styles.expenseCard, styles.swipeForeground, { transform: [{ translateX }], backgroundColor: colors.background }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${expense.title}`} accessibilityHint="Swipe left to reveal edit or right to reveal delete" onPress={onEdit} style={styles.expenseMain}>
          <View style={[styles.categoryIcon, { backgroundColor: colors.successSurface }]}><CategoryIcon size={19} color={colors.primary} strokeWidth={1.8} /></View>
          <View style={styles.expenseDetails}><View style={styles.expenseTitleRow}><Text numberOfLines={1} style={[styles.expenseTitle, { color: colors.text }]}>{expense.title}</Text></View>
            <Text style={[styles.meta, { color: colors.secondaryText }]}>{formatExpenseDate(expense.date)} · {expense.category ?? 'Miscellaneous'}</Text>
          </View>
          <Text style={[styles.amount, { color: colors.text }]}>{formatCurrency(expense.amount, 0)}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
});
