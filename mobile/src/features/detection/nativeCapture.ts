import { Platform } from 'react-native';

interface NativeSmsCandidate {
  fingerprint: string;
  sender: string;
  amount: number;
  title: string;
  date: string;
  receivedAt: number;
  confidence: number;
}

interface NativeSmsCapture {
  setCaptureEnabled(enabled: boolean): Promise<void>;
  isDailySummaryEnabled(): Promise<boolean>;
  setDailySummaryEnabled(enabled: boolean): Promise<void>;
  updateDailySummary(date: string, amount: number): Promise<void>;
  takePendingCandidates(): Promise<NativeSmsCandidate[]>;
  acknowledgeCandidates(fingerprints: string[]): Promise<void>;
  clearPendingCandidates(): Promise<void>;
}

let nativeCapture: NativeSmsCapture | null | undefined;

function getNativeCapture(): NativeSmsCapture | null {
  if (Platform.OS !== 'android') return null;
  if (nativeCapture !== undefined) return nativeCapture;
  try {
    const { requireNativeModule } = require('expo-modules-core') as { requireNativeModule: <T>(name: string) => T };
    nativeCapture = requireNativeModule<NativeSmsCapture>('SmsCaptureNative');
  } catch {
    nativeCapture = null;
  }
  return nativeCapture;
}

export function isNativeSmsCaptureAvailable(): boolean {
  return getNativeCapture() !== null;
}

export function isDailySummarySupported(): boolean {
  const capture = getNativeCapture();
  return capture !== null
    && typeof capture.isDailySummaryEnabled === 'function'
    && typeof capture.setDailySummaryEnabled === 'function'
    && typeof capture.updateDailySummary === 'function';
}

export async function setNativeCaptureEnabled(enabled: boolean): Promise<void> {
  await getNativeCapture()?.setCaptureEnabled(enabled);
}

export async function isDailySummaryEnabled(): Promise<boolean> {
  const capture = getNativeCapture();
  if (typeof capture?.isDailySummaryEnabled !== 'function') return false;
  return capture.isDailySummaryEnabled();
}

export async function setDailySummaryEnabled(enabled: boolean): Promise<void> {
  const capture = getNativeCapture();
  if (typeof capture?.setDailySummaryEnabled === 'function') {
    await capture.setDailySummaryEnabled(enabled);
  }
}

export async function updateDailySummary(date: string, amount: number): Promise<void> {
  const capture = getNativeCapture();
  if (typeof capture?.updateDailySummary === 'function') {
    await capture.updateDailySummary(date, amount);
  }
}

export async function takeNativeSmsCandidates(): Promise<NativeSmsCandidate[]> {
  return (await getNativeCapture()?.takePendingCandidates()) ?? [];
}

export async function acknowledgeNativeSmsCandidates(fingerprints: string[]): Promise<void> {
  await getNativeCapture()?.acknowledgeCandidates(fingerprints);
}

export async function clearNativeSmsCandidates(): Promise<void> {
  await getNativeCapture()?.clearPendingCandidates();
}
