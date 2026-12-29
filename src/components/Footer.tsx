import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { CLINIC_IMAGES, Language } from '../data/clinicData';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';

interface FooterProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  t: UITranslations;
  cms: ClinicCmsConfig;
  onNavigateSection: (id: string) => void;
}

export function Footer({
  lang,
  onChangeLang,
  t,
  cms,
  onNavigateSection,
}: FooterProps) {
  const [logoError, setLogoError] = useState(false);
  const logoSrc = cms.media?.logo || CLINIC_IMAGES.logo;

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  const languageOptions = (
    [
      { code: 'en', label: 'English' },
      { code: 'ta', label: 'தமிழ்' },
      { code: 'hi', label: 'हिन्दी' },
    ] as const
  ).filter((opt) => cms.features.enabledLanguages[opt.code]);

  return (
    <footer className="bg-gradient-to-b from-[#23084E] to-[#170536] text-purple-100 border-t border-white/10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-12 pb-20 sm:pb-12">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-8 pb-8 border-b border-white/15">
          <div className="flex items-center gap-4 max-w-md">
            {!logoError && (
              <img
                src={logoSrc}
                alt={`${cms.clinicProfile.brandName[lang]} Logo`}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-14 h-14 rounded-full object-contain bg-white p-1 shrink-0"
              />
            )}
            <div>
              <div className="font-display text-xl font-bold text-white mb-1.5">
                {cms.clinicProfile.brandName[lang]}
              </div>
              <p className="text-sm text-purple-200 leading-relaxed">
                {t.footer.tagline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm">
            <button
              type="button"
              onClick={() => onNavigateSection('services')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t.nav.services}
            </button>
            {cms.features.enableFractureRehab && (
              <button
                type="button"
                onClick={() => onNavigateSection('fracture-rehab')}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                {t.nav.fractureRehab}
              </button>
            )}
            {cms.features.enableOnlineBooking && (
              <button
                type="button"
                onClick={() => onNavigateSection('booking')}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                {t.nav.bookNow}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateSection('specialist')}
              className="hover:text-white transition-colors whitespace-nowrap"
            >
              {t.nav.specialist}
            </button>
          </div>
        </div>

        <div className="py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-purple-200">
          <span>{cms.clinicProfile.hoursValue[lang]}</span>
          <span>{cms.clinicProfile.locationValue[lang]}</span>
          <span className="font-mono text-white">
            {cms.clinicProfile.phoneValue}
            {cms.clinicProfile.secondaryPhone
              ? ` · ${cms.clinicProfile.secondaryPhone}`
              : ''}
          </span>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-purple-300">
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-purple-300 shrink-0" />
            <span>{t.footer.rights}</span>
          </p>

          {languageOptions.length > 1 && (
            <div className="flex items-center gap-3 sm:pr-44">
              {languageOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLang(opt.code)}
                  className={`px-2 py-1 rounded transition-colors ${
                    lang === opt.code
                      ? 'text-white bg-white/15 font-medium'
                      : 'text-purple-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
