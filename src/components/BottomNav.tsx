import React from 'react';
import { BottomTab } from '../types/plc';
import { Cpu, SlidersHorizontal, PencilRuler, Menu } from 'lucide-react';

interface BottomNavProps {
  activeTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  hasElementSelected: boolean;
}

const TABS: { id: BottomTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'instructions', label: 'Instructions', icon: PencilRuler },
  { id: 'io', label: 'I/O', icon: Cpu },
  { id: 'edit', label: 'Edit', icon: SlidersHorizontal },
  { id: 'menu', label: 'Menu', icon: Menu },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  hasElementSelected,
}) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="w-full shrink-0 bg-[#101a2a] border-t border-[#263850] pb-safe select-none z-30"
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
                  ? 'text-sky-300 bg-[#17263b]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-3 h-[2px] bg-sky-400 rounded-b" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" />
                {tab.id === 'edit' && hasElementSelected && !isActive && (
                  <span className="sr-only">Element selected</span>
                )}
              </div>
              <span className="text-[11px] font-semibold tracking-tight leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
