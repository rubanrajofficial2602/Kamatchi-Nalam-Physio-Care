import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { CLINIC_IMAGES, Language } from '../data/clinicData';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';

interface HeroSectionProps {
  lang: Language;
  t: UITranslations;
  cms: ClinicCmsConfig;
  onBookClick: () => void;
  onExploreBodyMap: () => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function HeroSection({
  lang,
  t,
  cms,
  onBookClick,
  onExploreBodyMap,
}: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const heroImgSrc = cms.media?.hero || CLINIC_IMAGES.hero;
  const logoSrc = cms.media?.logo || CLINIC_IMAGES.logo;

  useEffect(() => {
    setImgError(false);
  }, [heroImgSrc]);

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  return (
    <section
      id="top"
      className="relative overflow-hidden pt-6 sm:pt-10 lg:pt-12 pb-12 sm:pb-16 lg:pb-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      {/* Subtle Ambient Architectural Violet Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[420px] bg-[radial-gradient(ellipse_at_center,_rgba(124,58,237,0.12),_transparent_70%)] -z-10"
      />

      {/* 2-Column Balanced Hero Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_OUT }}
          className="lg:col-span-6 flex flex-col justify-between py-2"
        >
          <div>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05, ease: EASE_OUT }}
              className="flex items-center gap-3 mb-5"
            >
              <span className="h-px w-8 bg-[#5B21B6]" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-semibold text-[#5B21B6] tracking-wide">
                {cms.clinicProfile.kicker[lang]}
              </p>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: EASE_OUT }}
              className="font-display text-[clamp(2rem,4.1vw,3.85rem)] font-bold leading-[1.07] tracking-tight text-[#23084E] text-balance mb-5 sm:mb-6"
            >
              {cms.clinicProfile.heroHeadline[lang]}
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.16, ease: EASE_OUT }}
              className="text-sm sm:text-base lg:text-lg text-[#4D3F68] leading-relaxed max-w-xl mb-7 sm:mb-8"
            >
              {cms.clinicProfile.heroSubhead[lang]}
            </motion.p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.22, ease: EASE_OUT }}
            className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 sm:gap-4 pt-2"
          >
            {cms.features.enableOnlineBooking && (
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.15 }}
                onClick={onBookClick}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 py-3.5 sm:py-4 bg-gradient-to-r from-[#23084E] via-[#4C1D95] to-[#6D28D9] hover:from-[#1B063D] hover:to-[#5B21B6] text-white text-sm sm:text-base font-semibold rounded-2xl shadow-lg shadow-[#5B21B6]/20 transition-all duration-150 whitespace-nowrap shrink-0 min-h-[48px]"
              >
                {t.hero.primaryCta}
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            )}
            {cms.features.enableBodyMap && (
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.15 }}
                onClick={onExploreBodyMap}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 sm:py-4 bg-white hover:bg-[#F3EEFC] text-[#23084E] border border-[#D5C7F2] text-sm sm:text-base font-semibold rounded-2xl transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[48px]"
              >
                {t.hero.secondaryCta}
              </motion.button>
            )}
          </motion.div>
        </motion.div>

        {/* Hero Visual Frame with Dynamic Biomechanical Goniometer Arc & Logo Crest */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.12, ease: EASE_OUT }}
          className="lg:col-span-6 flex relative"
        >
          {/* Animated Biomechanical Joint-Flexion Arc Backdrop */}
          <motion.svg
            aria-hidden="true"
            viewBox="0 0 220 220"
            className="hidden sm:block pointer-events-none absolute -top-7 -right-7 w-40 h-40 text-[#7C3AED]/25 z-0"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 28, ease: 'linear' }}
          >
            <circle
              cx="110"
              cy="110"
              r="98"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="10 8"
            />
            <circle
              cx="110"
              cy="110"
              r="76"
              fill="none"
              stroke="#5B21B6"
              strokeOpacity="0.25"
              strokeWidth="2"
              strokeDasharray="52 140"
            />
          </motion.svg>

          <div className="relative z-10 w-full min-h-[260px] sm:min-h-[360px] lg:min-h-[460px] rounded-2xl sm:rounded-3xl overflow-hidden border border-[#D5C7F2] bg-[#F3EEFC] shadow-xl shadow-[#23084E]/12">
            {!imgError ? (
              <img
                src={heroImgSrc}
                alt="Kamatchi Nalam Physio Care modern orthopedic rehabilitation suite"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full lg:h-full object-cover object-[22%_center]"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#23084E] to-[#4C1D95] text-white">
                <p className="font-display text-2xl font-semibold mb-2">
                  {cms.clinicProfile.brandName[lang]}
                </p>
                <p className="text-sm text-purple-100 max-w-sm">
                  {cms.clinicProfile.heroImageCaption[lang]}
                </p>
              </div>
            )}

            {/* Official Clinic Emblem Overlay */}
            {!logoError && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.35, ease: EASE_OUT }}
                className="absolute top-5 right-5 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 border border-[#E5DDF5] p-1 shadow-md flex items-center justify-center"
              >
                <img
                  src={logoSrc}
                  alt={`${cms.clinicProfile.brandName[lang]} Crest`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain rounded-full"
                />
              </motion.div>
            )}

            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#19053B]/95 via-[#23084E]/55 to-transparent p-6 sm:p-7">
              <p className="text-sm font-medium text-white">
                {cms.clinicProfile.heroImageCaption[lang]}
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Full-width Architectural 4-Column Proof Strip */}
      <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cms.clinicProfile.heroMetrics.map((metric, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -3 }}
            transition={{ duration: 0.35, delay: 0.2 + idx * 0.06, ease: EASE_OUT }}
            className="bg-white border border-[#E5DDF5] hover:border-[#7C3AED] rounded-2xl p-5 sm:p-6 shadow-xs transition-all"
          >
            <div className="font-mono text-2xl sm:text-3xl font-bold text-[#5B21B6] tabular-nums mb-1.5">
              {metric.value}
            </div>
            <div className="text-xs sm:text-sm text-[#4D3F68] leading-snug">
              {metric.label[lang]}
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
