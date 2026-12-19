import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { ChevronRight, Download, Trash2, Upload } from 'lucide-react-native';

import { LoadingScreen } from '@/components/LoadingScreen';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { useAuth } from '@/features/auth/AuthContext';
import { clearSmsDetectionData, isSmsCapturePaused, setSmsCapturePaused, syncNativeSmsCandidates, syncNativeSmsSettings } from '@/features/detection/store';
import { useExpenseActions } from '@/features/expenses/hooks';
import { parseExpensesCsv } from '@/features/expenses/csv';
import { isDailySummaryEnabled, isDailySummarySupported, isNativeSmsCaptureAvailable, setDailySummaryEnabled } from '@/features/detection/nativeCapture';
import { getErrorMessage } from '@/lib/api/errors';
import { apiClient } from '@/lib/api/client';
import { clearLocalData } from '@/lib/storage/cache';
import { useAppColors } from '@/theme/useAppColors';
import { radii } from '@/theme/radii';

export default function SettingsScreen() {
  const colors = useAppColors();
  const { state } = useAuth();
  const accountId = state.status === 'signed-in' ? state.user.id : null;
  const expenseActions = useExpenseActions(accountId ?? '');
  const [paused, setPaused] = useState(true);
  const [dailySummaryEnabled, setDailySummaryEnabledState] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [dataBusy, setDataBusy] = useState(false);
  const [dataMessage, setDataMessage] = useState('');
  const [dataError, setDataError] = useState('');

  const refresh = useCallback(async () => {
    try {
      await syncNativeSmsSettings();
      if (Platform.OS === 'android' && isNativeSmsCaptureAvailable()) {
        const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
        if (!granted && !(await isSmsCapturePaused())) await setSmsCapturePaused(true);
        setDailySummaryEnabledState(await isDailySummaryEnabled());
      } else {
        setDailySummaryEnabledState(false);
      }
      await syncNativeSmsCandidates();
      setPaused(await isSmsCapturePaused());
      setError('');
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;

  async function toggleDetection(enabled: boolean) {
    setUpdating(true);
    setError('');
    try {
      if (!enabled) {
        await setSmsCapturePaused(true);
        await refresh();
        return;
      }
      if (Platform.OS !== 'android' || !isNativeSmsCaptureAvailable()) {
        setError('SMS detection is only available in the Android app.');
        return;
      }

      const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS, {
        title: 'Allow transaction detection',
        message: 'Possible debits are detected on this device and shown for review. Message text is discarded.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      });
      if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
        setError('SMS permission was not granted. You can still add expenses manually.');
        return;
      }
      let notificationWarning = '';
      if (Number(Platform.Version) >= 33) {
        const notificationPermission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS, {
          title: 'Notify me about detected transactions',
          message: 'Show a notification when a new debit is ready for your review.',
          buttonPositive: 'Allow',
          buttonNegative: 'Not now',
        });
        if (notificationPermission !== PermissionsAndroid.RESULTS.GRANTED) {
          notificationWarning = 'Detection is enabled. You can review transactions from Expenses even with notifications off.';
        }
      }

      await setSmsCapturePaused(false);
      await refresh();
      if (notificationWarning) setError(notificationWarning);
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setUpdating(false);
    }
  }

  async function toggleDailySummary(enabled: boolean) {
    setUpdating(true);
    setError('');
    try {
      if (!enabled) {
        await setDailySummaryEnabled(false);
        setDailySummaryEnabledState(false);
        return;
      }
      if (Platform.OS !== 'android' || !androidAvailable || !isDailySummarySupported()) {
        setError('Daily spending notifications need an updated Android app build.');
        return;
      }
      if (Number(Platform.Version) >= 33) {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS, {
          title: 'Daily spending summary',
          message: 'Show your total spending for the day at 10 pm.',
          buttonPositive: 'Allow',
          buttonNegative: 'Not now',
        });
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          setError('Notification permission was not granted.');
          return;
        }
      }
      await setDailySummaryEnabled(true);
      setDailySummaryEnabledState(true);
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setUpdating(false);
    }
  }

  function clearDeviceData() {
    Alert.alert(
      'Clear local data?',
      'This removes cached data, pending offline changes, and SMS review data from this device. Data already synced to your account will remain available.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear local data',
          style: 'destructive',
          onPress: () => {
            setUpdating(true);
            setError('');
            void (async () => {
              try {
                await setSmsCapturePaused(true);
                await setDailySummaryEnabled(false);
                setDailySummaryEnabledState(false);
                await clearLocalData();
                await clearSmsDetectionData();
                await refresh();
              } catch (reason) {
                setError(getErrorMessage(reason));
              } finally {
                setUpdating(false);
              }
            })();
          },
        },
      ],
    );
  }

  async function exportData() {
    setDataBusy(true);
    setDataError('');
    setDataMessage('');
    let fileUri: string | null = null;
    try {
      const csv = await apiClient.exportCsv();
      if (!FileSystem.cacheDirectory) throw new Error('Temporary file storage is not available on this device.');
      fileUri = `${FileSystem.cacheDirectory}expense-tracker-export.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Export Spendra data' });
    } catch (reason) {
      setDataError(getErrorMessage(reason));
    } finally {
      if (fileUri) await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
      setDataBusy(false);
    }
  }

  async function chooseImport() {
    setDataBusy(true);
    setDataError('');
    setDataMessage('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
      if (result.canceled) return;
      const csv = await FileSystem.readAsStringAsync(result.assets[0].uri, { encoding: FileSystem.EncodingType.UTF8 });
      const expenses = parseExpensesCsv(csv);
      Alert.alert('Import expenses?', `Add ${expenses.length} expenses from this CSV? Existing records will stay as they are.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import',
          onPress: () => {
            setDataBusy(true);
            void expenseActions.importMany(expenses)
              .then(() => setDataMessage(`${expenses.length} expenses imported.`))
              .catch((reason) => setDataError(getErrorMessage(reason)))
              .finally(() => setDataBusy(false));
          },
        },
      ]);
    } catch (reason) {
      setDataError(getErrorMessage(reason));
    } finally {
      setDataBusy(false);
    }
  }

  const androidAvailable = Platform.OS === 'android' && isNativeSmsCaptureAvailable();

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>Settings</Text>

        <View>
          {loading ? (
            <View accessibilityRole="progressbar" accessibilityLabel="Loading SMS detection setting">
              <SkeletonBlock style={{ width: '100%', height: 56, borderRadius: radii.control }} />
            </View>
          ) : (
            <View style={styles.smsSetting}>
              <View style={styles.smsCopy}>
                <Text style={[styles.label, { color: colors.text }]}>SMS detection</Text>
                <Text style={[styles.detail, { color: colors.secondaryText }]}>{Platform.OS === 'android' ? 'Detect likely bank debits on this device for review.' : 'SMS detection is available on Android only.'}</Text>
              </View>
              <Switch
                accessibilityLabel="SMS transaction detection"
                accessibilityHint="Possible debits are detected on this device and shown for review."
                value={Platform.OS === 'android' && !paused}
                disabled={updating || !androidAvailable}
                onValueChange={(enabled) => { void toggleDetection(enabled); }}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.surface}
              />
            </View>
          )}
          <View style={styles.smsSetting}>
            <View style={styles.smsCopy}>
              <Text style={[styles.label, { color: colors.text }]}>Spending summary</Text>
              <Text style={[styles.detail, { color: colors.secondaryText }]}>{Platform.OS !== 'android' ? 'Daily spending notifications are available on Android only.' : !isDailySummarySupported() ? 'Update the Android app to enable daily spending notifications.' : "Get a daily notification with today's recorded spending total."}</Text>
            </View>
            <Switch
              accessibilityLabel="10 pm daily spending summary"
              accessibilityHint="Shows today's recorded spending total at 10 pm India time."
              value={dailySummaryEnabled}
              disabled={updating || !androidAvailable || !isDailySummarySupported()}
              onValueChange={(enabled) => { void toggleDailySummary(enabled); }}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border, marginTop: 16 }]} />
        </View>

        <View style={styles.dataToolsSection}>
          <Text style={[styles.label, { color: colors.text }]}>Import & export</Text>
          <Text style={[styles.detail, { color: colors.secondaryText }]}>Export expenses and budgets, or import up to 100 expenses from CSV.</Text>
          {dataError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{dataError}</Text> : null}
          {dataMessage ? <Text accessibilityRole="status" style={[styles.success, { color: colors.accent }]}>{dataMessage}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Export expenses and budgets as CSV" accessibilityState={{ disabled: dataBusy, busy: dataBusy }} disabled={dataBusy} onPress={() => void exportData()} style={({ pressed }) => [styles.dataAction, styles.dataActionDivider, { borderBottomColor: colors.border }, pressed && styles.pressed, dataBusy && styles.disabled]}>
            <Download size={19} color={colors.primary} strokeWidth={1.9} />
            <View style={styles.dataActionCopy}><Text style={[styles.label, { color: colors.text }]}>Export CSV</Text><Text style={[styles.actionDetail, { color: colors.secondaryText }]}>Expenses and budgets</Text></View>
            <ChevronRight size={18} color={colors.secondaryText} strokeWidth={1.8} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Import expenses from CSV" accessibilityState={{ disabled: dataBusy, busy: dataBusy }} disabled={dataBusy} onPress={() => void chooseImport()} style={({ pressed }) => [styles.dataAction, pressed && styles.pressed, dataBusy && styles.disabled]}>
            <Upload size={19} color={colors.primary} strokeWidth={1.9} />
            <View style={styles.dataActionCopy}><Text style={[styles.label, { color: colors.text }]}>Import CSV</Text><Text style={[styles.actionDetail, { color: colors.secondaryText }]}>Up to 100 expenses</Text></View>
            <ChevronRight size={18} color={colors.secondaryText} strokeWidth={1.8} />
          </Pressable>
        </View>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <Pressable
          accessibilityRole="button"
          disabled={loading || updating}
          onPress={clearDeviceData}
          style={({ pressed }) => [styles.clearRow, pressed && styles.pressed, (loading || updating) && styles.disabled]}
        >
          <Text style={[styles.clearText, { color: colors.error }]}>Clear local data</Text>
          <Trash2 size={17} color={colors.error} strokeWidth={1.8} />
        </Pressable>

        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, paddingTop: 12, paddingBottom: 32, gap: 16 },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  smsSetting: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  smsCopy: { flex: 1, gap: 2 },
  dataToolsSection: { gap: 8 },
  dataAction: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dataActionDivider: { borderBottomWidth: StyleSheet.hairlineWidth },
  dataActionCopy: { flex: 1, gap: 2 },
  actionDetail: { fontSize: 12, lineHeight: 17 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  detail: { fontSize: 12, lineHeight: 17 },
  divider: { height: StyleSheet.hairlineWidth },
  clearRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearText: { fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.68 },
  disabled: { opacity: 0.55 },
  error: { fontSize: 14, lineHeight: 20 },
  success: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
