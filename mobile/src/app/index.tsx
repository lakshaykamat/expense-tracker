import { Redirect, router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, FlatList, Modal, PanResponder, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CarFront, Check, Clapperboard, Dumbbell, GraduationCap, Heart, House, Laptop, MessageSquare, Pencil, Plane, Pizza, Plus, Receipt, Shirt, Sparkles, Trash2, Utensils, User, WalletCards, WalletMinimal, Users, X } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AnimatedProgressBar } from '@/components/AnimatedProgressBar';
import { LoadingScreen } from '@/components/LoadingScreen';
import { MonthNavigator } from '@/components/MonthNavigator';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { ReviewTransactionCard, type ReviewValues } from '@/features/detection/ReviewTransactionCard';
import { listSmsReviewQueue, removeSmsReviewItem, syncNativeSmsCandidates, syncNativeSmsSettings, type ReviewTransaction } from '@/features/detection/store';
import { updateDailySummary } from '@/features/detection/nativeCapture';
import { useAuth } from '@/features/auth/AuthContext';
import { refreshCachedData, syncOutbox } from '@/features/expenses/api';
import { useBudget, useExpenseActions, useExpenses } from '@/features/expenses/hooks';
import { EXPENSE_CATEGORIES, type Expense, type ExpenseInput } from '@/features/expenses/types';
import { getErrorMessage } from '@/lib/api/errors';
import { currentUtcMonth, formatCurrency, formatExpenseDate } from '@/lib/format';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';
import { useReducedMotion } from '@/hooks/useReducedMotion';

type RecentListItem =
  | { type: 'expense'; expense: Expense }
  | { type: 'sms-review'; item: ReviewTransaction };

export default function HomeScreen() {
  const colors = useAppColors();
  const { state, retryRestore, signOut } = useAuth();
  const [month, setMonth] = useState(currentUtcMonth);
  const accountId = state.status === 'signed-in' ? state.user.id : null;
  const expensesQuery = useExpenses(accountId, month);
  const budgetQuery = useBudget(accountId, month);
  const expenseActions = useExpenseActions(accountId ?? '');
  const { data: expenseResult, error: queryError, isLoading: loading, pendingCount, mutate: refreshExpenses } = expensesQuery;
  const expenses = expenseResult?.value ?? [];
  const { mutate: refreshBudget } = budgetQuery;
  const budgetLimit = budgetQuery.data?.value?.essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0) ?? 0;
  const [showAllExpenses, setShowAllExpenses] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewItems, setReviewItems] = useState<ReviewTransaction[]>([]);
  const [editingReviewItem, setEditingReviewItem] = useState<ReviewTransaction | null>(null);
  const [reviewBusyId, setReviewBusyId] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [actionError, setActionError] = useState('');
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [deleteDialogVisible, setDeleteDialogVisible] = useState(false);
  const deleteDialogProgress = useRef(new Animated.Value(0)).current;
  const isClosingDeleteDialog = useRef(false);
  const reducedMotion = useReducedMotion();
  const [signOutError, setSignOutError] = useState('');
  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    void syncNativeSmsSettings()
      .then(() => syncNativeSmsCandidates())
      .then(() => listSmsReviewQueue())
      .then(setReviewItems)
      .catch(() => undefined);
    try {
      if (refresh) {
        await syncOutbox();
        const refreshedMonths = await refreshCachedData(true, [month]);
        if (refreshedMonths.includes(month)) {
          await Promise.all([refreshExpenses(), refreshBudget()]);
        }
      }
    } catch {
      // SWR exposes query errors to the screen; keep refresh gestures quiet here.
    } finally {
      setRefreshing(false);
    }
  }, [month, refreshBudget, refreshExpenses]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    if (month !== currentUtcMonth()) return;
    const dateParts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const datePart = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value ?? '';
    const today = `${datePart('year')}-${datePart('month')}-${datePart('day')}`;
    const dailyTotal = expenses.reduce((sum, expense) => sum + (expense.date.slice(0, 10) === today ? expense.amount : 0), 0);
    void updateDailySummary(today, dailyTotal);
  }, [expenses, month]);
  useEffect(() => { setShowAllExpenses(false); }, [month]);
  useEffect(() => {
    if (!deleteDialogVisible || isClosingDeleteDialog.current) return;
    if (reducedMotion) {
      deleteDialogProgress.setValue(1);
      return;
    }
    const animation = Animated.timing(deleteDialogProgress, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [deleteDialogProgress, deleteDialogVisible, reducedMotion]);

  const confirmDelete = useCallback((expense: Expense) => {
    isClosingDeleteDialog.current = false;
    deleteDialogProgress.stopAnimation();
    deleteDialogProgress.setValue(0);
    setExpenseToDelete(expense);
    setDeleteDialogVisible(true);
  }, [deleteDialogProgress]);

  const closeDeleteDialog = useCallback(() => {
    if (!deleteDialogVisible || isClosingDeleteDialog.current) return;
    isClosingDeleteDialog.current = true;
    deleteDialogProgress.stopAnimation();
    const finishClose = () => {
      isClosingDeleteDialog.current = false;
      setDeleteDialogVisible(false);
      setExpenseToDelete(null);
    };
    if (reducedMotion) {
      finishClose();
      return;
    }
    Animated.timing(deleteDialogProgress, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) finishClose();
    });
  }, [deleteDialogProgress, deleteDialogVisible, reducedMotion]);

  const deleteConfirmedExpense = useCallback(() => {
    if (!expenseToDelete || isClosingDeleteDialog.current) return;
    const id = expenseToDelete._id;
    closeDeleteDialog();
    void expenseActions.remove(id, month).catch((reason) => setActionError(getErrorMessage(reason)));
  }, [closeDeleteDialog, expenseActions, expenseToDelete, month]);

  const recentItems = useMemo<RecentListItem[]>(() => {
    const recentExpenses = (showAllExpenses ? expenses : expenses.slice(0, 10))
      .map((expense): RecentListItem => ({ type: 'expense', expense }));
    const pendingReviews = reviewItems
      .filter((item) => item.date.slice(0, 7) === month)
      .map((item): RecentListItem => ({ type: 'sms-review', item }));
    return [...recentExpenses, ...pendingReviews].sort((left, right) => {
      const leftDate = left.type === 'expense' ? left.expense.date : left.item.date;
      const rightDate = right.type === 'expense' ? right.expense.date : right.item.date;
      return rightDate.localeCompare(leftDate);
    });
  }, [expenses, month, reviewItems, showAllExpenses]);
  const confirmSmsExpense = useCallback(async (item: ReviewTransaction, values?: ReviewValues) => {
    const amount = Number(values?.amount ?? item.amount);
    const title = (values?.title ?? item.title).trim();
    const date = values?.date ?? item.date;
    const category = values?.category ?? 'Miscellaneous';
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    if (title.length < 3 || title.length > 100 || !Number.isFinite(amount) || amount <= 0 || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !(EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
      setReviewError('Enter a title, a positive amount, and a valid date.');
      return;
    }
    setReviewBusyId(item.fingerprint);
    setReviewError('');
    try {
      const input: ExpenseInput = { title, amount, date, category, source: 'mobile_sms' };
      await expenseActions.save(input, undefined, `sms-${item.mutationId}`);
      await removeSmsReviewItem(item.fingerprint);
      setReviewItems((current) => current.filter((entry) => entry.fingerprint !== item.fingerprint));
      setEditingReviewItem((current) => current?.fingerprint === item.fingerprint ? null : current);
    } catch (reason) {
      setReviewError(getErrorMessage(reason));
    } finally {
      setReviewBusyId('');
    }
  }, [expenseActions]);

  const dismissSmsExpense = useCallback(async (item: ReviewTransaction) => {
    setReviewBusyId(item.fingerprint);
    setReviewError('');
    try {
      await removeSmsReviewItem(item.fingerprint);
      setReviewItems((current) => current.filter((entry) => entry.fingerprint !== item.fingerprint));
      setEditingReviewItem((current) => current?.fingerprint === item.fingerprint ? null : current);
    } catch (reason) {
      setReviewError(getErrorMessage(reason));
    } finally {
      setReviewBusyId('');
    }
  }, []);

  const confirmDismissSmsExpense = useCallback((item: ReviewTransaction) => {
    Alert.alert('Remove detected transaction?', `“${item.title}” will be dismissed without saving.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void dismissSmsExpense(item); } },
    ]);
  }, [dismissSmsExpense]);

  const editExpense = useCallback((expense: Expense) => {
    router.push({
      pathname: '/expense-form',
      params: {
        id: expense._id,
        title: expense.title,
        amount: String(expense.amount),
        description: expense.description ?? '',
        category: expense.category ?? 'Miscellaneous',
        date: expense.date.slice(0, 10),
      },
    });
  }, []);

  const renderRecentItem = useCallback(({ item }: { item: RecentListItem }) => {
    if (item.type === 'sms-review') {
      return (
        <PendingSmsRow
          item={item.item}
          colors={colors}
          busy={reviewBusyId === item.item.fingerprint}
          onConfirm={confirmSmsExpense}
          onEdit={setEditingReviewItem}
          onSwipeDismiss={confirmDismissSmsExpense}
        />
      );
    }
    return (
      <SwipeableExpenseRow
        expense={item.expense}
        colors={colors}
        onEdit={editExpense}
        onDelete={confirmDelete}
      />
    );
  }, [colors, confirmDelete, confirmDismissSmsExpense, confirmSmsExpense, editExpense, reviewBusyId]);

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
  const error = actionError || (queryError ? getErrorMessage(queryError) : '');

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.screen}>
      <FlatList
        data={recentItems}
        keyExtractor={(entry) => entry.type === 'expense' ? `expense-${entry.expense._id}` : `sms-${entry.item.fingerprint}`}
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
                  <AnimatedProgressBar
                    value={budgetLimit > 0 ? total / budgetLimit : 0}
                    trackColor={colors.subtle}
                    fillColor={colors.primary}
                    height={7}
                    accessibilityLabel="Monthly spending against budget"
                  />
                  <View style={styles.budgetMeta}><Text style={[styles.summaryCount, styles.budgetMetaText, { color: colors.secondaryText }]}>{formatCurrency(Math.max(budgetLimit - total, 0), 0)} remaining</Text><Text style={[styles.summaryCount, styles.budgetMetaText, { color: colors.secondaryText }]}>Budget: {formatCurrency(budgetLimit, 0)}</Text></View>
                </> : null}
              </View>
            )}
            {reviewError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{reviewError}</Text> : null}
            {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => { void syncOutbox().then(() => load(true)); }} style={[styles.syncBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.offline, { color: colors.text }]}>{pendingCount} change{pendingCount === 1 ? '' : 's'} waiting to sync · Tap to retry</Text></Pressable> : null}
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
        renderItem={renderRecentItem}
      />
      <Modal
        visible={editingReviewItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingReviewItem(null)}
      >
        <View style={styles.reviewModalBackdrop}>
          <View style={[styles.reviewModal, { backgroundColor: colors.background }]}>
            <View style={styles.reviewModalHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Review transaction</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close transaction editor" onPress={() => setEditingReviewItem(null)} style={styles.reviewModalClose}>
                <X size={20} color={colors.secondaryText} />
              </Pressable>
            </View>
            {reviewError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{reviewError}</Text> : null}
            {editingReviewItem ? <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
              <ReviewTransactionCard
                item={editingReviewItem}
                busy={reviewBusyId === editingReviewItem.fingerprint}
                onConfirm={(values) => confirmSmsExpense(editingReviewItem, values)}
                onDismiss={() => dismissSmsExpense(editingReviewItem)}
                onActionError={(reason) => setReviewError(getErrorMessage(reason))}
              />
            </ScrollView> : null}
          </View>
        </View>
      </Modal>
      <Modal
        visible={deleteDialogVisible}
        transparent
        animationType="none"
        onRequestClose={closeDeleteDialog}
      >
        <Animated.View style={[styles.deleteModalBackdrop, { opacity: deleteDialogProgress }]}>
          <Animated.View style={[styles.deleteModal, { backgroundColor: colors.surface, borderColor: colors.border, transform: [{ scale: deleteDialogProgress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
            <View style={[styles.deleteIconWrap, { backgroundColor: colors.errorSurface }]}>
              <Trash2 size={25} color={colors.error} strokeWidth={2.2} />
            </View>
            <Text style={[styles.deleteTitle, { color: colors.text }]}>Are you sure you want to delete it?</Text>
            <View style={styles.deleteActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Yes, I'm sure. Delete expense"
                onPress={deleteConfirmedExpense}
                style={({ pressed }) => [styles.deleteConfirmButton, { backgroundColor: colors.error, opacity: pressed ? 0.84 : 1 }]}
              >
                <Text style={[styles.deleteButtonLabel, { color: colors.background }]}>Yes, I'm sure</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="No, cancel"
                onPress={closeDeleteDialog}
                style={({ pressed }) => [styles.deleteCancelButton, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.78 : 1 }]}
              >
                <Text style={[styles.deleteButtonLabel, { color: colors.secondaryText }]}>No, cancel</Text>
              </Pressable>
            </View>
          </Animated.View>
        </Animated.View>
      </Modal>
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
  summary: { padding: 16, borderRadius: radii.card, borderWidth: 1, gap: 12 }, summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, summaryAmount: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 }, summaryCount: { fontSize: 12, lineHeight: 18, overflow: 'hidden', borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 }, budgetMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, budgetMetaText: { paddingHorizontal: 0, paddingVertical: 0 },
  reviewModalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', padding: 16 }, reviewModal: { width: '100%', maxWidth: 520, maxHeight: '88%', alignSelf: 'center', borderRadius: radii.card, padding: 16, gap: 12 }, reviewModalHeader: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, reviewModalClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  deleteModalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', padding: 20 }, deleteModal: { width: '100%', maxWidth: 440, alignSelf: 'center', borderWidth: 1, borderRadius: 24, paddingHorizontal: 24, paddingVertical: 28, alignItems: 'center', gap: 18, elevation: 12, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }, deleteIconWrap: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, deleteTitle: { width: '100%', fontSize: 17, lineHeight: 25, fontWeight: '500', textAlign: 'center' }, deleteActions: { width: '100%', flexDirection: 'row', gap: 12, marginTop: 2 }, deleteConfirmButton: { flex: 1, minHeight: 50, paddingHorizontal: 10, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center' }, deleteCancelButton: { flex: 1, minHeight: 50, paddingHorizontal: 10, borderWidth: 1, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center' }, deleteButtonLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  expenseSkeletonList: { gap: 0 }, expenseSkeletonRow: { minHeight: 70, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }, expenseSkeletonIcon: { width: 42, height: 42, borderRadius: radii.full }, expenseSkeletonDetails: { flex: 1, gap: 7 },
  error: { fontSize: 14, lineHeight: 20 }, sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' }, sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 4 }, seeAll: { fontSize: 13, fontWeight: '700' },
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
  'Personal Care': User,
  Electronics: Laptop,
  Clothing: Shirt,
  Entertainment: Clapperboard,
  Education: GraduationCap,
  Travel: Plane,
  Miscellaneous: WalletMinimal,
} as const;

const SwipeableExpenseRow = memo(function SwipeableExpenseRow({ expense, colors, onEdit, onDelete }: { expense: Expense; colors: ReturnType<typeof useAppColors>; onEdit: (expense: Expense) => void; onDelete: (expense: Expense) => void }) {
  const translateX = useRef(new Animated.Value(0)).current;
  const handleEdit = useCallback(() => onEdit(expense), [expense, onEdit]);
  const handleDelete = useCallback(() => onDelete(expense), [expense, onDelete]);
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderMove: (_, gesture) => translateX.setValue(Math.max(-120, Math.min(120, gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      const action = gesture.dx <= -80 ? handleEdit : gesture.dx >= 80 ? handleDelete : null;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
      action?.();
    },
    onPanResponderTerminate: () => Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
  }), [handleDelete, handleEdit, translateX]);
  const CategoryIcon = categoryIcons[expense.category as keyof typeof categoryIcons] ?? Receipt;
  return (
    <View style={[styles.swipeRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${expense.title}`} onPress={handleEdit} style={[styles.swipeAction, styles.swipeEdit, { backgroundColor: colors.primary }]}><Pencil size={19} color={colors.onPrimary} strokeWidth={2.1} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${expense.title}`} onPress={handleDelete} style={[styles.swipeAction, styles.swipeDelete, { backgroundColor: colors.error }]}><Trash2 size={19} color={colors.background} strokeWidth={2.1} /></Pressable>
      <Animated.View {...panResponder.panHandlers} style={[styles.expenseCard, styles.swipeForeground, { transform: [{ translateX }], backgroundColor: colors.background }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${expense.title}`} accessibilityHint="Swipe left to reveal edit or right to reveal delete" onPress={handleEdit} style={styles.expenseMain}>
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

const PendingSmsRow = memo(function PendingSmsRow({ item, colors, busy, onConfirm, onEdit, onSwipeDismiss }: {
  item: ReviewTransaction;
  colors: ReturnType<typeof useAppColors>;
  busy: boolean;
  onConfirm: (item: ReviewTransaction) => void;
  onEdit: (item: ReviewTransaction) => void;
  onSwipeDismiss: (item: ReviewTransaction) => void;
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const handleConfirm = useCallback(() => onConfirm(item), [item, onConfirm]);
  const handleEdit = useCallback(() => onEdit(item), [item, onEdit]);
  const handleSwipeDismiss = useCallback(() => onSwipeDismiss(item), [item, onSwipeDismiss]);
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => !busy && Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderMove: (_, gesture) => translateX.setValue(Math.max(-120, Math.min(120, gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      const action = gesture.dx <= -80 ? handleConfirm : gesture.dx >= 80 ? handleSwipeDismiss : null;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
      action?.();
    },
    onPanResponderTerminate: () => Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
  }), [busy, handleConfirm, handleSwipeDismiss, translateX]);

  return (
    <View style={[styles.swipeRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Add ${item.title} to expenses`} disabled={busy} onPress={handleConfirm} style={[styles.swipeAction, styles.swipeEdit, { backgroundColor: colors.primary, opacity: busy ? 0.5 : 1 }]}>
        <Check size={19} color={colors.onPrimary} strokeWidth={2.4} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title}`} disabled={busy} onPress={handleSwipeDismiss} style={[styles.swipeAction, styles.swipeDelete, { backgroundColor: colors.error, opacity: busy ? 0.5 : 1 }]}>
        <Trash2 size={19} color={colors.background} strokeWidth={2.1} />
      </Pressable>
      <Animated.View {...panResponder.panHandlers} style={[styles.expenseCard, styles.swipeForeground, { transform: [{ translateX }], backgroundColor: colors.background }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Review ${item.title}`}
          accessibilityHint="Opens the detected transaction details for editing"
          onPress={handleEdit}
          style={styles.expenseMain}
        >
          <View style={[styles.categoryIcon, { backgroundColor: colors.successSurface }]}>
            <MessageSquare size={19} color={colors.primary} strokeWidth={1.8} />
          </View>
          <View style={styles.expenseDetails}>
            <Text numberOfLines={1} style={[styles.expenseTitle, { color: colors.text }]}>{item.title}</Text>
            <Text numberOfLines={1} style={[styles.meta, { color: colors.secondaryText }]}>SMS · {formatExpenseDate(item.date)}</Text>
          </View>
          <Text style={[styles.amount, { color: colors.text }]}>{formatCurrency(item.amount, 0)}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
});
