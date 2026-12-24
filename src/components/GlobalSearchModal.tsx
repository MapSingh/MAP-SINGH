import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Compass, Search, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { searchAtlasIndex, type AtlasSearchResult } from '../utils/examTools';

interface GlobalSearchModalProps {
  onClose: () => void;
  onSelectResult: (result: AtlasSearchResult) => void;
}

const SUGGESTIONS = ['Kudremukh', 'Loktak', 'Bailadila', 'Chilika', 'Kaziranga', 'Suez', 'Khetri', 'Narmada'];

export function GlobalSearchModal({ onClose, onSelectResult }: GlobalSearchModalProps) {
  const { t, lang } = useLanguage();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const results = useMemo(() => searchAtlasIndex(query, 16), [query]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-slate-900/45 backdrop-blur-[3px] animate-backdrop-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.search')}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.32),0_0_0_1px_rgba(15,23,42,0.08)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 sm:px-5 h-14 border-b border-slate-200 bg-[#f9fbfd]">
          <Search className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('search.placeholder')}
            placeholder={t('search.placeholder')}
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-slate-500 hover:text-slate-800 px-1.5 py-0.5 cursor-pointer"
            >
              {lang === 'hi' ? 'साफ़ करें' : 'Clear'}
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-slate-100 border border-slate-200 rounded shrink-0">
            Esc
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('search.close')}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 sm:p-4 space-y-2">
          {query.trim().length < 2 ? (
            <div className="py-4 px-2 space-y-3">
              <p className="text-xs text-slate-500">
                {lang === 'hi'
                  ? 'कोई भी NCERT या UPSC प्रमुख स्थान खोजें:'
                  : 'Try searching any NCERT or UPSC landmark:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-sky-50 hover:text-sky-800 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              {t('search.empty', { query })}
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectResult(item)}
                className="w-full text-left p-3.5 rounded-xl border border-slate-200/80 hover:border-sky-400 hover:bg-sky-50/45 transition-colors flex items-start justify-between gap-4 cursor-pointer group"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Compass className="w-3.5 h-3.5 text-sky-700 shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-sm text-slate-900">{item.name}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {item.categoryLabel} · {item.matchedField}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {item.snippet}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-700 shrink-0 mt-1" aria-hidden="true" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
