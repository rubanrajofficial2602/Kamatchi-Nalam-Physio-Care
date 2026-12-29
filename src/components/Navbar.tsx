import { useEffect, useState } from 'react';
import { CalendarCheck, Globe, LogOut, Menu, UserCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINIC_IMAGES, Language } from '../data/clinicData';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';
import { useFirebase } from '../contexts/FirebaseContext';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  t: UITranslations;
  cms: ClinicCmsConfig;
  activeSection?: string;
  nalamCourseCount?: number;
  onNavigateSection: (sectionId: string) => void;
  onOpenMyBookings: () => void;
}

export function Navbar({
  lang,
  onChangeLang,
  t,
  cms,
  activeSection,
  nalamCourseCount = 0,
  onNavigateSection,
  onOpenMyBookings,
}: NavbarProps) {
  const { user, signInWithGoogle, signOutUser } = useFirebase();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const logoSrc = cms.media?.logo || CLINIC_IMAGES.logo;

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 14);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const nalamCourseLabel =
    lang === 'ta' ? 'நலம் கோர்ஸ்' : lang === 'hi' ? 'नलम कोर्स' : 'Nalam Course';

  const navItems = [
    { id: 'services', label: t.nav.services, visible: true },
    { id: 'body-map', label: t.nav.bodyMap, visible: cms.features.enableBodyMap },
    { id: 'fracture-rehab', label: t.nav.fractureRehab, visible: cms.features.enableFractureRehab },
    { id: 'nalam-course', label: nalamCourseLabel, visible: cms.features.enableNalamCourse !== false },
    { id: 'testimonials', label: t.nav.testimonials, visible: cms.features.enableTestimonials },
    { id: 'specialist', label: t.nav.specialist, visible: true },
  ].filter((item) => item.visible);

  const languageOptions = (
    [
      { code: 'en', label: 'EN', fullLabel: 'English' },
      { code: 'ta', label: 'தமிழ்', fullLabel: 'தமிழ்' },
      { code: 'hi', label: 'हिं', fullLabel: 'हिन्दी' },
    ] as const
  ).filter((opt) => cms.features.enabledLanguages[opt.code]);

  const handleLinkClick = (id: string) => {
    setMobileOpen(false);
    onNavigateSection(id);
  };

  const handleMyBookingsClick = () => {
    setMobileOpen(false);
    onOpenMyBookings();
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-200 border-b ${
        scrolled
          ? 'bg-white/95 backdrop-blur-xl border-[#D5C7F2] shadow-sm shadow-[#23084E]/5'
          : 'bg-white/90 backdrop-blur-md border-[#E5DDF5]'
      }`}
    >
      <div className="max-w-[1280px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3 xl:gap-5">
        {/* Zone 1: Clinic Logo + Adaptive Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B21B6]"
        >
          {!logoError ? (
            <img
              src={logoSrc}
              alt={`${cms.clinicProfile.brandName[lang]} Logo`}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-contain bg-white border border-[#D5C7F2] p-0.5 shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
          ) : null}
          <span className="font-display text-sm sm:text-base xl:text-lg font-bold tracking-tight text-[#23084E] truncate lg:max-w-[190px] xl:max-w-none">
            {cms.clinicProfile.brandName[lang]}
          </span>
        </a>

        {/* Zone 2: Laptop & Desktop Inline Nav Links (1024px+) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-xs xl:text-[13px] font-medium text-[#4D3F68] shrink-0"
        >
          {navItems.map((item) => {
            const isActiveCourse = item.id === 'nalam-course' && activeSection === 'courses';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleLinkClick(item.id)}
                className={`relative inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap shrink-0 py-1.5 group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B21B6] ${
                  isActiveCourse
                    ? 'text-[#5B21B6] font-bold'
                    : 'hover:text-[#23084E]'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'nalam-course' && nalamCourseCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#F3EEFC] text-[#5B21B6] font-mono text-[10px] font-bold leading-none">
                    {nalamCourseCount}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-0.5 bg-[#5B21B6] origin-left transition-transform duration-200 rounded-full ${
                    isActiveCourse ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Top-bar Language Switcher, Patient Sign In / My Appointments, Book Now & Mobile/Tablet Drawer */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Language Switcher visible directly in top bar on Tablet / Laptop / Desktop */}
          {languageOptions.length > 1 && (
            <div
              role="group"
              aria-label={t.utility.languageLabel}
              className="hidden sm:inline-flex items-center p-0.5 bg-[#F3EEFC] rounded-xl border border-[#E5DDF5]"
            >
              <Globe className="w-3.5 h-3.5 text-[#5B21B6] ml-1.5 mr-0.5 shrink-0 hidden xl:block" aria-hidden="true" />
              {languageOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLang(opt.code)}
                  title={opt.fullLabel}
                  aria-pressed={lang === opt.code}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    lang === opt.code
                      ? 'bg-white text-[#23084E] shadow-xs'
                      : 'text-[#4D3F68] hover:text-[#23084E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Sign In OR My Appointments + Sign Out in Top Bar */}
          {user ? (
            <div className="hidden md:flex items-center gap-1.5">
              {cms.features.enableOnlineBooking && (
                <button
                  type="button"
                  onClick={handleMyBookingsClick}
                  className="inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2 text-xs font-semibold text-[#23084E] bg-[#FAF8FF] border border-[#D5C7F2] rounded-xl hover:border-[#5B21B6] hover:bg-[#F3EEFC] transition-colors whitespace-nowrap shrink-0"
                >
                  <CalendarCheck className="w-3.5 h-3.5 text-[#5B21B6]" />
                  <span>{t.utility.myBookings}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOutUser()}
                title={t.utility.signOut}
                aria-label={t.utility.signOut}
                className="inline-flex items-center gap-1 px-2 py-2 text-xs font-medium text-[#4D3F68] hover:text-[#23084E] hover:bg-[#FAF8FF] border border-transparent hover:border-[#E5DDF5] rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">{t.utility.signOut}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2 text-xs font-semibold text-[#23084E] bg-white border border-[#E5DDF5] rounded-xl hover:border-[#5B21B6] hover:bg-[#FAF8FF] transition-colors whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#5B21B6]" />
              <span>{t.utility.signIn}</span>
            </button>
          )}

          <PWAInstallButton variant="navbar" label="Install App" />

          {cms.features.enableOnlineBooking && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15 }}
              onClick={() => handleLinkClick('booking')}
              className="hidden sm:inline-flex items-center justify-center px-3.5 xl:px-4 py-2 text-xs xl:text-sm font-semibold text-white bg-gradient-to-r from-[#23084E] via-[#4C1D95] to-[#6D28D9] hover:from-[#1B063D] hover:to-[#5B21B6] rounded-xl shadow-sm shadow-[#5B21B6]/20 transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6]"
            >
              {t.nav.bookNow}
            </motion.button>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#E5DDF5] bg-white text-[#23084E] hover:bg-[#FAF8FF] transition-colors shrink-0"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Animated Mobile & Tablet Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden border-t border-[#E5DDF5] bg-white px-4 py-4 space-y-3 shadow-lg max-h-[calc(100dvh-4rem)] overflow-y-auto"
          >
            {/* Mobile Language Selector */}
            {languageOptions.length > 1 && (
              <div className="sm:hidden flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5DDF5]">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D3F68]">
                  <Globe className="w-3.5 h-3.5 text-[#5B21B6]" />
                  {t.utility.languageLabel}
                </span>
                <div className="inline-flex items-center p-1 bg-[#F3EEFC] rounded-xl border border-[#E5DDF5]">
                  {languageOptions.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => onChangeLang(opt.code)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors min-h-[36px] ${
                        lang === opt.code
                          ? 'bg-white text-[#23084E] shadow-xs'
                          : 'text-[#4D3F68]'
                      }`}
                    >
                      {opt.fullLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mobile & Small Tablet Sign In / My Appointments Controls */}
            <div className="md:hidden flex flex-wrap items-center gap-2 pb-3 border-b border-[#E5DDF5]">
              {user ? (
                <>
                  {cms.features.enableOnlineBooking && (
                    <button
                      type="button"
                      onClick={handleMyBookingsClick}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#23084E] bg-[#FAF8FF] border border-[#D5C7F2] rounded-xl min-h-[44px]"
                    >
                      <CalendarCheck className="w-3.5 h-3.5 text-[#5B21B6]" />
                      {t.utility.myBookings}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void signOutUser();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#4D3F68] border border-[#E5DDF5] rounded-xl min-h-[44px]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t.utility.signOut}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signInWithGoogle();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#23084E] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl min-h-[44px]"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#5B21B6]" />
                  {t.utility.signIn}
                </button>
              )}
            </div>

            <div className="space-y-1">
              {navItems.map((item) => {
                const isActiveCourse = item.id === 'nalam-course' && activeSection === 'courses';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleLinkClick(item.id)}
                    className={`w-full text-left px-3 py-3 text-sm rounded-xl transition-colors min-h-[44px] flex items-center justify-between ${
                      isActiveCourse
                        ? 'bg-[#F3EEFC] text-[#5B21B6] font-bold'
                        : 'font-medium text-[#170F26] hover:bg-[#FAF8FF]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.id === 'nalam-course' && nalamCourseCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#5B21B6] text-white font-mono text-[11px] font-bold">
                        {nalamCourseCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <PWAInstallButton variant="inline" label="Install Desktop / Mobile App" />

            {cms.features.enableOnlineBooking && (
              <button
                type="button"
                onClick={() => handleLinkClick('booking')}
                className="w-full px-4 py-3 text-sm font-semibold text-white bg-gradient-to-r from-[#23084E] to-[#6D28D9] rounded-xl transition-colors text-center min-h-[44px]"
              >
                {t.nav.bookNow}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
