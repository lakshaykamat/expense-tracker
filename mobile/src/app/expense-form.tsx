import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronDown, ChevronLeft, ChevronUp } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { FormField } from '@/components/FormField';
import { LoadingScreen } from '@/components/LoadingScreen';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { useAuth } from '@/features/auth/AuthContext';
import { EXPENSE_CATEGORIES, type ExpenseInput } from '@/features/expenses/types';
import { useExpense, useExpenseActions } from '@/features/expenses/hooks';
import { getErrorMessage } from '@/lib/api/errors';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

function dateOnly(value?: string) {
  return value ? value.slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export default function ExpenseFormScreen() {
  const colors = useAppColors();
  const { state } = useAuth();
  const accountId = state.status === 'signed-in' ? state.user.id : null;
  const { id, title: initialTitle, amount: initialAmount, description: initialDescription, category: initialCategory, date: initialDate } = useLocalSearchParams<{
    id?: string;
    title?: string;
    amount?: string;
    description?: string;
    category?: string;
    date?: string;
  }>();
  const [title, setTitle] = useState(initialTitle ?? '');
  const [amount, setAmount] = useState(initialAmount ?? '');
  const [description, setDescription] = useState(initialDescription ?? '');
  const [category, setCategory] = useState<string>(initialCategory ?? EXPENSE_CATEGORIES[0]);
  const [date, setDate] = useState(dateOnly(initialDate));
  const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const expenseQuery = useExpense(accountId, id ?? null);
  const expenseActions = useExpenseActions(accountId ?? '');
  const loading = Boolean(id && !initialTitle && expenseQuery.isLoading);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    if (initialTitle) {
      setTitle(initialTitle);
      setAmount(initialAmount ?? '');
      setDescription(initialDescription ?? '');
      setCategory(initialCategory ?? EXPENSE_CATEGORIES[0]);
      setDate(dateOnly(initialDate));
      return;
    }
    const expense = expenseQuery.data;
    if (expense) {
      setTitle(expense.title);
      setAmount(String(expense.amount));
      setDescription(expense.description ?? '');
      setCategory(expense.category ?? EXPENSE_CATEGORIES[0]);
      setDate(dateOnly(expense.date));
    } else if (expenseQuery.error) {
      setError(getErrorMessage(expenseQuery.error));
    }
  }, [id, initialAmount, initialCategory, initialDate, initialDescription, initialTitle, expenseQuery.data, expenseQuery.error]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;
  if (loading) return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <SkeletonBlock style={{ width: 92, height: 18 }} />
        <SkeletonBlock style={{ width: '100%', height: 300, borderRadius: radii.card }} />
      </View>
    </SafeAreaView>
  );

  async function submit() {
    const normalizedTitle = title.trim();
    const numericAmount = Number(amount);
    const dateIsValid = isValidDateOnly(date);
    if (normalizedTitle.length < 3 || normalizedTitle.length > 100) {
      setError('Title must be between 3 and 100 characters.'); return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than ₹0.'); return;
    }
    if (description.trim().length > 500) { setError('Description must be 500 characters or fewer.'); return; }
    if (!dateIsValid) { setAdvancedExpanded(true); setError('Enter a date in YYYY-MM-DD format.'); return; }

    const input: ExpenseInput = {
      title: normalizedTitle,
      amount: numericAmount,
      category,
      date,
      ...(description.trim() ? { description: description.trim() } : {}),
    };
    setSaving(true); setError('');
    try {
      await expenseActions.save(input, id);
      router.back();
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally { setSaving(false); }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to expenses" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.72 : 1 }]}>
            <ChevronLeft size={21} color={colors.text} strokeWidth={2} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{id ? 'Edit expense' : 'Add expense'}</Text>
          </View>
        </View>
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Expense details</Text>
        <FormField label="Amount (₹) *" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" style={styles.amountInput} />
        <FormField label="Merchant or title *" value={title} onChangeText={setTitle} placeholder="e.g. Groceries" maxLength={100} />
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text }]}>Category</Text>
          <View style={styles.categories}>
            {EXPENSE_CATEGORIES.map((item) => {
              const selected = item === category;
              return (
                <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${item} category`} accessibilityState={{ selected }} onPress={() => setCategory(item)} style={[styles.chip, { backgroundColor: selected ? colors.primary : colors.surface, borderColor: selected ? colors.primary : colors.border }]}>
                  <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.text }]}>{item}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[styles.advanced, { borderTopColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Advanced options"
            accessibilityHint="Show or hide the expense date and description fields."
            accessibilityState={{ expanded: advancedExpanded }}
            onPress={() => setAdvancedExpanded((expanded) => !expanded)}
            style={({ pressed }) => [styles.advancedToggle, { opacity: pressed ? 0.72 : 1 }]}
          >
            <View style={styles.advancedCopy}>
              <Text style={[styles.advancedTitle, { color: colors.text }]}>Advanced options</Text>
              <Text style={[styles.advancedHint, { color: colors.secondaryText }]}>Date and description</Text>
            </View>
            {advancedExpanded ? <ChevronUp size={20} color={colors.secondaryText} /> : <ChevronDown size={20} color={colors.secondaryText} />}
          </Pressable>
          {advancedExpanded ? (
            <View style={[styles.advancedFields, { borderTopColor: colors.border }]}>
              <FormField label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-01-31" maxLength={10} />
              <FormField label="Description (optional)" value={description} onChangeText={setDescription} placeholder="Add a note" multiline maxLength={500} style={styles.multiline} />
            </View>
          ) : null}
        </View>
        <AppButton label={id ? 'Save changes' : 'Add expense'} loading={saving} onPress={() => void submit()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, content: { padding: 22, paddingBottom: 36, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 2 }, backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radii.control }, headerCopy: { flex: 1, gap: 2 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700' }, sectionTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600', marginTop: 2 }, amountInput: { minHeight: 70, fontSize: 30, fontWeight: '700', textAlign: 'center', borderRadius: radii.control }, error: { fontSize: 14, lineHeight: 20 },
  fieldGroup: { gap: 10 }, label: { fontSize: 14, lineHeight: 20, fontWeight: '600' }, categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, borderWidth: 1, borderRadius: radii.full, paddingHorizontal: 14, justifyContent: 'center' }, chipText: { fontSize: 14, fontWeight: '600' }, multiline: { minHeight: 90, textAlignVertical: 'top' },
  advanced: { borderTopWidth: StyleSheet.hairlineWidth }, advancedToggle: { minHeight: 64, paddingHorizontal: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, advancedCopy: { gap: 2 }, advancedTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600' }, advancedHint: { fontSize: 13, lineHeight: 18 }, advancedFields: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 18 },
});
