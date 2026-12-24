import { useEffect, useState } from 'react';
import { FileText, Shield, Trash2, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export type LegalTab = 'privacy' | 'terms' | 'deletion';

interface LegalModalProps {
  initialTab?: LegalTab;
  onOpenProfile?: () => void;
  onClose: () => void;
}

export function LegalModal({ initialTab = 'privacy', onOpenProfile, onClose }: LegalModalProps) {
  const { lang } = useLanguage();
  const [tab, setTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[85vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden animate-pop-in">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-[#f9fbfd]">
          <div>
            <h2 id="legal-modal-title" className="text-lg sm:text-xl font-semibold text-slate-900">
              {isHi ? 'गोपनीयता, शर्तें और खाता हटाना' : 'Privacy, Terms & Account Deletion'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isHi ? 'AtlasQuiz · अद्यतन दिसंबर 2026' : 'AtlasQuiz · Updated December 2026'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHi ? 'बंद करें' : 'Close'}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-slate-100 flex flex-wrap gap-2">
          {(
            [
              { id: 'privacy', label: isHi ? 'गोपनीयता नीति' : 'Privacy Policy', icon: Shield },
              { id: 'terms', label: isHi ? 'शर्तें और रिफंड' : 'Terms & Refunds', icon: FileText },
              { id: 'deletion', label: isHi ? 'खाता हटाना' : 'Account Deletion', icon: Trash2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-sky-50 text-sky-900 border-sky-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm text-slate-700 leading-relaxed">
          {tab === 'privacy' && (
            <>
              <p className="font-semibold text-slate-900">
                {isHi ? 'हम कौन-सी जानकारी संग्रहीत करते हैं' : 'Information We Collect'}
              </p>
              <p>
                {isHi
                  ? 'AtlasQuiz का उपयोग करने के लिए Google साइन-इन आवश्यक है। हम केवल आपका नाम, ईमेल पता, प्रोफ़ाइल चित्र (यदि उपलब्ध हो), चुनी हुई कक्षा, और क्विज़ प्रयास इतिहास सुरक्षित रखते हैं।'
                  : 'Google Sign-In is required to use AtlasQuiz. We store only your display name, email address, optional profile photo, selected class level, and completed quiz history to sync your progress across devices.'}
              </p>
              <p className="font-semibold text-slate-900">
                {isHi ? 'भुगतान और AI प्रश्न' : 'Payments & AI Coach Requests'}
              </p>
              <p>
                {isHi
                  ? 'भुगतान सुरक्षित रूप से Razorpay के माध्यम से प्रोसेस होते हैं — AtlasQuiz आपका कार्ड नंबर, UPI पिन या बैंक विवरण संग्रहीत नहीं करता। आपके Pro प्लान की पुष्टि सर्वर द्वारा हस्ताक्षरित टोकन से होती है। AI भूगोल कोच पर पूछे गए प्रश्न केवल आपके उत्तर तैयार करने के लिए सर्वर पर प्रोसेस किए जाते हैं।'
                  : 'Payments are processed securely via Razorpay—AtlasQuiz never stores card numbers, UPI PINs, or bank credentials. Your Pro entitlement is verified via a server-signed cryptographic token. Prompts sent to the AI Geography Coach are processed on the server solely to generate your tutoring reply or quiz.'}
              </p>
              <p className="font-semibold text-slate-900">
                {isHi ? 'डेटा सुरक्षा' : 'Data Protection & Sharing'}
              </p>
              <p>
                {isHi
                  ? 'हम आपका व्यक्तिगत डेटा किसी तीसरे पक्ष को नहीं बेचते। आपकी क्विज़ हिस्ट्री और प्रोफ़ाइल केवल आपके सत्यापित Google खाते के लिए सुरक्षित है।'
                  : 'We do not sell your personal information to third parties. Your quiz history and profile document are strictly isolated to your verified Google account.'}
              </p>
            </>
          )}

          {tab === 'terms' && (
            <>
              <p className="font-semibold text-slate-900">
                {isHi ? 'फ़्री और Pro प्लान' : 'Free & Pro Plan Access'}
              </p>
              <p>
                {isHi
                  ? 'फ़्री खाते में अधिकतम 5 अलग मानचित्रों का अभ्यास और दैनिक सीमित AI कोच प्रश्न मिलते हैं। AtlasQuiz Pro मासिक पास (₹49 / 30 दिन या सर्वर सेटिंग के अनुसार) सभी 45 मानचित्र, उच्च दैनिक AI सीमा (12 प्रश्न/दिन), और विस्तृत प्रदर्शन एनालिटिक्स अनलॉक करता है।'
                  : 'Free accounts include up to 5 unique interactive maps and a capped daily AI Coach allowance. The AtlasQuiz Pro monthly pass (₹49 / 30 days, or as configured by the publisher) unlocks all 45 maps, a higher daily AI quota (12 prompts/day), and full performance analytics.'}
              </p>
              <p className="font-semibold text-slate-900">
                {isHi ? 'नवीनीकरण और रिफंड नीति' : 'Renewal & Refund Policy'}
              </p>
              <p>
                {isHi
                  ? 'मासिक पास एकमुश्त 30-दिन के एक्सेस के रूप में काम करता है और अपने आप नवीनीकृत नहीं होता जब तक आप नया भुगतान न करें। यदि भुगतान कटने के बाद भी Pro सक्रिय न हो या डुप्लिकेट भुगतान हो जाए, तो अपनी Razorpay Payment ID और ईमेल के साथ 7 दिनों के भीतर सहायता टीम से संपर्क करें।'
                  : 'The monthly pass grants 30 days of access and does not auto-charge unless you choose to renew. If payment is deducted without activating Pro or if you experience a duplicate charge, contact support within 7 days with your Razorpay Payment ID and registered email for a prompt resolution or refund.'}
              </p>
              <p className="font-semibold text-slate-900">
                {isHi ? 'शैक्षणिक उपयोग' : 'Educational Use'}
              </p>
              <p>
                {isHi
                  ? 'सभी मानचित्र और NCERT/PYQ अभ्यास प्रश्न शैक्षणिक तैयारी के लिए हैं। AI कोच के उत्तरों को आधिकारिक पाठ्यपुस्तकों से मिलाकर सत्यापित करना अनुशंसित है।'
                  : 'All maps and NCERT/PYQ items are provided for educational preparation. Please cross-check critical exam facts against official textbooks and notifications.'}
              </p>
            </>
          )}

          {tab === 'deletion' && (
            <>
              <p className="font-semibold text-slate-900">
                {isHi ? 'अपना खाता और डेटा कैसे हटाएँ' : 'How to Delete Your Account & Data'}
              </p>
              <p>
                {isHi
                  ? 'आप किसी भी समय प्रोफ़ाइल पेज के नीचे स्थित “मेरा खाता और डेटा हटाएँ” बटन का उपयोग करके अपना पूरा खाता तुरंत हटा सकते हैं। इससे निम्नलिखित जानकारी स्थायी रूप से हट जाएगी:'
                  : 'You can permanently delete your account and associated data at any time from the Profile page using the “Delete Account & Data” button. This immediately removes:'}
              </p>
              <ul className="list-disc list-inside space-y-1 text-slate-700">
                <li>{isHi ? 'आपका छात्र प्रोफ़ाइल (नाम, ईमेल, कक्षा)' : 'Your student profile (name, email, class level)'}</li>
                <li>{isHi ? 'आपका संपूर्ण क्विज़ प्रयास इतिहास' : 'Your complete cloud quiz attempt history'}</li>
                <li>{isHi ? 'इस डिवाइस पर सहेजे गए स्थानीय रिकॉर्ड और टोकन' : 'Local records and entitlement tokens stored on this browser'}</li>
                <li>{isHi ? 'आपका Firebase प्रमाणीकरण खाता' : 'Your AtlasQuiz sign-in record'}</li>
              </ul>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'नोट: वित्तीय ऑडिट और रिफंड निपटान के लिए Razorpay के पास लेन-देन रिकॉर्ड लागू क़ानून के अनुसार सुरक्षित रहते हैं।'
                  : 'Note: Completed payment receipts remain with Razorpay as required for tax and financial compliance.'}
              </p>
              {onOpenProfile && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfile();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
                  >
                    {isHi ? 'प्रोफ़ाइल पेज पर जाएँ' : 'Go to Profile Page'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
