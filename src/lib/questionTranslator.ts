import { useEffect, useMemo, useState } from 'react';
import type { QuizQuestion } from '../data/questions';
import type { Language } from '../i18n/types';
import { auth } from './firebase';
import {
  applyQuestionTranslation,
  buildQuestionCacheKey,
  isQuestionAlreadyHindi,
  toTranslatableInput,
  type QuestionTranslatableInput,
  type TranslatedQuestionFields,
} from '../utils/questionTranslation';

const STORAGE_KEY = 'atlasquiz_hi_q_cache_v1';
const MAX_LOCAL_CACHE_ENTRIES = 600;
const BATCH_SIZE = 18;

const memoryCache = new Map<string, TranslatedQuestionFields>();
const inFlightKeys = new Set<string>();
let cacheHydrated = false;

function hydrateCache() {
  if (cacheHydrated || typeof window === 'undefined') return;
  cacheHydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, TranslatedQuestionFields>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v === 'object' && typeof v.prompt === 'string') {
          memoryCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
}

function persistCache() {
  if (typeof window === 'undefined') return;
  try {
    // Keep only the newest MAX_LOCAL_CACHE_ENTRIES keys
    const entries = Array.from(memoryCache.entries());
    const sliced =
      entries.length > MAX_LOCAL_CACHE_ENTRIES
        ? entries.slice(entries.length - MAX_LOCAL_CACHE_ENTRIES)
        : entries;
    const obj: Record<string, TranslatedQuestionFields> = {};
    for (const [k, v] of sliced) {
      obj[k] = v;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchHindiBatch(
  items: QuestionTranslatableInput[],
): Promise<Record<string, TranslatedQuestionFields>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Proceed without token; server will return 401 and UI stays cleanly on English
    }
  }
  const resp = await fetch('/api/translate-questions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      targetLang: 'hi',
      questions: items,
    }),
  });
  if (!resp.ok) {
    throw new Error(`Translation request failed (${resp.status})`);
  }
  const data = (await resp.json()) as {
    translations?: Record<string, TranslatedQuestionFields>;
  };
  return data.translations ?? {};
}

/**
 * React hook that returns quiz questions localized to the active language.
 * - English ('en'): returns the original array synchronously with zero network calls.
 * - Hindi ('hi'): serves cached Hindi translations instantly, skips questions that are
 *   already in Devanagari (e.g., AI Coach Hindi drills), and batches only uncached items
 *   through /api/translate-questions without consuming the student's AI Coach daily quota.
 */
export function useLocalizedQuestions<T extends QuizQuestion>(
  questions: readonly T[],
  lang: Language,
): { localizedQuestions: T[]; isTranslating: boolean } {
  hydrateCache();

  const [cacheVersion, setCacheVersion] = useState(0);
  const [isTranslating, setIsTranslating] = useState(false);

  // Build stable signature so effect only re-runs when actual question set or language changes
  const questionSignature = useMemo(
    () => (lang === 'hi' ? questions.map((q) => buildQuestionCacheKey(q)).join('|') : ''),
    [questions, lang],
  );

  useEffect(() => {
    if (lang !== 'hi' || questions.length === 0) {
      setIsTranslating(false);
      return;
    }

    const missing: QuestionTranslatableInput[] = [];
    const seen = new Set<string>();
    for (const q of questions) {
      if (isQuestionAlreadyHindi(q)) continue;
      const key = buildQuestionCacheKey(q);
      if (seen.has(key) || memoryCache.has(key) || inFlightKeys.has(key)) continue;
      seen.add(key);
      missing.push(toTranslatableInput(q));
    }

    if (missing.length === 0) {
      setIsTranslating(false);
      return;
    }

    let cancelled = false;
    setIsTranslating(true);
    for (const item of missing) inFlightKeys.add(item.key);

    (async () => {
      try {
        for (let i = 0; i < missing.length; i += BATCH_SIZE) {
          const chunk = missing.slice(i, i + BATCH_SIZE);
          const translated = await fetchHindiBatch(chunk);
          let added = 0;
          for (const [k, val] of Object.entries(translated)) {
            if (val && typeof val.prompt === 'string' && val.prompt.trim().length > 0) {
              memoryCache.set(k, val);
              added += 1;
            }
          }
          if (added > 0) {
            persistCache();
            if (!cancelled) {
              setCacheVersion((v) => v + 1);
            }
          }
        }
      } catch {
        // Gracefully leave uncached questions in English if offline/server busy
      } finally {
        for (const item of missing) inFlightKeys.delete(item.key);
        if (!cancelled) {
          setIsTranslating(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [lang, questionSignature, questions]);

  const localizedQuestions = useMemo(() => {
    if (lang !== 'hi') return questions as T[];
    return questions.map((q) => {
      if (isQuestionAlreadyHindi(q)) return q;
      const key = buildQuestionCacheKey(q);
      const cached = memoryCache.get(key);
      return applyQuestionTranslation(q, cached);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions, lang, cacheVersion]);

  return { localizedQuestions, isTranslating };
}
