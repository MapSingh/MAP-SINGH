import { useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n/types';

interface LanguageToggleProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export function LanguageToggle({ variant = 'light', compact = false }: LanguageToggleProps) {
  const { lang, setLang, t } = useLanguage();

  const containerCls =
    variant === 'dark'
      ? 'inline-flex items-center rounded-lg border border-slate-600/70 bg-slate-900/75 p-0.5 shrink-0'
      : 'inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] shrink-0';

  return (
    <div
      className={containerCls}
      role="group"
      aria-label={t('lang.label')}
      data-testid="language-toggle"
    >
      {SUPPORTED_LANGUAGES.map((opt) => {
        const active = lang === opt.code;
        const btnCls = active
          ? variant === 'dark'
            ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
            : 'bg-sky-700 text-white font-semibold shadow-sm'
          : variant === 'dark'
            ? 'text-slate-300 hover:text-white'
            : 'text-slate-600 hover:text-slate-900';

        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLang(opt.code)}
            aria-pressed={active}
            aria-label={opt.englishLabel}
            data-testid={`lang-btn-${opt.code}`}
            className={`${compact ? 'px-1.5 py-0.5 text-[10px] sm:px-2 sm:py-1 sm:text-[11px]' : 'px-2 py-1 text-[11px] sm:text-xs'} rounded-md transition-colors whitespace-nowrap leading-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${btnCls}`}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
