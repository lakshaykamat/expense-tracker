import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '@/components/AppText';

import { AppButton } from '@/components/AppButton';
import { EXPENSE_CATEGORIES } from '@/features/expenses/types';
import type { ReviewTransaction } from '@/features/detection/store';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export interface ReviewValues {
  title: string;
  amount: string;
  date: string;
  category: string;
}

interface Props {
  item: ReviewTransaction;
  busy: boolean;
  onConfirm(values: ReviewValues): Promise<void>;
  onDismiss(): Promise<void>;
  onActionError(reason: unknown): void;
}

export function ReviewTransactionCard({ item, busy, onConfirm, onDismiss, onActionError }: Props) {
  const colors = useAppColors();
  const [title, setTitle] = useState(item.title);
  const [amount, setAmount] = useState(String(item.amount));
  const [date, setDate] = useState(item.date);
  const [category, setCategory] = useState('Miscellaneous');

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.amountHeading, { color: colors.text }]}>{currency.format(Number(amount) || 0)}</Text>
      <Text style={[styles.body, { color: colors.secondaryText }]}>Detected with {Math.round(item.confidence * 100)}% confidence. Check details before saving.</Text>
      <Field label="Title" value={title} onChangeText={setTitle} />
      <Field label="Amount (INR)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
      <Text style={[styles.label, { color: colors.text }]}>Category</Text>
      <View style={styles.categories}>
        {EXPENSE_CATEGORIES.map((value) => {
          const selected = category === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`${value} category`}
              accessibilityState={{ selected }}
              onPress={() => setCategory(value)}
              style={[styles.category, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary : 'transparent' }]}
            >
              <Text style={{ color: selected ? colors.onPrimary : colors.text, fontSize: 12 }}>{value}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.body, { color: colors.secondaryText }]}>Sender: {item.sender} · message text is not retained.</Text>
      <AppButton label={busy ? 'Saving…' : 'Confirm expense'} disabled={busy} onPress={() => void onConfirm({ title, amount, date, category })} />
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void onDismiss().catch(onActionError); }} style={styles.reviewAction}>
          <Text style={[styles.actionText, { color: colors.secondaryText }]}>Dismiss</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; keyboardType?: 'default' | 'decimal-pad' }) {
  const colors = useAppColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        keyboardType={props.keyboardType}
        autoCapitalize="sentences"
        style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radii.card, padding: 16, gap: 12 },
  body: { fontSize: 14, lineHeight: 21 },
  amountHeading: { fontSize: 22, fontWeight: '700' },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: radii.control, paddingHorizontal: 12, fontSize: 16, fontFamily: 'Inter' },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  category: { minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderRadius: radii.full },
  actions: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, alignItems: 'center' },
  reviewAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  actionText: { fontSize: 14, fontWeight: '600' },
});
