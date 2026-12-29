import { useEffect, useState } from 'react';
import { Clock, ExternalLink, Mail, MapPin, Phone } from 'lucide-react';
import { motion } from 'motion/react';
import { CLINIC_IMAGES, Language } from '../data/clinicData';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';

interface SpecialistSectionProps {
  lang: Language;
  t: UITranslations;
  cms: ClinicCmsConfig;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function SpecialistSection({ lang, t, cms }: SpecialistSectionProps) {
  const [imgError, setImgError] = useState(false);
  const specialistSrc = cms.media?.specialist || CLINIC_IMAGES.specialist;

  useEffect(() => {
    setImgError(false);
  }, [specialistSrc]);

  const secondaryPhone = cms.clinicProfile.secondaryPhone?.trim();
  const clinicEmail = cms.clinicProfile.clinicEmail?.trim();
  const mapUrl = cms.clinicProfile.mapUrl?.trim();

  return (
    <section
      id="specialist"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.18 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="bg-white border border-[#E5DDF5] rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm shadow-[#23084E]/5 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch"
      >
        <div className="lg:col-span-5">
          <div className="h-full min-h-[280px] sm:min-h-[360px] rounded-2xl overflow-hidden border border-[#D5C7F2] bg-[#F3EEFC] shadow-lg shadow-[#23084E]/10">
            {!imgError ? (
              <img
                src={specialistSrc}
                alt={cms.clinicProfile.specialistName[lang]}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-8 bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white text-center font-display text-xl font-semibold">
                {cms.clinicProfile.specialistName[lang]}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between py-1">
          <div>
            <p className="text-xs font-semibold text-[#5B21B6] tracking-wide mb-2">
              {t.specialist.eyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] mb-2">
              {cms.clinicProfile.specialistName[lang]}
            </h2>
            <p className="text-sm font-medium text-[#5B21B6] mb-6">
              {cms.clinicProfile.specialistCredentials[lang]}
            </p>
            <p className="text-base text-[#4D3F68] leading-relaxed mb-8">
              {cms.clinicProfile.specialistBio[lang]}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              {t.specialist.pillars.map((pillar, idx) => (
                <motion.div
                  key={idx}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.15 }}
                  className="bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#7C3AED] rounded-2xl p-5 transition-colors"
                >
                  <h3 className="font-display text-base font-bold text-[#23084E] mb-1.5">
                    {pillar.title}
                  </h3>
                  <p className="text-sm text-[#4D3F68] leading-relaxed">
                    {pillar.detail}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-6 border-t border-[#E5DDF5]">
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-[#23084E]">
                  {t.specialist.hoursTitle}
                </div>
                <div className="text-xs text-[#4D3F68] mt-0.5 tabular-nums leading-relaxed">
                  {cms.clinicProfile.hoursValue[lang]}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-[#23084E]">
                  {t.specialist.locationTitle}
                </div>
                <div className="text-xs text-[#4D3F68] mt-0.5 leading-relaxed">
                  {cms.clinicProfile.locationValue[lang]}
                </div>
                {mapUrl && (
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6] hover:text-[#23084E] mt-1"
                  >
                    <span>Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Phone className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-[#23084E]">
                  {t.specialist.phoneTitle}
                </div>
                <div className="text-xs text-[#4D3F68] mt-0.5 font-mono tabular-nums">
                  {cms.clinicProfile.phoneValue}
                </div>
                {secondaryPhone && (
                  <div className="text-xs text-[#4D3F68] mt-0.5 font-mono tabular-nums">
                    {secondaryPhone}
                  </div>
                )}
                {clinicEmail && (
                  <div className="flex items-center gap-1 text-[11px] text-[#4D3F68] mt-1">
                    <Mail className="w-3 h-3 text-[#5B21B6] shrink-0" />
                    <span className="truncate">{clinicEmail}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
