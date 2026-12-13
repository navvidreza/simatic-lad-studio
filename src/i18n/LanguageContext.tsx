import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  interpolate,
  isLanguage,
  LANGUAGE_STORAGE_KEY,
  translations,
  type Language,
  type TranslationKey,
} from './translations';

interface LanguageContextValue {
  lang: Language;
  isRtl: boolean;
  hasChosenLanguage: boolean;
  setLang: (next: Language) => void;
  chooseInitialLanguage: (next: Language) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  formatDate: (value: string | number | Date | null | undefined) => string;
  formatDateTime: (value: string | number | Date | null | undefined) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLanguage(): Language | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(raw) ? raw : null;
  } catch {
    return null;
  }
}

function persistLanguage(lang: Language): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function applyDocumentLanguage(lang: Language): void {
  if (typeof document === 'undefined') return;
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialStored = readStoredLanguage();
  const [lang, setLangState] = useState<Language>(() => {
    const initial = initialStored ?? 'en';
    applyDocumentLanguage(initial);
    return initial;
  });
  const [hasChosenLanguage, setHasChosenLanguage] = useState<boolean>(
    () => initialStored !== null
  );

  useEffect(() => {
    applyDocumentLanguage(lang);
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    persistLanguage(next);
    applyDocumentLanguage(next);
    setLangState(next);
    setHasChosenLanguage(true);
  }, []);

  const chooseInitialLanguage = useCallback((next: Language) => {
    persistLanguage(next);
    applyDocumentLanguage(next);
    setLangState(next);
    setHasChosenLanguage(true);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const dict = translations[lang] ?? translations.en;
      const raw = dict[key] ?? translations.en[key];
      return interpolate(raw, vars);
    },
    [lang]
  );

  const formatDate = useCallback(
    (value: string | number | Date | null | undefined) => {
      if (value === null || value === undefined || value === '') return '';
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      try {
        return date.toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      } catch {
        return date.toLocaleDateString();
      }
    },
    [lang]
  );

  const formatDateTime = useCallback(
    (value: string | number | Date | null | undefined) => {
      if (value === null || value === undefined || value === '') return '';
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      try {
        return date.toLocaleString(lang === 'fa' ? 'fa-IR' : undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        return date.toLocaleString();
      }
    },
    [lang]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isRtl: lang === 'fa',
      hasChosenLanguage,
      setLang,
      chooseInitialLanguage,
      t,
      formatDate,
      formatDateTime,
    }),
    [lang, hasChosenLanguage, setLang, chooseInitialLanguage, t, formatDate, formatDateTime]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useI18n must be used within LanguageProvider');
  }
  return ctx;
}
