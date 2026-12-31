import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import {
  ANDROID_CURRENT_VERSION_CODE,
  AndroidLatestRelease,
  fetchLatestAndroidRelease,
  isAndroidNative,
  openAndroidApk,
} from '../engine/appVersion';

export const AndroidUpdateBanner: React.FC = () => {
  const { lang, t } = useI18n();
  const [latest, setLatest] = useState<AndroidLatestRelease | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isAndroidNative()) return;
    let cancelled = false;
    void fetchLatestAndroidRelease()
      .then((release) => {
        if (!cancelled && release && release.versionCode > ANDROID_CURRENT_VERSION_CODE) {
          setLatest(release);
        }
      })
      .catch(() => {
        /* offline or endpoint unavailable: stay silent */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!latest || dismissed) return null;

  const notes = lang === 'fa' ? latest.notesFa : latest.notesEn;

  return (
    <div
      role="status"
      className="fixed inset-x-3 top-3 z-50 flex items-center gap-2 rounded-2xl border border-[#3D4C5E] bg-[#1E2733] p-2.5 shadow-2xl"
    >
      <div className="min-w-0 flex-1 px-1 text-[13px] font-bold text-white">
        {t('update.androidTitle', { version: latest.versionName })}
      </div>
      <button
        type="button"
        onClick={() => openAndroidApk(latest.apkUrl)}
        className="flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#2F6FED] px-4 text-[13px] font-bold text-white hover:bg-[#2A63D6]"
      >
        <Download className="h-4 w-4" />
        {t('update.androidBtn')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={t('update.dismiss')}
        className="flex min-h-[36px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#A7B0BC] hover:bg-[#2B3644] hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
