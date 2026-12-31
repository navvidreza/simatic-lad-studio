import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { apiUrl, APP_VERSION_CODE_STORAGE_KEY } from '../config';

// Bundled release identity. The native package version is read at runtime and
// wins over these constants; they are only a fallback for web/preview and for
// the brief moment before the native App plugin answers. Bump all three
// places on every Android release: here, android/app/build.gradle and
// .github/workflows/android-build.yml.
export const ANDROID_CURRENT_VERSION_CODE = 69;
export const ANDROID_CURRENT_VERSION_NAME = '1.5.2';

export interface AndroidLatestRelease {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  sha256?: string;
  fileSize?: number;
  minSupportedVersionCode?: number;
  mandatory?: boolean;
  notesFa?: string;
  notesEn?: string;
}

export interface InstalledAppVersion {
  versionCode: number;
  versionName: string;
}

export interface AndroidUpdateProgress {
  bytes: number;
  totalBytes: number;
  percent: number;
}

export interface AndroidUpdateResult {
  status: 'installer-opened' | 'permission-required' | string;
  downloaded?: boolean;
}

interface AppUpdaterPlugin {
  downloadAndInstall(options: {
    url: string;
    sha256?: string;
    expectedVersionCode: number;
  }): Promise<AndroidUpdateResult>;
  installDownloaded(): Promise<AndroidUpdateResult>;
  canInstall(): Promise<{ canInstall: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: AndroidUpdateProgress) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function getInstalledAppVersion(): Promise<InstalledAppVersion> {
  const fallback: InstalledAppVersion = {
    versionCode: ANDROID_CURRENT_VERSION_CODE,
    versionName: ANDROID_CURRENT_VERSION_NAME,
  };
  if (!isAndroidNative()) return fallback;
  try {
    const info = await CapacitorApp.getInfo();
    const versionCode = Number.parseInt(info.build, 10);
    const installed: InstalledAppVersion = {
      versionCode: Number.isFinite(versionCode) && versionCode > 0 ? versionCode : fallback.versionCode,
      versionName: info.version || fallback.versionName,
    };
    try {
      window.localStorage.setItem(APP_VERSION_CODE_STORAGE_KEY, String(installed.versionCode));
    } catch {
      /* storage unavailable: API header falls back to the bundled version */
    }
    return installed;
  } catch {
    return fallback;
  }
}

function isTrustedApkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'varaholding.ir' || url.hostname === 'www.varaholding.ir') &&
      url.pathname.toLowerCase().endsWith('.apk')
    );
  } catch {
    return false;
  }
}

export async function fetchLatestAndroidRelease(): Promise<AndroidLatestRelease | null> {
  const res = await fetch(apiUrl('/api/app/android/latest'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as Partial<AndroidLatestRelease> | null;
  if (
    !data ||
    typeof data.versionCode !== 'number' ||
    !Number.isInteger(data.versionCode) ||
    data.versionCode <= 0 ||
    typeof data.versionName !== 'string' ||
    typeof data.apkUrl !== 'string' ||
    !isTrustedApkUrl(data.apkUrl)
  ) {
    return null;
  }
  return {
    versionCode: data.versionCode,
    versionName: data.versionName,
    apkUrl: data.apkUrl,
    sha256:
      typeof data.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(data.sha256)
        ? data.sha256.toLowerCase()
        : undefined,
    fileSize:
      typeof data.fileSize === 'number' && Number.isFinite(data.fileSize) && data.fileSize > 0
        ? data.fileSize
        : undefined,
    minSupportedVersionCode:
      typeof data.minSupportedVersionCode === 'number' &&
      Number.isInteger(data.minSupportedVersionCode) &&
      data.minSupportedVersionCode > 0
        ? data.minSupportedVersionCode
        : undefined,
    mandatory: typeof data.mandatory === 'boolean' ? data.mandatory : undefined,
    notesFa: typeof data.notesFa === 'string' ? data.notesFa : undefined,
    notesEn: typeof data.notesEn === 'string' ? data.notesEn : undefined,
  };
}

export function isAndroidUpdateRequired(
  installed: InstalledAppVersion,
  release: AndroidLatestRelease
): boolean {
  if (release.versionCode <= installed.versionCode) return false;
  if (
    release.minSupportedVersionCode !== undefined &&
    installed.versionCode < release.minSupportedVersionCode
  ) {
    return true;
  }
  // Navid's rule: not being on the latest published version blocks activity.
  // A release may explicitly opt out with mandatory:false for a purely
  // optional update; absence of the field means mandatory.
  return release.mandatory !== false;
}

export async function downloadAndInstallAndroidUpdate(
  release: AndroidLatestRelease,
  onProgress: (progress: AndroidUpdateProgress) => void
): Promise<AndroidUpdateResult> {
  if (!isAndroidNative()) {
    openAndroidApk(release.apkUrl);
    return { status: 'installer-opened', downloaded: false };
  }
  const listener = await AppUpdater.addListener('downloadProgress', onProgress);
  try {
    return await AppUpdater.downloadAndInstall({
      url: release.apkUrl,
      sha256: release.sha256,
      expectedVersionCode: release.versionCode,
    });
  } finally {
    await listener.remove().catch(() => undefined);
  }
}

export async function installDownloadedAndroidUpdate(): Promise<AndroidUpdateResult> {
  return AppUpdater.installDownloaded();
}

export function openAndroidApk(apkUrl: string): void {
  const opened = window.open(apkUrl, '_system');
  if (!opened) window.location.href = apkUrl;
}
