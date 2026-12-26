import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Check,
  Crown,
  Loader2,
  Map as MapIcon,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { startRazorpayUpgrade } from '../lib/billingService';
import {
  formatInr,
  type AiUsageStatus,
  type BillingStatusResponse,
  type UpgradeReason,
} from '../utils/billing';

interface UpgradeModalProps {
  reason: UpgradeReason;
  blockedRegionName?: string;
  user: User | null;
  displayName: string;
  billing: BillingStatusResponse;
  practicedCount: number;
  onSignIn: () => void;
  onUpgraded: (usage: AiUsageStatus, planExpiresAt: string) => void;
  onOpenTerms?: () => void;
  onClose: () => void;
}

export function UpgradeModal({
  reason,
  blockedRegionName,
  user,
  displayName,
  billing,
  practicedCount,
  onSignIn,
  onUpgraded,
  onOpenTerms,
  onClose,
}: UpgradeModalProps) {
  const { t, lang } = useLanguage();
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const priceLabel = formatInr(billing.priceInr);

  const alreadyPro = billing.isPremium && !successMsg;

  const formatExpiry = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  const reasonTitle = alreadyPro
    ? t('pro.activeLabel')
    : reason === 'map-limit'
      ? t('pro.reasonMapTitle', { limit: billing.freeMapLimit })
      : reason === 'ai-limit'
        ? t('pro.reasonAiTitle', { limit: billing.freeAiDailyLimit })
        : reason === 'analytics'
          ? t('pro.reasonAnalyticsTitle')
          : t('pro.title');

  const reasonSubtitle = alreadyPro
    ? lang === 'hi'
      ? 'आपका MapSingh Pro प्लान सक्रिय है। सभी 45 मानचित्र, बढ़ी हुई AI कोच सीमा और विस्तृत एनालिटिक्स अनलॉक हैं।'
      : 'Your MapSingh Pro plan is active. All 45 maps, expanded daily AI Coach prompts, and detailed analytics are unlocked.'
    : reason === 'map-limit'
      ? blockedRegionName
        ? t('pro.reasonMapSubtitleNamed', {
            region: blockedRegionName,
            limit: billing.freeMapLimit,
          })
        : t('pro.reasonMapSubtitle', { limit: billing.freeMapLimit })
      : reason === 'ai-limit'
        ? t('pro.reasonAiSubtitle', {
            freeLimit: billing.freeAiDailyLimit,
            proLimit: billing.premiumAiDailyLimit,
          })
        : reason === 'analytics'
          ? t('pro.reasonAnalyticsSubtitle')
          : t('pro.subtitle');

  const handleBuy = async () => {
    if (!user) {
      onSignIn();
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setProcessing(true);
    try {
      const outcome = await startRazorpayUpgrade({
        user,
        displayName,
        onVerified: (usage, expiresAt) => {
          onUpgraded(usage, expiresAt);
        },
      });
      if (outcome.status === 'completed') {
        setSuccessMsg(t('pro.activatedMsg'));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('pro.checkoutError'),
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !processing) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-pop-in">
        {/* Top bar */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-200 bg-[#f9fbfd] flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${alreadyPro ? 'text-emerald-800' : 'text-amber-800'}`}>
              <Crown className={`w-3.5 h-3.5 ${alreadyPro ? 'text-emerald-700' : 'text-amber-600'}`} aria-hidden="true" />
              {t('pro.badge')}
            </div>
            <h2
              id="upgrade-modal-title"
              className="text-xl sm:text-2xl font-semibold text-slate-900 leading-tight"
            >
              {reasonTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {reasonSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={processing}
            aria-label={t('picker.close')}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {alreadyPro ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-emerald-950">
                  {billing.planSource === 'admin'
                    ? lang === 'hi'
                      ? 'एडमिन Pro एक्सेस'
                      : 'Admin Pro Access'
                    : billing.planName}
                </p>
                <p className="text-xs text-emerald-800">
                  {billing.planExpiresAt
                    ? t('pro.planExpires', { date: formatExpiry(billing.planExpiresAt) })
                    : billing.planSource === 'admin'
                      ? lang === 'hi'
                        ? 'पूर्ण एडमिन एक्सेस · कोई समाप्ति तिथि नहीं'
                        : 'Full admin access · No expiration'
                      : t('pro.activeLabel')}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 rounded-md">
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                {t('pro.activeLabel')}
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900">{billing.planName}</p>
                <p className="text-xs text-slate-600">
                  {lang === 'hi'
                    ? `पूरे ${billing.durationDays} दिन का एक्सेस · मासिक प्लान`
                    : `Full ${billing.durationDays}-day access · Monthly pass`}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-2xl sm:text-3xl font-bold text-sky-900 tabular-nums">
                  {priceLabel}
                  <span className="text-xs font-sans font-medium text-slate-600">
                    /{t('pro.perYear')}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {lang === 'hi'
                    ? `लगभग ₹${(billing.priceInr / Math.max(1, billing.durationDays)).toFixed(1)}/दिन`
                    : `~₹${(billing.priceInr / Math.max(1, billing.durationDays)).toFixed(1)}/day`}
                </p>
              </div>
            </div>
          )}

          {/* Feature Comparison */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-[11px] sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] sm:text-[11px] uppercase tracking-wide">
                <tr>
                  <th className="py-2.5 px-3 sm:px-3.5 font-semibold">{t('pro.featureCol')}</th>
                  <th className="py-2.5 px-2 sm:px-3 text-center font-semibold">{t('pro.freeCol')}</th>
                  <th className="py-2.5 px-2.5 sm:px-3.5 text-center font-semibold text-sky-800 bg-sky-50/70">
                    {t('pro.proCol')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-3 sm:px-3.5 text-slate-800 font-medium">
                    <span className="inline-flex items-center gap-1.5 sm:gap-2">
                      <MapIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 shrink-0" aria-hidden="true" />
                      {t('pro.featureMaps')}
                    </span>
                  </td>
                  <td className="py-3 px-2 sm:px-3 text-center text-slate-600 tabular-nums whitespace-nowrap">
                    {billing.freeMapLimit} {lang === 'hi' ? 'मैप' : 'maps'}
                  </td>
                  <td className="py-3 px-2.5 sm:px-3.5 text-center font-semibold text-emerald-800 bg-sky-50/40 whitespace-nowrap">
                    <span className="inline-flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {t('pro.featureMapsPro')}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-3 sm:px-3.5 text-slate-800 font-medium">
                    <span className="inline-flex items-center gap-1.5 sm:gap-2">
                      <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 shrink-0" aria-hidden="true" />
                      {t('pro.featureAi')}
                    </span>
                  </td>
                  <td className="py-3 px-2 sm:px-3 text-center text-slate-600 tabular-nums whitespace-nowrap">
                    {billing.freeAiDailyLimit}/{t('pro.perDay')}
                  </td>
                  <td className="py-3 px-2.5 sm:px-3.5 text-center font-semibold text-emerald-800 bg-sky-50/40 tabular-nums whitespace-nowrap">
                    <span className="inline-flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {billing.premiumAiDailyLimit}/{t('pro.perDay')}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-3 sm:px-3.5 text-slate-800 font-medium">
                    <span className="inline-flex items-center gap-1.5 sm:gap-2">
                      <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 shrink-0" aria-hidden="true" />
                      {t('pro.featureAnalytics')}
                    </span>
                  </td>
                  <td className="py-3 px-2 sm:px-3 text-center text-slate-500">
                    {t('pro.basic')}
                  </td>
                  <td className="py-3 px-2.5 sm:px-3.5 text-center font-semibold text-emerald-800 bg-sky-50/40 whitespace-nowrap">
                    <span className="inline-flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {t('pro.full')}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500 tabular-nums">
            {alreadyPro
              ? `${t('pro.mapsUnlimitedStat')} · ${t('coach.quotaLeft', {
                  remaining: billing.aiRemainingToday,
                  limit: billing.aiDailyLimit,
                })}`
              : t('pro.unlockedProgress', {
                  used: Math.min(practicedCount, billing.freeMapLimit),
                  limit: billing.freeMapLimit,
                })}
          </p>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
              {successMsg}
            </div>
          )}

          {/* Gateway status & primary action */}
          {successMsg || alreadyPro ? (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 cursor-pointer"
            >
              {t('pro.continueBtn')}
            </button>
          ) : !user ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onSignIn}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-xl hover:bg-sky-800 cursor-pointer"
              >
                {t('pro.signInToBuy')}
              </button>
              <p className="text-[11px] text-slate-500 text-center">
                {t('pro.signInNote')}
              </p>
            </div>
          ) : !billing.razorpayEnabled ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-1.5 text-xs text-amber-950">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                {t('pro.gatewayPendingTitle')}
              </p>
              <p className="leading-relaxed text-amber-900/90">
                {t('pro.gatewayPendingDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleBuy()}
                disabled={processing}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-xl hover:bg-sky-800 disabled:opacity-60 cursor-pointer"
              >
                {processing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {processing
                  ? t('pro.openingCheckout')
                  : t('pro.payBtn', { price: priceLabel })}
              </button>
              <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                {t('pro.secureNote')}
              </p>
            </div>
          )}

          {onOpenTerms && (
            <p className="text-[11px] text-slate-500 text-center">
              <button
                type="button"
                onClick={onOpenTerms}
                className="underline hover:text-slate-800 cursor-pointer"
              >
                {lang === 'hi' ? 'शर्तें, गोपनीयता और रिफंड नीति' : 'Terms, Privacy & Refund Policy'}
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
