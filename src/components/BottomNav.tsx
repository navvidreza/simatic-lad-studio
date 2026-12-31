import React from 'react';
import { BottomTab } from '../types/plc';
import { Cpu, Lock, SlidersHorizontal, PencilRuler } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { TranslationKey } from '../i18n/translations';
import varaEmblem from '../assets/vara-emblem.png';

interface BottomNavProps {
  activeTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  hasElementSelected: boolean;
  /** Vara AI permanent-VIP lock badge for free/trial accounts. */
  aiLocked?: boolean;
}

const TABS: {
  id: BottomTab;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'instructions', labelKey: 'nav.instructions', icon: PencilRuler },
  { id: 'io', labelKey: 'nav.io', icon: Cpu },
  { id: 'edit', labelKey: 'nav.edit', icon: SlidersHorizontal },
  { id: 'ai', labelKey: 'nav.ai', icon: SlidersHorizontal },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  hasElementSelected,
  aiLocked,
}) => {
  const { t } = useI18n();

  return (
    <nav
      aria-label={t('nav.primaryAria')}
      className="w-full shrink-0 bg-[#19212C] border-t border-[#2B3644] pb-safe select-none z-30"
    >
      <div className="w-full max-w-6xl mx-auto grid grid-cols-4">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[52px] py-1.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-white bg-[#1E2733]'
                  : 'text-[#A7B0BC] hover:text-[#E8EAED] hover:bg-[#1E2733]/60'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-3 h-[2px] bg-[#E8EAED] rounded-b" />
              )}
              <div className="relative">
                {tab.id === 'ai' ? <img src={varaEmblem} alt={t('nav.ai')} className="w-6 h-6 object-contain" /> : <Icon className="w-5 h-5" />}
                {tab.id === 'ai' && aiLocked && (
                  <span className="absolute -top-1 -end-2 rounded-full bg-[#2B3644] border border-[#3D4C5E] p-[2px] text-[#A7B0BC]">
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
                {tab.id === 'edit' && hasElementSelected && !isActive && (
                  <span className="sr-only">{t('nav.elementSelected')}</span>
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight leading-none">
                {t(tab.labelKey)}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
