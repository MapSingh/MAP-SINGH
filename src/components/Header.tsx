import { useEffect, useState } from 'react';
import { Crown, Search } from 'lucide-react';
import type { User } from 'firebase/auth';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';

export type AppView = 'landing' | 'home' | 'pyq' | 'coach' | 'explore' | 'map-quiz' | 'mcq-quiz' | 'results' | 'profile';

interface HeaderProps {
  activeView: AppView;
  user: User | null;
  displayName: string;
  onNavigate: (view: AppView, anchorId?: string) => void;
  onSignIn: () => void;
  authLoading: boolean;
  onOpenSearch?: () => void;
  isPremium?: boolean;
  onOpenUpgrade?: () => void;
}

export function Header({
  activeView,
  user,
  displayName,
  onNavigate,
  onSignIn,
  authLoading,
  onOpenSearch,
  isPremium = false,
  onOpenUpgrade,
}: HeaderProps) {
  const { t } = useLanguage();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-30 transition-shadow duration-200 print:hidden ${
        scrolled
          ? 'bg-white border-b border-slate-200/90 shadow-[0_6px_20px_-14px_rgba(15,23,42,0.2)]'
          : 'bg-[#f6f8fb] border-b border-slate-200/60'
      }`}
    >
      <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-5">
        {/* Zone 1: Single-element display wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 pressable hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700 rounded cursor-pointer"
        >
          AtlasQuiz
        </button>

        {/* Zone 2: Clean single-line typography navigation links with smooth underline */}
        <nav
          className="flex items-center gap-2.5 sm:gap-6 text-[11px] sm:text-sm font-medium text-slate-600 min-w-0"
          aria-label="Primary"
        >
          <button
            type="button"
            onClick={() => onNavigate('home', 'regions')}
            className={`hidden md:inline-block relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[1.5px] after:bg-sky-700 after:origin-left after:transition-transform after:duration-200 ${
              activeView === 'home'
                ? 'text-slate-900 after:scale-x-100'
                : 'hover:text-slate-900 after:scale-x-0 hover:after:scale-x-100'
            }`}
          >
            {t('nav.regions')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pyq')}
            className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[1.5px] after:bg-sky-700 after:origin-left after:transition-transform after:duration-200 ${
              activeView === 'pyq'
                ? 'text-slate-900 after:scale-x-100'
                : 'hover:text-slate-900 after:scale-x-0 hover:after:scale-x-100'
            }`}
          >
            <span className="sm:hidden">{t('nav.pyqShort')}</span>
            <span className="hidden sm:inline">{t('nav.pyqFull')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('coach')}
            className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[1.5px] after:bg-sky-700 after:origin-left after:transition-transform after:duration-200 ${
              activeView === 'coach'
                ? 'text-sky-800 font-semibold after:scale-x-100'
                : 'hover:text-sky-800 after:scale-x-0 hover:after:scale-x-100'
            }`}
          >
            {t('nav.coach')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`hidden sm:inline-block relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[1.5px] after:bg-sky-700 after:origin-left after:transition-transform after:duration-200 ${
              activeView === 'profile'
                ? 'text-slate-900 after:scale-x-100'
                : 'hover:text-slate-900 after:scale-x-0 hover:after:scale-x-100'
            }`}
          >
            {t('nav.progress')}
          </button>
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label={t('nav.searchAria')}
              title={t('nav.searchAria')}
              className="inline-flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-1 text-slate-600 hover:text-sky-800 hover:bg-slate-200/60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline text-xs font-medium">{t('nav.search')}</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Language switcher + optional Pro button + primary action */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {onOpenUpgrade && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isPremium
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                  : 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              {isPremium ? t('pro.activeLabel') : t('pro.navGoPro')}
            </button>
          )}
          <PWAInstallButton variant="button" />
          <LanguageToggle compact />
          {user ? (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="px-2 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-sm font-medium text-slate-900 bg-white border border-slate-200/90 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.05)] hover:bg-slate-50 hover:border-slate-300 pressable whitespace-nowrap shrink-0 max-w-[78px] sm:max-w-[140px] truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
              aria-label={t('nav.openProfileAria', { name: displayName })}
            >
              {displayName}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-medium text-white bg-sky-700 rounded-lg shadow-[0_1px_2px_rgba(3,105,161,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-sky-800 hover:shadow-[0_4px_12px_-3px_rgba(3,105,161,0.42)] disabled:opacity-60 pressable whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
            >
              {authLoading ? t('nav.loggingIn') : t('nav.logIn')}
            </button>
          )}
        </div>
      </div>

      {/* Mobile secondary bar so Regions, Progress, and Go Pro are always one tap away */}
      <div className="md:hidden border-t border-slate-200/70 bg-white/95 px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-medium">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home', 'regions')}
            className={`py-0.5 whitespace-nowrap cursor-pointer ${
              activeView === 'home' ? 'text-sky-800 font-semibold underline underline-offset-4' : 'text-slate-600'
            }`}
          >
            {t('nav.regions')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`sm:hidden py-0.5 whitespace-nowrap cursor-pointer ${
              activeView === 'profile' ? 'text-sky-800 font-semibold underline underline-offset-4' : 'text-slate-600'
            }`}
          >
            {t('nav.progress')}
          </button>
        </div>
        {onOpenUpgrade && (
          <button
            type="button"
            onClick={onOpenUpgrade}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer ${
              isPremium
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : 'text-amber-900 bg-amber-50 border-amber-200'
            }`}
          >
            <Crown className="w-3 h-3" aria-hidden="true" />
            {isPremium ? t('pro.activeLabel') : t('pro.navGoPro')}
          </button>
        )}
      </div>
    </header>
  );
}
