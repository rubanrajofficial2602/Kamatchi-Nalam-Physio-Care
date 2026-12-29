import { FormEvent, useEffect, useState } from 'react';
import { MessageSquarePlus, Star, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { Language } from '../data/clinicData';
import { ManagedTestimonial } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';
import {
  db,
  handleFirestoreError,
  OperationType,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';

export interface FirestoreTestimonial {
  id: string;
  userId: string;
  patientName: string;
  patientRole: string;
  conditionTag: string;
  outcomeMetric: string;
  quote: string;
  rating: number;
  status: 'pending' | 'approved' | 'hidden';
  language: Language;
  createdAt?: { toMillis?: () => number };
}

interface TestimonialsSectionProps {
  lang: Language;
  t: UITranslations;
  showcaseTestimonials: ManagedTestimonial[];
  enableSubmission: boolean;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function TestimonialsSection({
  lang,
  t,
  showcaseTestimonials,
  enableSubmission,
}: TestimonialsSectionProps) {
  const { user, signInWithGoogle } = useFirebase();
  const [approvedDocs, setApprovedDocs] = useState<FirestoreTestimonial[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [patientName, setPatientName] = useState('');
  const [patientRole, setPatientRole] = useState('');
  const [conditionTag, setConditionTag] = useState('');
  const [outcomeMetric, setOutcomeMetric] = useState('');
  const [quote, setQuote] = useState('');
  const [rating, setRating] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'testimonials'),
      where('status', '==', 'approved'),
      limit(20)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const docs: FirestoreTestimonial[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreTestimonial, 'id'>),
        }));
        docs.sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setApprovedDocs(docs);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'testimonials');
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (user?.displayName && !patientName) {
      setPatientName(user.displayName.slice(0, 80));
    }
  }, [user, patientName]);

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (
      patientName.trim().length < 2 ||
      conditionTag.trim().length < 2 ||
      quote.trim().length < VALIDATION_LIMITS.quoteMin
    ) {
      setErrorMsg('Please provide your name, treated condition, and at least 12 characters describing your recovery.');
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
        patientName: patientName.trim().slice(0, 80),
        patientRole: patientRole.trim().slice(0, VALIDATION_LIMITS.patientRoleMax) || 'Verified Patient',
        conditionTag: conditionTag.trim().slice(0, VALIDATION_LIMITS.conditionTagMax),
        outcomeMetric: outcomeMetric.trim().slice(0, VALIDATION_LIMITS.outcomeMetricMax) || 'Measured Mobility Improvement',
        quote: quote.trim().slice(0, VALIDATION_LIMITS.quoteMax),
        rating: Math.min(5, Math.max(1, Math.round(rating))),
        status: 'pending',
        language: lang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmittedSuccess(true);
      setQuote('');
      setConditionTag('');
      setOutcomeMetric('');
      setShowForm(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'testimonials');
    } finally {
      setSubmitting(false);
    }
  };

  const activeShowcase = showcaseTestimonials.filter((item) => item.enabled !== false);

  return (
    <section
      id="testimonials"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto border-t border-[#E5DDF5]"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#5B21B6] mb-2">
            {t.testimonials.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] text-balance mb-3">
            {t.testimonials.heading}
          </h2>
          <p className="text-base text-[#4D3F68] leading-relaxed">
            {t.testimonials.subheading}
          </p>
        </div>

        {enableSubmission && (
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              setSubmittedSuccess(false);
              setShowForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-sm font-semibold text-[#23084E] rounded-lg transition-colors self-start lg:self-auto whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4 text-[#5B21B6]" />
            {t.testimonials.shareBtn}
          </motion.button>
        )}
      </motion.div>

      {submittedSuccess && (
        <div className="mb-8 flex items-center gap-2.5 p-4 rounded-xl bg-[#F3EEFC] border border-[#5B21B6]/30 text-sm text-[#23084E]">
          <CheckCircle2 className="w-4 h-4 text-[#5B21B6] shrink-0" />
          <span>{t.testimonials.reviewSuccess}</span>
        </div>
      )}

      <AnimatePresence>
        {showForm && enableSubmission && (
          <motion.form
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            onSubmit={(e) => void handleSubmitReview(e)}
            className="mb-10 bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 max-w-3xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              {t.testimonials.submitTitle}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                maxLength={80}
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder={t.booking.fullName}
                className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
              />
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.patientRoleMax}
                value={patientRole}
                onChange={(e) => setPatientRole(e.target.value)}
                placeholder={t.testimonials.rolePlaceholder}
                className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
              />
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.conditionTagMax}
                value={conditionTag}
                onChange={(e) => setConditionTag(e.target.value)}
                placeholder={t.testimonials.conditionPlaceholder}
                className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
              />
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.outcomeMetricMax}
                value={outcomeMetric}
                onChange={(e) => setOutcomeMetric(e.target.value)}
                placeholder={t.testimonials.outcomePlaceholder}
                className="px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
              />
            </div>

            <textarea
              rows={3}
              required
              maxLength={VALIDATION_LIMITS.quoteMax}
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              placeholder={t.testimonials.quotePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6] resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#4D3F68]">Rating:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`Rate ${n} stars`}
                    className="p-1"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        n <= rating
                          ? 'fill-amber-500 text-amber-500'
                          : 'text-purple-200'
                      }`}
                    />
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {submitting ? 'Submitting...' : t.testimonials.submitReviewBtn}
              </button>
            </div>
            {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}
          </motion.form>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {approvedDocs.map((docItem, idx) => (
          <motion.article
            key={docItem.id}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.35, delay: idx * 0.05, ease: EASE_OUT }}
            whileHover={{ y: -3 }}
            className="bg-white border border-[#E5DDF5] hover:border-[#7C3AED] rounded-3xl p-7 sm:p-8 flex flex-col justify-between shadow-xs hover:shadow-md hover:shadow-[#23084E]/5 transition-all"
          >
            <div>
              <div className="flex items-center justify-between gap-3 text-xs text-[#4D3F68] mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-[#5B21B6] truncate">
                    {docItem.conditionTag}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#F4EEFF] text-[#5B21B6] text-[10px] font-bold shrink-0">
                    {docItem.language === 'ta'
                      ? 'தமிழ்'
                      : docItem.language === 'hi'
                        ? 'हिन्दी'
                        : 'English'}
                  </span>
                </div>
                <span className="font-mono tabular-nums shrink-0">
                  {docItem.rating}.0 / 5.0
                </span>
              </div>
              <p className="text-sm sm:text-base text-[#170F26] leading-relaxed mb-6">
                &ldquo;{docItem.quote}&rdquo;
              </p>
            </div>
            <div className="pt-4 border-t border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-[#23084E]">
                  {docItem.patientName}
                </div>
                <div className="text-xs text-[#4D3F68]">
                  {docItem.patientRole}
                </div>
              </div>
              <div className="text-xs font-mono text-[#5B21B6]">
                {docItem.outcomeMetric}
              </div>
            </div>
          </motion.article>
        ))}

        {activeShowcase.map((item, idx) => (
          <motion.article
            key={item.id}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.35, delay: idx * 0.05, ease: EASE_OUT }}
            whileHover={{ y: -3 }}
            className="bg-white border border-[#E5DDF5] hover:border-[#7C3AED] rounded-3xl p-7 sm:p-8 flex flex-col justify-between shadow-xs hover:shadow-md hover:shadow-[#23084E]/5 transition-all"
          >
            <div>
              <div className="flex items-center justify-between gap-3 text-xs text-[#4D3F68] mb-4">
                <span className="font-semibold text-[#5B21B6]">
                  {item.conditionTag[lang]}
                </span>
                <span className="font-mono tabular-nums">
                  {item.rating}.0 / 5.0 · {item.dateLabel}
                </span>
              </div>
              <p className="text-sm sm:text-base text-[#170F26] leading-relaxed mb-6">
                &ldquo;{item.quote[lang]}&rdquo;
              </p>
            </div>
            <div className="pt-4 border-t border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-[#23084E]">
                  {item.patientName}
                </div>
                <div className="text-xs text-[#4D3F68]">
                  {item.patientRole[lang]}
                </div>
              </div>
              <div className="text-xs font-mono text-[#5B21B6]">
                {item.outcomeMetric[lang]}
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
