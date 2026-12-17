import React from 'react';
import { Cpu, Globe } from 'lucide-react';
import { AuthBackdrop } from './AuthBackdrop';
import { useI18n } from '../i18n/LanguageContext';

export const LanguageSelectScreen: React.FC = () => {
  const { chooseInitialLanguage, t } = useI18n();

  return (
    <div className="relative h-full w-full overflow-y-auto bg-[#131922] text-[#E8EAED] select-none pt-safe pb-safe">
      <AuthBackdrop />

      <div className="relative z-10 min-h-full flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[390px] rounded-3xl bg-[#1E2733]/80 backdrop-blur-xl border border-[#3D4C5E] shadow-[0_24px_64px_rgba(0,0,0,0.65)] p-5 sm:p-6">
          {/* App Brand */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[#2B3644]/90 border border-[#46566A] flex items-center justify-center shadow-inner mb-3">
              <Cpu className="w-6 h-6 text-[#E8EAED]" />
            </div>
            <h1
              dir="ltr"
              className="text-[19px] font-extrabold tracking-tight text-[#E8EAED]"
            >
              SIMATIC LAD Studio Mobile
            </h1>
            <div className="inline-flex items-center gap-1.5 mt-2 text-[13px] font-bold text-[#E8EAED]">
              <Globe className="w-4 h-4 text-[#A7B0BC] shrink-0" />
              <span>{t('langSelect.heading')}</span>
            </div>
            <p className="text-[11px] text-[#A7B0BC] mt-1 leading-relaxed">
              {t('langSelect.subtitle')}
            </p>
          </div>

          {/* Two large rectangular cards/buttons */}
          <div className="space-y-3">
            <button
              type="button"
              dir="rtl"
              onClick={() => chooseInitialLanguage('fa')}
              className="w-full min-h-[72px] rounded-2xl px-5 py-4 bg-[#131922]/85 hover:bg-[#2B3644] active:scale-[0.99] border border-[#3D4C5E] hover:border-[#A7B0BC] text-start flex items-center justify-between gap-3 shadow-md transition-all cursor-pointer"
            >
              <div>
                <div className="text-[18px] font-extrabold text-[#E8EAED] leading-tight">
                  فارسی
                </div>
                <div className="text-[11px] text-[#A7B0BC] mt-1">
                  چیدمان راست‌به‌چپ (RTL)
                </div>
              </div>
              <span className="text-[12px] font-mono font-bold px-2.5 py-1 rounded-lg bg-[#2B3644] border border-[#3D4C5E] text-[#E8EAED] shrink-0">
                FA
              </span>
            </button>

            <button
              type="button"
              dir="ltr"
              onClick={() => chooseInitialLanguage('en')}
              className="w-full min-h-[72px] rounded-2xl px-5 py-4 bg-[#131922]/85 hover:bg-[#2B3644] active:scale-[0.99] border border-[#3D4C5E] hover:border-[#A7B0BC] text-left flex items-center justify-between gap-3 shadow-md transition-all cursor-pointer"
            >
              <div>
                <div className="text-[17px] font-extrabold text-[#E8EAED] leading-tight">
                  English
                </div>
                <div className="text-[11px] text-[#A7B0BC] mt-1">
                  Left-to-Right (LTR)
                </div>
              </div>
              <span className="text-[12px] font-mono font-bold px-2.5 py-1 rounded-lg bg-[#2B3644] border border-[#3D4C5E] text-[#E8EAED] shrink-0">
                EN
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
