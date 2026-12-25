import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readMigratedStorageItem, writeMigratedStorageItem } from '../utils/browserStorage';
import type { Language } from './types';
import {
  MESSAGES,
  REGION_NAMES_HI,
  SUBJECT_LABELS_HI,
  UNIT_LABELS_HI,
  type TranslationKey,
} from './translations';

const STORAGE_SUFFIX = 'lang';

function readInitialLanguage(): Language {
  try {
    const saved = readMigratedStorageItem(STORAGE_SUFFIX);
    if (saved === 'en' || saved === 'hi') return saved;
  } catch {
    // Ignore storage access errors (private browsing)
  }
  return 'en';
}

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  formatRegionName: (regionId: string, fallback: string) => string;
  formatSubject: (subject: string) => string;
  formatUnitLabel: (label: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      writeMigratedStorageItem(STORAGE_SUFFIX, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = MESSAGES[lang]['app.title'];
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const template = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, k: string) =>
        vars[k] !== undefined ? String(vars[k]) : `{${k}}`,
      );
    },
    [lang],
  );

  const formatRegionName = useCallback(
    (regionId: string, fallback: string) =>
      lang === 'hi' ? REGION_NAMES_HI[regionId] ?? fallback : fallback,
    [lang],
  );

  const formatSubject = useCallback(
    (subject: string) => (lang === 'hi' ? SUBJECT_LABELS_HI[subject] ?? subject : subject),
    [lang],
  );

  const formatUnitLabel = useCallback(
    (label: string) => (lang === 'hi' ? UNIT_LABELS_HI[label] ?? label : label),
    [lang],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, setLang, t, formatRegionName, formatSubject, formatUnitLabel }),
    [lang, setLang, t, formatRegionName, formatSubject, formatUnitLabel],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
