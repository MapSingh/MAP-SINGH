import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Cloud, Loader2, ShieldCheck, Sparkles, Target, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

interface LoginModalProps {
  loading: boolean;
  error: string | null;
  required?: boolean;
  onContinueWithGoogle: () => void;
  onDismissError: () => void;
  onClose: () => void;
}

function GoogleMark() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.3A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.3v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

export function LoginModal({
  loading,
  error,
  required = true,
  onContinueWithGoogle,
  onDismissError,
  onClose,
}: LoginModalProps) {
  const { t, lang } = useLanguage();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 animate-backdrop-in"
      onClick={() => {
        if (!loading) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div
        className="w-full max-w-md bg-white text-slate-900 rounded-2xl overflow-hidden shadow-[0_28px_70px_-18px_rgba(2,6,23,0.55),0_0_0_1px_rgba(15,23,42,0.08)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-4 border-b border-slate-100">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-sky-700 font-medium">
              {lang === 'hi' ? 'छात्र खाता' : 'Student Account'}
            </p>
            <h2
              id="login-modal-title"
              className="font-display text-2xl font-semibold tracking-tight text-slate-900 mt-1"
            >
              {t('login.title')}
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              {t('login.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label={t('login.close')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 bg-amber-50 border border-amber-200 rounded-lg flex items-start justify-between gap-3"
            >
              <span className="leading-relaxed">{error}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs font-medium text-amber-900 underline shrink-0 cursor-pointer"
              >
                {t('home.dismissError')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onContinueWithGoogle}
            disabled={loading}
            className="w-full h-12 px-4 inline-flex items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:bg-slate-50 hover:border-slate-400 disabled:opacity-65 disabled:cursor-wait pressable cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-sky-700 shrink-0" aria-hidden="true" />
                {t('login.signingIn')}
              </>
            ) : (
              <>
                <GoogleMark />
                {t('login.googleBtn')}
              </>
            )}
          </button>

          <ul className="space-y-2.5 pt-1 text-xs sm:text-sm text-slate-600">
            <li className="flex items-start gap-2.5">
              <Cloud className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'hi'
                  ? 'स्कोर और क्विज़ इतिहास का स्वचालित क्लाउड सिंक'
                  : 'Automatic cloud sync of scores and quiz history'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Target className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'hi'
                  ? 'NCERT, UPSC, SSC और NDA में कमज़ोर विषयों की पहचान'
                  : 'Weak-topic tracking across NCERT, UPSC, SSC & NDA'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'hi'
                  ? 'आपकी कक्षा और सटीकता के अनुसार AI कोच अध्ययन योजना'
                  : 'Personalized AI Coach study plans using your class & accuracy'}
              </span>
            </li>
          </ul>

          <div className="pt-3 border-t border-slate-100 flex flex-col items-center gap-2.5">
            {!required ? (
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer disabled:opacity-40"
              >
                {t('login.guestBtn')}
              </button>
            ) : (
              <p className="text-xs text-slate-600 text-center">
                {lang === 'hi'
                  ? 'अभ्यास और क्विज़ शुरू करने के लिए Google साइन-इन आवश्यक है।'
                  : 'Google Sign-In is required to access maps, quizzes, and AI Coach.'}
              </p>
            )}
            <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 text-center">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t('login.privacyNote')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
