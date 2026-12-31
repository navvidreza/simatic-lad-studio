import React, { useState } from 'react';
import { HmiScreenView } from './HmiScreenView';
import { HmiAlarms } from './HmiAlarms';
import { HmiRecipes } from './HmiRecipes';
import { HmiTrend } from './HmiTrend';
import { generateHmiForProject } from './hmiAutoGenerate';
import type { HmiLang, HmiProject } from './hmiTypes';
import type { Network } from '../types/plc';

/**
 * HMI operator panel section (VIP, opened from the menu drawer).
 * Wiring wrapper added during the collaborator-backup merge: the HMI
 * module itself (screens/alarms/recipes/trend/auto-generate) came from
 * the collaborator; this panel only hosts it. Runtime writes are
 * filtered by the parent (I/M/word only, never Q forcing).
 */
export interface HmiPanelProps {
  lang: HmiLang;
  hmi: HmiProject;
  onChange: (h: HmiProject) => void;
  tagValues: Record<string, number | boolean>;
  onTagWrite: (tag: string, value: number | boolean) => void;
  isRunning: boolean;
  networks: Network[];
  symbols: Record<string, string>;
}

type HmiTab = 'screens' | 'alarms' | 'recipes' | 'trend';

export const HmiPanel: React.FC<HmiPanelProps> = ({
  lang,
  hmi,
  onChange,
  tagValues,
  onTagWrite,
  isRunning,
  networks,
  symbols,
}) => {
  const [tab, setTab] = useState<HmiTab>('screens');
  const tabs: { id: HmiTab; fa: string; en: string }[] = [
    { id: 'screens', fa: 'صفحه‌ها', en: 'Screens' },
    { id: 'alarms', fa: 'آلارم‌ها', en: 'Alarms' },
    { id: 'recipes', fa: 'رسپی‌ها', en: 'Recipes' },
    { id: 'trend', fa: 'ترند', en: 'Trend' },
  ];
  return (
    <div className="space-y-2.5 min-w-0">
      <div className="flex gap-1.5 flex-wrap">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              tab === item.id
                ? 'bg-[#2B3644] border-[#3D4C5E] text-white'
                : 'bg-[#1E2733] border-[#2B3644] text-[#A7B0BC] hover:bg-[#2B3644]'
            }`}
          >
            {lang === 'fa' ? item.fa : item.en}
          </button>
        ))}
      </div>
      {tab === 'screens' && (
        <HmiScreenView
          lang={lang}
          hmi={hmi}
          onChange={onChange}
          tagValues={tagValues}
          onTagWrite={onTagWrite}
          isRunning={isRunning}
          symbols={symbols}
          onAutoGenerate={() => onChange(generateHmiForProject(networks, symbols))}
        />
      )}
      {tab === 'alarms' && (
        <HmiAlarms lang={lang} hmi={hmi} onChange={onChange} tagValues={tagValues} />
      )}
      {tab === 'recipes' && (
        <HmiRecipes
          lang={lang}
          hmi={hmi}
          onChange={onChange}
          tagValues={tagValues}
          onTagWrite={onTagWrite}
        />
      )}
      {tab === 'trend' && <HmiTrend lang={lang} tagValues={tagValues} />}
    </div>
  );
};
