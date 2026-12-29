import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINIC_IMAGES, FracturePhase, Language } from '../data/clinicData';
import { ClinicMediaConfig } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';

interface FractureRehabSectionProps {
  lang: Language;
  t: UITranslations;
  phases: FracturePhase[];
  media?: ClinicMediaConfig;
  enableTriageEstimator: boolean;
  painScore: number;
  isPostFracture: boolean;
  onChangePainScore: (score: number) => void;
  onChangePostFracture: (val: boolean) => void;
  onApplyToBooking: () => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function FractureRehabSection({
  lang,
  t,
  phases,
  media,
  enableTriageEstimator,
  painScore,
  isPostFracture,
  onChangePainScore,
  onChangePostFracture,
  onApplyToBooking,
}: FractureRehabSectionProps) {
  const [activePhaseIdx, setActivePhaseIdx] = useState(0);
  const [imgError, setImgError] = useState(false);
  const fractureImgSrc = media?.fractureRehab || CLINIC_IMAGES.fractureRehab;

  useEffect(() => {
    setImgError(false);
  }, [fractureImgSrc]);

  const safePhases = phases.length > 0 ? phases : [];
  const activePhase = safePhases[activePhaseIdx] || safePhases[0];
  if (!activePhase) return null;

  const progressPct = Math.round(((activePhaseIdx + 1) / safePhases.length) * 100);

  return (
    <section
      id="fracture-rehab"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start mb-12"
      >
        <div className="lg:col-span-7">
          <p className="text-xs font-semibold text-[#5B21B6] tracking-wide mb-2">
            {t.fracture.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] text-balance mb-4">
            {t.fracture.heading}
          </h2>
          <p className="text-base text-[#4D3F68] leading-relaxed max-w-2xl mb-4">
            {t.fracture.subheading}
          </p>
          <p className="text-xs font-medium text-[#5B21B6] font-mono">
            {t.fracture.badgeNote}
          </p>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-3xl overflow-hidden border border-[#D5C7F2] bg-[#F3EEFC] aspect-[4/3] shadow-lg shadow-[#23084E]/10">
            {!imgError ? (
              <img
                src={fractureImgSrc}
                alt="Post-fracture orthopedic bone rehabilitation beside parallel bars"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-6 bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white text-center font-display font-semibold">
                {t.fracture.heading}
              </div>
            )}
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div
          className={`${
            enableTriageEstimator ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-[#E5DDF5] rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-sm shadow-[#23084E]/5`}
        >
          <div>
            {/* Animated Bone Union Progress Rail */}
            <div className="mb-6">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#5B21B6] mb-1.5">
                <span>BONE REMODELING PROTOCOL PROGRESSION</span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#F3EEFC] overflow-hidden">
                <motion.div
                  animate={{ width: `${progressPct}%` }}
                  transition={{ duration: 0.35, ease: EASE_OUT }}
                  className="h-full bg-gradient-to-r from-[#5B21B6] to-[#7C3AED] rounded-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-8">
              {safePhases.map((p, idx) => {
                const active = idx === activePhaseIdx;
                return (
                  <button
                    key={p.phase + idx}
                    type="button"
                    onClick={() => setActivePhaseIdx(idx)}
                    className={`relative p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'text-white border-[#23084E]'
                        : 'bg-[#FAF8FF] text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="fracturePhaseBg"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute inset-0 bg-gradient-to-br from-[#23084E] to-[#5B21B6] rounded-[11px]"
                      />
                    )}
                    <div className="relative z-10 font-mono text-xs font-semibold tabular-nums mb-0.5">
                      {p.phase}
                    </div>
                    <div
                      className={`relative z-10 text-xs truncate ${
                        active ? 'text-purple-200' : 'text-[#4D3F68]'
                      }`}
                    >
                      {p.weeks[lang]}
                    </div>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activePhase.phase}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
              >
                <div className="text-xs font-mono text-[#5B21B6] mb-2 tabular-nums">
                  {activePhase.phase} · {activePhase.weeks[lang]}
                </div>

                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#23084E] mb-3">
                  {activePhase.title[lang]}
                </h3>

                <p className="text-sm sm:text-base text-[#4D3F68] leading-relaxed mb-6">
                  {activePhase.summary[lang]}
                </p>

                <div className="pt-5 border-t border-[#E5DDF5] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activePhase.milestones.map((m, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 text-sm font-medium text-[#170F26]"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#5B21B6] shrink-0" />
                      <span>{m[lang]}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {enableTriageEstimator && (
          <div className="lg:col-span-5 bg-gradient-to-br from-[#F3EEFC] to-white border border-[#D5C7F2] rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-sm shadow-[#23084E]/5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#23084E] mb-2">
                <ShieldAlert className="w-4 h-4 text-[#5B21B6]" />
                <span>{t.fracture.triageTitle}</span>
              </div>
              <p className="text-sm text-[#4D3F68] leading-relaxed mb-6">
                {t.fracture.triageSubtitle}
              </p>

              <div className="mb-6 bg-white border border-[#E5DDF5] rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <label
                    htmlFor="triage-pain-slider"
                    className="text-xs font-semibold text-[#170F26]"
                  >
                    {t.fracture.painIntensity}
                  </label>
                  <span className="font-mono text-base font-bold text-[#5B21B6] tabular-nums">
                    {painScore} / 10
                  </span>
                </div>
                <input
                  id="triage-pain-slider"
                  type="range"
                  min={1}
                  max={10}
                  value={painScore}
                  onChange={(e) => onChangePainScore(Number(e.target.value))}
                  className="w-full accent-[#5B21B6] cursor-pointer h-2"
                />
                <div className="flex justify-between text-[11px] text-[#4D3F68] font-mono mt-1.5">
                  <span>1 · Mild</span>
                  <span>5 · Moderate</span>
                  <span>10 · Severe</span>
                </div>
              </div>

              <label className="flex items-start gap-3 p-4 bg-white border border-[#E5DDF5] rounded-xl cursor-pointer mb-6">
                <input
                  type="checkbox"
                  checked={isPostFracture}
                  onChange={(e) => onChangePostFracture(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#5B21B6] rounded shrink-0"
                />
                <span className="text-xs sm:text-sm font-medium text-[#170F26] leading-snug">
                  {t.fracture.isFractureLabel}
                </span>
              </label>
            </div>

            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15 }}
              onClick={onApplyToBooking}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-gradient-to-r from-[#5B21B6] to-[#6D28D9] hover:from-[#4C1D95] hover:to-[#5B21B6] text-white text-sm font-semibold rounded-xl shadow-sm transition-all min-h-[44px]"
            >
              {t.fracture.applyToBooking}
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        )}
      </div>
    </section>
  );
}
