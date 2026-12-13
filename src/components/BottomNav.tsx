import React from 'react';
import { BottomTab } from '../types/plc';
import { Cpu, SlidersHorizontal, PencilRuler, Menu } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { TranslationKey } from '../i18n/translations';

interface BottomNavProps {
  activeTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  hasElementSelected: boolean;
}

const TABS: {
  id: BottomTab;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'instructions', labelKey: 'nav.instructions', icon: PencilRuler },
  { id: 'io', labelKey: 'nav.io', icon: Cpu },
  { id: 'edit', labelKey: 'nav.edit', icon: SlidersHorizontal },
  { id: 'menu', labelKey: 'nav.menu', icon: Menu },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  hasElementSelected,
}) => {
  const { t } = useI18n();

  return (
    <nav
      aria-label={t('nav.primaryAria')}
      className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] pb-safe select-none z-30"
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
                  ? 'text-white bg-[#2A2E33]'
                  : 'text-[#9AA0A6] hover:text-[#E8EAED] hover:bg-[#2A2E33]/60'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-3 h-[2px] bg-[#E8EAED] rounded-b" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" />
                {tab.id === 'edit' && hasElementSelected && !isActive && (
                  <span className="sr-only">{t('nav.elementSelected')}</span>
                )}
              </div>
              <span className="text-[11px] font-semibold tracking-tight leading-none">
                {t(tab.labelKey)}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
