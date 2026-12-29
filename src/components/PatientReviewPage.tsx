import { FormEvent, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Globe2,
  HeartHandshake,
  MessageCircle,
  Send,
  Star,
} from 'lucide-react';
import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { db, handleFirestoreError, OperationType, VALIDATION_LIMITS } from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  buildWhatsAppSendUrl,
  resolveWhatsAppBillReviewConfig,
} from '../lib/whatsappBillReview';
import {
  buildGoogleReviewUrl,
  resolveGoogleBusinessProfileConfig,
} from '../lib/googleBusinessProfile';

interface PatientReviewPageProps {
  cms: ClinicCmsConfig;
  onGoHome: () => void;
}

const STAR_LABELS = {
  en: ['', 'Needs Improvement', 'Fair', 'Good', 'Very Good', 'Excellent Care'],
  ta: ['', 'மேம்படுத்த வேண்டும்', 'சராசரி', 'நல்லது', 'மிக நல்லது', 'மிகவும் சிறப்பான சிகிச்சை'],
} as const;

export function PatientReviewPage({ cms, onGoHome }: PatientReviewPageProps) {
  const { user, signInWithGoogle } = useFirebase();
  const cfg = useMemo(
    () => resolveWhatsAppBillReviewConfig(cms.features.whatsappBillReview),
    [cms.features.whatsappBillReview]
  );

  const queryInfo = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const rawLang = params.get('lang');
    return {
      lang: (rawLang === 'ta' ? 'ta' : 'en') as 'ta' | 'en',
      inv: (params.get('inv') || '').slice(0, 32),
      name: (params.get('name') || '').slice(0, 80),
      service: (params.get('service') || '').slice(0, 80),
      amount: (params.get('amount') || '').slice(0, 16),
    };
  }, []);

  const [reviewLang, setReviewLang] = useState<'ta' | 'en'>(queryInfo.lang);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [patientName, setPatientName] = useState<string>(queryInfo.name);
  const [conditionTag, setConditionTag] = useState<string>(queryInfo.service);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [quote, setQuote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isTa = reviewLang === 'ta';
  const clinicBrand = isTa
    ? cms.clinicProfile.brandName.ta || cms.clinicProfile.brandName.en
    : cms.clinicProfile.brandName.en;
  const currency = cms.deskPortal?.currencySymbol || '₹';
  const activeTags = isTa ? cfg.quickTagsTa : cfg.quickTagsEn;
  const activeStar = hoverRating || rating;
  const safeGoogleUrl = useMemo(() => {
    const resolvedGbp = resolveGoogleBusinessProfileConfig(cms.features.googleBusinessProfile, {
      brandNameEn: cms.clinicProfile.brandName.en,
      brandNameTa: cms.clinicProfile.brandName.ta,
      phone: cms.clinicProfile.phoneValue,
      secondaryPhone: cms.clinicProfile.secondaryPhone,
      address: cms.clinicProfile.locationValue.en,
      mapUrl: cms.clinicProfile.mapUrl,
      googleReviewUrl: cfg.googleReviewUrl,
    });
    return buildGoogleReviewUrl(resolvedGbp);
  }, [cms, cfg.googleReviewUrl]);
  const clinicWaPhone = cfg.clinicWhatsAppNumber.trim() || cms.clinicProfile.phoneValue;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const composedComment = useMemo(() => {
    const tagPrefix = selectedTags.length > 0 ? `${selectedTags.join(', ')}. ` : '';
    return `${tagPrefix}${quote.trim()}`.trim();
  }, [selectedTags, quote]);

  const directWhatsAppFeedbackUrl = useMemo(() => {
    const header = isTa
      ? `⭐ *நோயாளி மதிப்பீடு (${rating}/5)* — ${clinicBrand}`
      : `⭐ *Patient Rating (${rating}/5)* — ${clinicBrand}`;
    const details = [
      queryInfo.inv ? (isTa ? `பில் எண்: ${queryInfo.inv}` : `Bill No: ${queryInfo.inv}`) : '',
      patientName.trim() ? (isTa ? `பெயர்: ${patientName.trim()}` : `Name: ${patientName.trim()}`) : '',
      conditionTag.trim() ? (isTa ? `சிகிச்சை: ${conditionTag.trim()}` : `Treatment: ${conditionTag.trim()}`) : '',
      composedComment ? `\n"${composedComment}"` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return buildWhatsAppSendUrl(clinicWaPhone, cfg.countryCode, `${header}\n${details}`);
  }, [isTa, rating, clinicBrand, queryInfo.inv, patientName, conditionTag, composedComment, clinicWaPhone, cfg.countryCode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const safeName = patientName.trim();
    const safeCondition = conditionTag.trim() || (isTa ? 'பிசியோதெரபி சிகிச்சை' : 'Physiotherapy Care');
    if (safeName.length < 2) {
      setErrorMsg(isTa ? 'தயவுசெய்து உங்கள் பெயரை உள்ளிடவும்.' : 'Please enter your name.');
      return;
    }
    if (composedComment.length < VALIDATION_LIMITS.quoteMin) {
      setErrorMsg(
        isTa
          ? 'தயவுசெய்து குறைந்தபட்சம் ஒரு குறிச் சொல்லையோ அல்லது சிறிய கருத்தையோ பகிரவும் (குறைந்தது 12 எழுத்துகள்).'
          : 'Please pick a quick tag or write at least 12 characters describing your experience.'
      );
      return;
    }

    setSubmitting(true);
    try {
      let currentUser = user;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) {
          setSubmitting(false);
          return;
        }
      }

      const ref = doc(collection(db, 'testimonials'));
      await setDoc(ref, {
        userId: currentUser.uid,
        patientName: safeName.slice(0, 80),
        patientRole: queryInfo.inv ? `Verified Visit · ${queryInfo.inv}`.slice(0, VALIDATION_LIMITS.patientRoleMax) : isTa ? 'நோயாளி' : 'Verified Patient',
        conditionTag: safeCondition.slice(0, VALIDATION_LIMITS.conditionTagMax),
        outcomeMetric:
          rating >= 4
            ? isTa
              ? `${rating}/5 நட்சத்திரம் · திருப்திகரமான சிகிச்சை`
              : `${rating}/5 Stars · Verified Recovery Visit`
            : `${rating}/5 Stars · Patient Feedback`,
        quote: composedComment.slice(0, VALIDATION_LIMITS.quoteMax),
        rating: Math.min(5, Math.max(1, Math.round(rating))),
        status: 'pending',
        language: reviewLang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmitted(true);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'testimonials');
      setErrorMsg(
        isTa
          ? 'மதிப்பீட்டைச் சேமிக்க முடியவில்லை. கீழே WhatsApp வழியாக அனுப்பவும்.'
          : 'Could not save online right now. You can send your feedback directly via WhatsApp below.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8FF] bg-[radial-gradient(ellipse_at_top,_rgba(109,40,217,0.12),_transparent_55%)] text-[#170F26] px-4 py-8 sm:py-12">
      <div className="max-w-xl mx-auto space-y-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4D3F68] hover:text-[#23084E]"
          >
            <ArrowLeft className="w-4 h-4" />
            {isTa ? 'முகப்புப் பக்கம்' : 'Home'}
          </button>

          <div className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E5DDF5] p-1 shadow-xs">
            <Globe2 className="w-3.5 h-3.5 text-[#5B21B6] ml-2 mr-1" />
            <button
              type="button"
              onClick={() => setReviewLang('ta')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                isTa ? 'bg-[#23084E] text-white' : 'text-[#4D3F68] hover:text-[#23084E]'
              }`}
            >
              தமிழ்
            </button>
            <button
              type="button"
              onClick={() => setReviewLang('en')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                !isTa ? 'bg-[#23084E] text-white' : 'text-[#4D3F68] hover:text-[#23084E]'
              }`}
            >
              English
            </button>
          </div>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl bg-white border border-[#E5DDF5] shadow-xl overflow-hidden">
          <div className="bg-gradient-to-br from-[#23084E] via-[#3B0F7A] to-[#6D28D9] px-6 sm:px-8 py-7 text-white text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center font-display font-extrabold text-lg">
              KN
            </div>
            <p className="text-xs font-semibold uppercase tracking-wider text-purple-200">
              {clinicBrand}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold leading-snug">
              {isTa ? cfg.reviewPageHeadingTa : cfg.reviewPageHeadingEn}
            </h1>
            <p className="text-xs sm:text-sm text-purple-100/90 max-w-md mx-auto">
              {isTa ? cfg.thankYouNoteTa : cfg.thankYouNoteEn}
            </p>
          </div>

          {/* Visit Receipt Strip if present */}
          {(queryInfo.inv || queryInfo.service || queryInfo.amount) && (
            <div className="px-6 py-3 bg-[#F4EEFF] border-b border-[#E5DDF5] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-semibold text-[#23084E]">
              {queryInfo.inv && (
                <span>
                  {isTa ? 'பில் எண்:' : 'Bill:'}{' '}
                  <strong className="font-mono text-[#5B21B6]">{queryInfo.inv}</strong>
                </span>
              )}
              {queryInfo.service && <span>{queryInfo.service}</span>}
              {queryInfo.amount && (
                <span className="font-mono text-emerald-700">
                  {currency}
                  {queryInfo.amount} {isTa ? 'செலுத்தப்பட்டது' : 'Paid'}
                </span>
              )}
            </div>
          )}

          {submitted ? (
            <div className="p-8 text-center space-y-5">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-[#23084E]">
                  {isTa ? 'மிக்க நன்றி!' : 'Thank You So Much!'}
                </h2>
                <p className="text-sm text-[#4D3F68] max-w-sm mx-auto">
                  {isTa
                    ? 'உங்கள் மதிப்பீடு வெற்றிகரமாகப் பெறப்பட்டது. மருத்துவர் சரிபார்த்த பின் இணையதளத்தில் வெளியிடப்படும்.'
                    : 'Your rating and review have been received and will appear on our clinic website once reviewed.'}
                </p>
              </div>

              {rating >= 4 && cfg.highRatingRedirectEnabled && safeGoogleUrl && (
                <a
                  href={safeGoogleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-500 text-[#1F0B42] text-sm font-extrabold shadow-md transition"
                >
                  <Star className="w-4 h-4 fill-[#1F0B42]" />
                  {isTa ? 'Google-லும் 5 நட்சத்திரம் வழங்கவும்' : 'Also Share on Google Reviews'}
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}

              <div>
                <button
                  type="button"
                  onClick={onGoHome}
                  className="text-xs font-bold text-[#5B21B6] hover:underline"
                >
                  {isTa ? 'மருத்துவமனை முகப்புப் பக்கத்திற்குச் செல்லவும்' : 'Return to Clinic Website'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="p-6 sm:p-8 space-y-6">
              {/* Star Rating Picker */}
              <div className="text-center space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
                  {isTa ? 'நட்சத்திர மதிப்பீடு தேர்வு செய்க' : 'Tap to Rate Your Visit'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      aria-label={`${star} stars`}
                      className="p-1.5 transition-transform hover:scale-110 active:scale-95"
                    >
                      <Star
                        className={`w-10 h-10 transition-colors ${
                          star <= activeStar
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-[#DDD4F0]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <p className="text-sm font-extrabold text-[#23084E]">
                  {STAR_LABELS[reviewLang][activeStar]} ({activeStar}/5)
                </p>
              </div>

              {/* Smart Routing Banners */}
              {rating >= 4 && cfg.highRatingRedirectEnabled && safeGoogleUrl && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-950">
                    <p className="font-extrabold">
                      {isTa ? 'உங்கள் பாராட்டுக்கு நன்றி! 🙏' : 'Glad you had a great visit! 🙏'}
                    </p>
                    <p className="text-amber-900/80">
                      {isTa
                        ? 'Google-ல் ஒரு நிமிடம் மதிப்பீடு பகிர்ந்தால் பிற நோயாளிகளுக்கு உதவும்.'
                        : 'A quick Google Review helps other patients find trusted care.'}
                    </p>
                  </div>
                  <a
                    href={safeGoogleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-[#1F0B42] text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    {isTa ? 'Google மதிப்பீடு' : 'Rate on Google'}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {rating <= 3 && cfg.lowRatingPrivateFollowup && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-rose-950">
                    <HeartHandshake className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold">
                        {isTa
                          ? 'உங்கள் அனுபவத்தை இன்னும் சிறப்பாக்க விரும்புகிறோம்'
                          : 'We want to make this right for you'}
                      </p>
                      <p className="text-rose-900/80">
                        {isTa
                          ? 'எந்தக் குறையாக இருந்தாலும் நேரடியாக எங்கள் மருத்துவரிடம் WhatsApp-ல் பகிரலாம்.'
                          : 'Share what we can improve directly with our clinic specialist on WhatsApp.'}
                      </p>
                    </div>
                  </div>
                  <a
                    href={directWhatsAppFeedbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {isTa ? 'நேரடி WhatsApp' : 'Message Clinic'}
                  </a>
                </div>
              )}

              {/* Quick Tags */}
              {activeTags.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#4D3F68]">
                    {isTa ? 'விரைவாகத் தேர்வு செய்க (Quick Tags):' : 'What did you appreciate most?'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeTags.map((tag) => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                            active
                              ? 'bg-[#5B21B6] border-[#5B21B6] text-white shadow-xs'
                              : 'bg-[#FAF8FF] border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Name & Treatment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                    {isTa ? 'உங்கள் பெயர் *' : 'Your Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder={isTa ? 'எ.கா: அருண் குமார்' : 'e.g. Arun Kumar'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-sm focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                    {isTa ? 'பெற்ற சிகிச்சை' : 'Treatment Received'}
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.conditionTagMax}
                    value={conditionTag}
                    onChange={(e) => setConditionTag(e.target.value)}
                    placeholder={isTa ? 'எ.கா: முழங்கால் வலி சிகிச்சை' : 'e.g. Knee Pain Rehab'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-sm focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>

              {/* Feedback text */}
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  {isTa ? 'உங்கள் கருத்து (தமிழ் அல்லது English-ல் எழுதலாம்)' : 'Your Review (English or தமிழ்)'}
                </label>
                <textarea
                  rows={3}
                  maxLength={VALIDATION_LIMITS.quoteMax}
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  placeholder={
                    isTa
                      ? 'இன்றைய சிகிச்சை மற்றும் வலி நிவாரணம் குறித்து சில வார்த்தைகள் எழுதுங்கள்...'
                      : 'Tell us about your treatment experience and comfort level...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-sm focus:outline-none focus:border-[#5B21B6] resize-none"
                />
              </div>

              {errorMsg && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2">
                  {errorMsg}
                </p>
              )}

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#32106D] hover:to-[#6D28D9] disabled:opacity-50 text-white text-sm font-extrabold shadow-md inline-flex items-center justify-center gap-2 transition"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? isTa
                      ? 'அனுப்புகிறது...'
                      : 'Submitting...'
                    : isTa
                      ? 'மதிப்பீட்டைச் சமர்ப்பிக்கவும்'
                      : 'Submit Clinic Review'}
                </button>

                {cfg.showDirectWhatsAppFeedback && (
                  <a
                    href={directWhatsAppFeedbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {isTa ? 'WhatsApp-ல் அனுப்பு' : 'Send via WhatsApp'}
                  </a>
                )}
              </div>

              <p className="text-[11px] text-center text-[#6A5A86]">
                {isTa
                  ? 'இணையதளத்தில் மதிப்பீட்டைப் பதிய Google உள்நுழைவு தேவை. உள்நுழைவு இன்றி WhatsApp வழியாகவும் அனுப்பலாம்.'
                  : 'Google sign-in is used only to verify website reviews. You can also send feedback instantly via WhatsApp without signing in.'}
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
