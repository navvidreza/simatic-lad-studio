import { Capacitor } from '@capacitor/core';
import { apiUrl } from '../config';

// Bump on every Android release. The Android workflow sets versionCode from
// the GitHub Actions run number; the next run is expected to be 68.
export const ANDROID_CURRENT_VERSION_CODE = 68;
export const ANDROID_CURRENT_VERSION_NAME = '1.5.1';

export interface AndroidLatestRelease {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  notesFa?: string;
  notesEn?: string;
}

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function fetchLatestAndroidRelease(): Promise<AndroidLatestRelease | null> {
  const res = await fetch(apiUrl('/api/app/android/latest'), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as Partial<AndroidLatestRelease> | null;
  if (
    !data ||
    typeof data.versionCode !== 'number' ||
    typeof data.versionName !== 'string' ||
    typeof data.apkUrl !== 'string' ||
    !data.apkUrl.startsWith('https://')
  ) {
    return null;
  }
  return data as AndroidLatestRelease;
}

export function openAndroidApk(apkUrl: string): void {
  const opened = window.open(apkUrl, '_system');
  if (!opened) window.location.href = apkUrl;
}
