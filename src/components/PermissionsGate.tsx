import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, FolderOpen, RefreshCw, Wifi, X } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { apiUrl } from '../config';
import { useI18n } from '../i18n/LanguageContext';

interface PermissionsGateProps {
  onComplete: () => void;
}

const ACCEPTED_KEY = 'simatic-permissions-accepted-v1';

export function permissionsAccepted(): boolean {
  try {
    return localStorage.getItem(ACCEPTED_KEY) === '1';
  } catch {
    return false;
  }
}

type NetStatus = 'checking' | 'online' | 'offline';
type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export const PermissionsGate: React.FC<PermissionsGateProps> = ({ onComplete }) => {
  const { t } = useI18n();
  const [netStatus, setNetStatus] = useState<NetStatus>('checking');
  const [notif, setNotif] = useState<PermState>('prompt');
  const [files, setFiles] = useState<PermState>('prompt');
  const doneRef = useRef(false);

  const checkNet = useCallback(async () => {
    setNetStatus('checking');
    try {
      const ctrl = new AbortController();
      const tmr = window.setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(apiUrl('/api/health'), { signal: ctrl.signal });
      window.clearTimeout(tmr);
      setNetStatus(res.ok ? 'online' : 'offline');
    } catch {
      setNetStatus('offline');
    }
  }, []);

  useEffect(() => {
    void checkNet();
    // Notifications: the system prompt is shown only when the user taps
    // the button below; here we only read the current state.
    try {
      if ('Notification' in window) {
        const p = Notification.permission as PermState;
        setNotif(p === 'granted' || p === 'denied' ? p : 'prompt');
      } else {
        setNotif('unsupported');
      }
    } catch {
      setNotif('unsupported');
    }
    // Files: Capacitor Filesystem permission state (Android storage).
    if (Capacitor.isNativePlatform()) {
      void Filesystem.checkPermissions()
        .then((r) => setFiles(r.publicStorage as PermState))
        .catch(() => setFiles('prompt'));
    } else {
      setFiles('granted');
    }
  }, [checkNet]);

  const requestNotif = useCallback(async () => {
    try {
      if (!('Notification' in window)) return;
      const p = await Notification.requestPermission();
      setNotif(p as PermState);
    } catch {
      /* user dismissed the prompt; they can try again */
    }
  }, []);

  const requestFiles = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const r = await Filesystem.requestPermissions();
      setFiles(r.publicStorage as PermState);
    } catch {
      /* user dismissed the prompt; they can try again */
    }
  }, []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    try {
      localStorage.setItem(ACCEPTED_KEY, '1');
    } catch {
      /* non-fatal */
    }
    onComplete();
  }, [onComplete]);

  const statusChip = (state: PermState | NetStatus) => {
    if (state === 'granted' || state === 'online') {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-[#22C55E]">
          <Check className="w-4 h-4" /> {t('perm.status.granted')}
        </span>
      );
    }
    if (state === 'denied' || state === 'offline') {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-[#EF4444]">
          <X className="w-4 h-4" />{' '}
          {state === 'offline' ? t('perm.status.offline') : t('perm.status.denied')}
        </span>
      );
    }
    if (state === 'checking') {
      return <span className="text-xs text-[#A7B0BC]">{t('perm.status.checking')}</span>;
    }
    return <span className="text-xs text-[#A7B0BC]">{t('perm.status.prompt')}</span>;
  };

  return (
    <div className="pt-safe fixed inset-0 z-50 w-full h-[100dvh] bg-[#131922] flex flex-col items-center justify-center overflow-y-auto px-6 py-8">
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-bold text-[#E8EAED] text-center">{t('perm.title')}</h1>
        <p className="text-sm text-[#A7B0BC] leading-7 text-center mt-2">
          {t('perm.intro')}
        </p>

        <div className="mt-6 space-y-3">
          {/* Internet */}
          <div className="bg-[#1E2733] border border-[#2B3644] rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Wifi className="w-5 h-5 text-[#E8EAED] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#E8EAED]">{t('perm.internet')}</div>
                  <div className="text-xs text-[#A7B0BC] mt-0.5">{t('perm.internetDesc')}</div>
                </div>
              </div>
              {statusChip(netStatus)}
            </div>
            {netStatus === 'offline' && (
              <p className="text-xs text-[#A7B0BC] leading-6 mt-3">
                {t('perm.offlineHint')}
              </p>
            )}
            <button
              type="button"
              onClick={() => void checkNet()}
              className="mt-3 w-full py-2 rounded-xl bg-[#2B3644] text-[#E8EAED] text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> {t('perm.recheck')}
            </button>
          </div>

          {/* Notifications */}
          <div className="bg-[#1E2733] border border-[#2B3644] rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Bell className="w-5 h-5 text-[#E8EAED] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#E8EAED]">{t('perm.notifications')}</div>
                  <div className="text-xs text-[#A7B0BC] mt-0.5">{t('perm.notificationsDesc')}</div>
                </div>
              </div>
              {statusChip(notif)}
            </div>
            {notif !== 'granted' && notif !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void requestNotif()}
                className="mt-3 w-full py-2 rounded-xl bg-[#22C55E] text-white text-sm font-bold cursor-pointer"
              >
                {t('perm.allow')}
              </button>
            )}
          </div>

          {/* Files / storage */}
          <div className="bg-[#1E2733] border border-[#2B3644] rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <FolderOpen className="w-5 h-5 text-[#E8EAED] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#E8EAED]">{t('perm.files')}</div>
                  <div className="text-xs text-[#A7B0BC] mt-0.5">{t('perm.filesDesc')}</div>
                </div>
              </div>
              {statusChip(files)}
            </div>
            {Capacitor.isNativePlatform() && files !== 'granted' && (
              <button
                type="button"
                onClick={() => void requestFiles()}
                className="mt-3 w-full py-2 rounded-xl bg-[#22C55E] text-white text-sm font-bold cursor-pointer"
              >
                {t('perm.allow')}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={finish}
          className="mt-6 w-full py-3 rounded-2xl bg-[#22C55E] text-white text-base font-bold cursor-pointer"
        >
          {t('perm.continue')}
        </button>
        <p className="text-xs text-[#A7B0BC] text-center mt-3 leading-6">
          {t('perm.footerNote')}
        </p>
      </div>
    </div>
  );
};
