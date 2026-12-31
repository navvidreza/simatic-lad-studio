import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import {
  AndroidLatestRelease,
  AndroidUpdateProgress,
  InstalledAppVersion,
  downloadAndInstallAndroidUpdate,
  fetchLatestAndroidRelease,
  getInstalledAppVersion,
  installDownloadedAndroidUpdate,
  isAndroidNative,
  isAndroidUpdateRequired,
  openAndroidApk,
} from '../engine/appVersion';

type GatePhase = 'checking' | 'allowed' | 'required';
type UpdateStatus = 'idle' | 'downloading' | 'permission' | 'installer' | 'failed';

/**
 * Mandatory Android update gate.
 *
 * On launch, on return to the foreground and when connectivity returns, the
 * installed versionCode is compared with the server's latest release. A known
 * outdated app never renders the real UI: the only path forward is updating.
 * If the check itself cannot reach the server, the app is allowed to open
 * (offline local work must not be bricked by a server outage) and the check
 * is retried on resume/online; the server separately refuses online activity
 * from outdated versions via the X-App-Version-Code header.
 */
export const AndroidUpdateGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<GatePhase>(() => (isAndroidNative() ? 'checking' : 'allowed'));
  const [installed, setInstalled] = useState<InstalledAppVersion | null>(null);
  const [latest, setLatest] = useState<AndroidLatestRelease | null>(null);
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [progress, setProgress] = useState<AndroidUpdateProgress | null>(null);
  const phaseRef = useRef<GatePhase>(phase);
  const checkingRef = useRef(false);
  const pendingInstallAfterPermissionRef = useRef(false);

  const setPhaseBoth = useCallback((next: GatePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const check = useCallback(async () => {
    if (!isAndroidNative() || checkingRef.current) return;
    checkingRef.current = true;
    try {
      const current = await getInstalledAppVersion();
      setInstalled(current);
      const release = await fetchLatestAndroidRelease();
      if (!release) {
        // Unknown is not the same as outdated: fail open, retry later.
        if (phaseRef.current !== 'required') setPhaseBoth('allowed');
        return;
      }
      setLatest(release);
      setPhaseBoth(isAndroidUpdateRequired(current, release) ? 'required' : 'allowed');
    } catch {
      if (phaseRef.current !== 'required') setPhaseBoth('allowed');
    } finally {
      checkingRef.current = false;
    }
  }, [setPhaseBoth]);

  useEffect(() => {
    void check();
    if (!isAndroidNative()) return;

    const onResume = () => {
      if (pendingInstallAfterPermissionRef.current) {
        pendingInstallAfterPermissionRef.current = false;
        void installDownloadedAndroidUpdate()
          .then((result) => {
            setStatus(result.status === 'permission-required' ? 'permission' : 'installer');
            if (result.status === 'permission-required') {
              pendingInstallAfterPermissionRef.current = true;
            }
          })
          .catch(() => setStatus('failed'));
        return;
      }
      void check();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') onResume();
    };
    const onOnline = () => void check();

    let listener: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) onResume();
    }).then((handle) => {
      listener = handle;
    });
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const interval = window.setInterval(() => void check(), 15 * 60 * 1000);
    return () => {
      void listener?.remove().catch(() => undefined);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.clearInterval(interval);
    };
  }, [check]);

  const startUpdate = useCallback(async () => {
    if (!latest || status === 'downloading') return;
    if (status === 'permission' || status === 'installer') {
      try {
        const result = await installDownloadedAndroidUpdate();
        if (result.status === 'permission-required') {
          pendingInstallAfterPermissionRef.current = true;
          setStatus('permission');
        } else {
          setStatus('installer');
        }
      } catch {
        setStatus('failed');
      }
      return;
    }
    setStatus('downloading');
    setProgress({ bytes: 0, totalBytes: latest.fileSize ?? 0, percent: 0 });
    try {
      const result = await downloadAndInstallAndroidUpdate(latest, setProgress);
      if (result.status === 'permission-required') {
        pendingInstallAfterPermissionRef.current = true;
        setStatus('permission');
      } else {
        setStatus('installer');
      }
    } catch {
      setStatus('failed');
    }
  }, [latest, status]);

  if (phase === 'allowed') return <>{children}</>;

  if (phase === 'checking') {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B0C0E] px-6 text-white">
        <div className="flex flex-col items-center gap-3 text-center">
          <RefreshCw className="h-7 w-7 animate-spin text-[#2F6FED]" />
          <p className="text-sm font-semibold">{t('update.checking')}</p>
        </div>
      </div>
    );
  }

  const notes = latest ? (lang === 'fa' ? latest.notesFa : latest.notesEn) : undefined;
  const percent = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)));
  const busy = status === 'downloading';

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#0B0C0E] px-4 py-8 text-white">
      <div className="mx-auto flex min-h-full w-full max-w-md items-center">
        <div className="w-full rounded-3xl border border-[#2B3644] bg-[#131922] p-6 shadow-2xl">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2F6FED]/15 text-[#6EA8FF]">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-extrabold">{t('update.requiredTitle')}</h1>
          <p className="mt-3 text-sm leading-7 text-[#C7D0DB]">
            {t('update.requiredDesc', {
              current: installed?.versionName ?? '—',
              latest: latest?.versionName ?? '—',
            })}
          </p>
          {notes ? (
            <p className="mt-3 rounded-2xl bg-[#1B2430] px-4 py-3 text-sm leading-7 text-[#E6EDF5]">
              {notes}
            </p>
          ) : null}

          {busy || status === 'permission' || status === 'installer' || status === 'failed' ? (
            <div className="mt-5">
              <div className="h-2.5 overflow-hidden rounded-full bg-[#263241]">
                <div
                  className="h-full rounded-full bg-[#2F6FED] transition-[width] duration-200"
                  style={{ width: `${status === 'downloading' ? percent : 100}%` }}
                />
              </div>
              <p className="mt-2 text-sm font-semibold text-[#C7D0DB]">
                {status === 'downloading'
                  ? t('update.downloading', { percent })
                  : status === 'permission'
                    ? t('update.downloadedPermission')
                    : status === 'installer'
                      ? t('update.installerOpened')
                      : t('update.downloadFailed')}
              </p>
            </div>
          ) : null}

          <button
            type="button"
            disabled={busy || !latest}
            onClick={() => void startUpdate()}
            className="mt-6 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#2F6FED] px-5 text-base font-extrabold text-white transition hover:bg-[#2A63D6] disabled:cursor-wait disabled:opacity-60"
          >
            <Download className="h-5 w-5" />
            {status === 'permission' || status === 'installer'
              ? t('update.installBtn')
              : t('update.androidBtn')}
          </button>

          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void check()}
              className="min-h-[40px] cursor-pointer rounded-full px-4 text-sm font-bold text-[#9FB3C8] transition hover:bg-[#1B2430] hover:text-white disabled:opacity-50"
            >
              {t('update.retryCheck')}
            </button>
            {latest ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => openAndroidApk(latest.apkUrl)}
                className="min-h-[40px] cursor-pointer rounded-full px-4 text-sm font-bold text-[#9FB3C8] transition hover:bg-[#1B2430] hover:text-white disabled:opacity-50"
              >
                {t('update.directDownload')}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
