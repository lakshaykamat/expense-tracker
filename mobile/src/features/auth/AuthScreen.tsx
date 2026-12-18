import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, Redirect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { FormField } from '@/components/FormField';
import { useAuth } from '@/features/auth/AuthContext';
import { getErrorMessage } from '@/lib/api/errors';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

type AuthMode = 'sign-in' | 'sign-up';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({ mode }: { mode: AuthMode }) {
  const colors = useAppColors();
  const { state, signIn, signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  if (state.status === 'signed-in') return <Redirect href="/" />;
  if (state.status === 'loading') return <Redirect href="/" />;

  const isSignUp = mode === 'sign-up';

  async function submit() {
    if (submittingRef.current) return;
    const normalizedEmail = email.trim().toLowerCase();
    const nextEmailError = emailPattern.test(normalizedEmail)
      ? ''
      : 'Enter a valid email address.';
    const nextPasswordError = password.length >= 6
      ? ''
      : 'Password must be at least 6 characters.';

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setFormError('');
    if (nextEmailError || nextPasswordError) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (isSignUp) await signUp(normalizedEmail, password);
      else await signIn(normalizedEmail, password);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.content}>
            <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
              <Text style={[styles.brandInitial, { color: colors.onPrimary }]}>₹</Text>
            </View>
            <Text style={[styles.eyebrow, { color: colors.accent }]}>EXPENSE TRACKER</Text>
            <Text style={[styles.title, { color: colors.text }]}>
              {isSignUp ? 'Start with a clear view.' : 'Welcome back.'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.secondaryText }]}>
              {isSignUp
                ? 'Create an account to keep your spending organized.'
                : 'Sign in to continue to your account.'}
            </Text>

            <View style={[styles.form, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {formError ? (
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={[styles.formError, { color: colors.error, backgroundColor: colors.errorSurface }]}
                >
                  {formError}
                </Text>
              ) : null}

              <FormField
                label="Email address"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  if (emailError) setEmailError('');
                }}
                error={emailError}
                placeholder="you@example.com"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                returnKeyType="next"
                maxLength={254}
              />

              <FormField
                label="Password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  if (passwordError) setPasswordError('');
                }}
                error={passwordError}
                placeholder={isSignUp ? 'At least 6 characters' : 'Enter your password'}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={() => void submit()}
              />

              <AppButton
                label={isSignUp ? 'Create account' : 'Sign in'}
                onPress={() => void submit()}
                loading={submitting}
                disabled={submitting}
              />
            </View>

            <View style={styles.switchPrompt}>
              <Text style={[styles.switchText, { color: colors.secondaryText }]}>
                {isSignUp ? 'Already have an account?' : 'New to Expense Tracker?'}
              </Text>
              <Link href={isSignUp ? '/sign-in' : '/sign-up'} asChild>
                <Pressable accessibilityRole="link" hitSlop={8}>
                  <Text style={[styles.link, { color: colors.primary }]}>
                    {isSignUp ? 'Sign in' : 'Create account'}
                  </Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  brandMark: { width: 48, height: 48, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  brandInitial: { fontSize: 26, lineHeight: 32, fontWeight: '700' },
  eyebrow: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 1.1, marginBottom: 10 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 16, lineHeight: 24, marginTop: 8, marginBottom: 28 },
  form: { borderWidth: 1, borderRadius: radii.card, padding: 20, gap: 20 },
  formError: { fontSize: 14, lineHeight: 20, padding: 12, borderRadius: radii.subtle, overflow: 'hidden' },
  switchPrompt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24, flexWrap: 'wrap' },
  switchText: { fontSize: 14, lineHeight: 20 },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
});
