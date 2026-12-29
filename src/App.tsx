import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion, MotionConfig, useScroll, useSpring } from 'motion/react';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Language } from './data/clinicData';
import { ClinicCmsConfig, DEFAULT_CMS_CONFIG } from './data/defaultCmsConfig';
import { TRANSLATIONS, UITranslations } from './data/translations';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { BodyPainExplorer } from './components/BodyPainExplorer';
import { ServicesSection } from './components/ServicesSection';
import { FractureRehabSection } from './components/FractureRehabSection';
import { BookingSection } from './components/BookingSection';
import { RehabToolkitSection } from './components/RehabToolkitSection';
import { NalamCourseSection } from './components/NalamCourseSection';
import { resolveNalamCoursesConfig } from './lib/nalamCourses';
import { PassVerificationModal } from './components/AppointmentPassCard';
import { PhysioLoader, PhysioMotionMotif } from './components/PhysioLoader';
import {
  ParsedPassVerification,
  parsePassVerificationFromUrl,
} from './lib/appointmentPass';
import { TestimonialsSection } from './components/TestimonialsSection';
import { SpecialistSection } from './components/SpecialistSection';
import { Footer } from './components/Footer';
import { GoogleBusinessPublicCard } from './components/GoogleBusinessPublicCard';
import { GoogleBusinessSeoSync } from './components/GoogleBusinessSeoSync';
import { FeatureBroadcastModal } from './components/FeatureBroadcastModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useDeviceProfile } from './hooks/useDeviceProfile';

// Code-split each portal & floating assistant so every route downloads only what it needs
const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const ClinicDeskPortal = lazy(() =>
  import('./components/ClinicDeskPortal').then((m) => ({ default: m.ClinicDeskPortal }))
);
const SuperAdminPortal = lazy(() =>
  import('./components/SuperAdminPortal').then((m) => ({ default: m.SuperAdminPortal }))
);
const PatientReviewPage = lazy(() =>
  import('./components/PatientReviewPage').then((m) => ({ default: m.PatientReviewPage }))
);
const ClinicAiChatbot = lazy(() =>
  import('./components/ClinicAiChatbot').then((m) => ({ default: m.ClinicAiChatbot }))
);
const NalamCoursePortal = lazy(() =>
  import('./components/NalamCoursePortal').then((m) => ({ default: m.NalamCoursePortal }))
);
import {
  areClinicCmsConfigsEqual,
  canSyncWithFirestore,
  mergeClinicCmsPreferNewest,
  readLocalCmsBackup,
  subscribeDeskSettingsCloud,
  subscribePublicClinicCms,
  writeLocalCmsBackup,
} from './lib/clinicFirestoreSync';

function isAdminLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return path === '/admin' || hash === '#/admin' || hash === '#admin';
}

function isClinicDeskLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return (
    path === '/clinic' ||
    path === '/desk' ||
    hash === '#/clinic' ||
    hash === '#clinic' ||
    hash === '#/desk' ||
    hash === '#desk'
  );
}

function isSuperAdminLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return (
    path === '/super-admin' ||
    path === '/superadmin' ||
    hash === '#/super-admin' ||
    hash === '#super-admin' ||
    hash === '#/superadmin' ||
    hash === '#superadmin'
  );
}

function isReviewLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return (
    path === '/review' ||
    path === '/rate' ||
    hash.startsWith('#/review') ||
    hash.startsWith('#review')
  );
}

function isCoursesLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return (
    path === '/courses' ||
    path === '/nalam-course' ||
    hash.startsWith('#/courses') ||
    hash.startsWith('#courses') ||
    hash === '#/nalam-course'
  );
}

function resolvePortalMode(): 'public' | 'admin' | 'clinic' | 'super-admin' | 'review' | 'courses' {
  if (isSuperAdminLocation()) return 'super-admin';
  if (isAdminLocation()) return 'admin';
  if (isClinicDeskLocation()) return 'clinic';
  if (isReviewLocation()) return 'review';
  if (isCoursesLocation()) return 'courses';
  return 'public';
}

function ClinicApp() {
  useDeviceProfile();
  const { authReady, isAdmin, user } = useFirebase();
  const [cms, setCms] = useState<ClinicCmsConfig>(
    () => readLocalCmsBackup() || DEFAULT_CMS_CONFIG
  );
  const cmsRef = useRef<ClinicCmsConfig>(cms);
  cmsRef.current = cms;
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('kn_lang');
    return saved === 'ta' || saved === 'hi' ? saved : 'en';
  });

  const [portalMode, setPortalMode] = useState<'public' | 'admin' | 'clinic' | 'super-admin' | 'review' | 'courses'>(() =>
    resolvePortalMode()
  );
  const [selectedCourseIdForPortal, setSelectedCourseIdForPortal] = useState<string>('');

  const navigatePortal = (target: 'public' | 'clinic' | 'admin' | 'super-admin') => {
    const targetPath =
      target === 'super-admin'
        ? '/super-admin'
        : target === 'admin'
          ? '/admin'
          : target === 'clinic'
            ? '/clinic'
            : '/';
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }
    setPortalMode(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [selectedServiceId, setSelectedServiceId] = useState<string>('neck-pain');
  const [painScore, setPainScore] = useState<number>(5);
  const [isPostFracture, setIsPostFracture] = useState<boolean>(false);
  const [passVerification, setPassVerification] =
    useState<ParsedPassVerification | null>(() =>
      parsePassVerificationFromUrl(window.location.search)
    );

  // Merge CMS-managed sectionCopy & brandName onto static UI translations
  const effectiveT: UITranslations = useMemo(() => {
    const base = TRANSLATIONS[lang];
    const sc = cms.sectionCopy;
    if (!sc) return base;
    return {
      ...base,
      brandName: cms.clinicProfile.brandName[lang] || base.brandName,
      services: {
        ...base.services,
        eyebrow: sc.services?.eyebrow?.[lang] || base.services.eyebrow,
        heading: sc.services?.heading?.[lang] || base.services.heading,
        subheading: sc.services?.subheading?.[lang] || base.services.subheading,
      },
      bodyMap: {
        ...base.bodyMap,
        eyebrow: sc.bodyMap?.eyebrow?.[lang] || base.bodyMap.eyebrow,
        heading: sc.bodyMap?.heading?.[lang] || base.bodyMap.heading,
        subheading: sc.bodyMap?.subheading?.[lang] || base.bodyMap.subheading,
      },
      fracture: {
        ...base.fracture,
        eyebrow: sc.fracture?.eyebrow?.[lang] || base.fracture.eyebrow,
        heading: sc.fracture?.heading?.[lang] || base.fracture.heading,
        subheading: sc.fracture?.subheading?.[lang] || base.fracture.subheading,
        badgeNote: sc.fracture?.badgeNote?.[lang] || base.fracture.badgeNote,
      },
      toolkit: {
        ...base.toolkit,
        eyebrow: sc.toolkit?.eyebrow?.[lang] || base.toolkit.eyebrow,
        heading: sc.toolkit?.heading?.[lang] || base.toolkit.heading,
        subheading: sc.toolkit?.subheading?.[lang] || base.toolkit.subheading,
      },
      booking: {
        ...base.booking,
        eyebrow: sc.booking?.eyebrow?.[lang] || base.booking.eyebrow,
        heading: sc.booking?.heading?.[lang] || base.booking.heading,
        subheading: sc.booking?.subheading?.[lang] || base.booking.subheading,
      },
      testimonials: {
        ...base.testimonials,
        eyebrow: sc.testimonials?.eyebrow?.[lang] || base.testimonials.eyebrow,
        heading: sc.testimonials?.heading?.[lang] || base.testimonials.heading,
        subheading:
          sc.testimonials?.subheading?.[lang] || base.testimonials.subheading,
      },
      specialist: {
        ...base.specialist,
        eyebrow: sc.specialist?.eyebrow?.[lang] || base.specialist.eyebrow,
        name: cms.clinicProfile.specialistName[lang] || base.specialist.name,
        credentials:
          cms.clinicProfile.specialistCredentials[lang] ||
          base.specialist.credentials,
        bio: cms.clinicProfile.specialistBio[lang] || base.specialist.bio,
        pillars:
          Array.isArray(cms.clinicProfile.specialistPillars) &&
          cms.clinicProfile.specialistPillars.length > 0
            ? cms.clinicProfile.specialistPillars.map((p) => ({
                title: p.title[lang],
                detail: p.detail[lang],
              }))
            : base.specialist.pillars,
        hoursTitle:
          cms.clinicProfile.hoursTitle?.[lang] || base.specialist.hoursTitle,
        hoursValue:
          cms.clinicProfile.hoursValue[lang] || base.specialist.hoursValue,
        locationTitle:
          cms.clinicProfile.locationTitle?.[lang] || base.specialist.locationTitle,
        locationValue:
          cms.clinicProfile.locationValue[lang] || base.specialist.locationValue,
        phoneTitle:
          cms.clinicProfile.phoneTitle?.[lang] || base.specialist.phoneTitle,
        phoneValue: cms.clinicProfile.phoneValue || base.specialist.phoneValue,
      },
      footer: {
        ...base.footer,
        tagline: sc.footer?.tagline?.[lang] || base.footer.tagline,
        rights: sc.footer?.rights?.[lang] || base.footer.rights,
      },
    };
  }, [cms, lang]);

  useEffect(() => {
    let active = true;
    const localCms = cmsRef.current;

    // Single ETag-validated fetch to keep server CMS aligned without duplicating Firestore getDoc reads
    fetch('/api/clinic-content')
      .then((res) => (res.ok ? (res.json() as Promise<ClinicCmsConfig>) : null))
      .then((serverCms) => {
        if (!active || !serverCms) return;
        const merged = mergeClinicCmsPreferNewest(
          DEFAULT_CMS_CONFIG,
          localCms,
          serverCms
        );
        if (!areClinicCmsConfigsEqual(cmsRef.current, merged)) {
          setCms(merged);
          writeLocalCmsBackup(merged);
        }
      })
      .catch(() => {
        // Fallback silently to local backup or live Firestore listener
      });

    // Live cross-device listener (served from IndexedDB cache first, deltas only over network)
    const unsubPublic = subscribePublicClinicCms((cloudPublicCms) => {
      if (!active) return;
      const merged = mergeClinicCmsPreferNewest(cmsRef.current, cloudPublicCms);
      if (!areClinicCmsConfigsEqual(cmsRef.current, merged)) {
        setCms(merged);
        writeLocalCmsBackup(merged);
      }
    });

    return () => {
      active = false;
      unsubPublic();
    };
  }, []);

  // Live cross-device listener for clinic Desk & UPI QR settings when specialist Google session is active
  const userUid = user?.uid || '';
  useEffect(() => {
    if (!authReady || !userUid || !canSyncWithFirestore(isAdmin)) return;
    let active = true;

    const unsubDesk = subscribeDeskSettingsCloud((cloudDesk) => {
      if (!active) return;
      const nextCms: ClinicCmsConfig = {
        ...cmsRef.current,
        deskPortal: cloudDesk,
      };
      if (!areClinicCmsConfigsEqual(cmsRef.current, nextCms)) {
        setCms(nextCms);
        writeLocalCmsBackup(nextCms);
      }
    });

    return () => {
      active = false;
      unsubDesk();
    };
  }, [authReady, userUid, isAdmin]);

  // Ensure selected language stays enabled in CMS
  useEffect(() => {
    if (!cms.features.enabledLanguages[lang]) {
      const firstEnabled = (['en', 'ta', 'hi'] as const).find(
        (l) => cms.features.enabledLanguages[l]
      );
      if (firstEnabled) setLang(firstEnabled);
    }
  }, [cms.features.enabledLanguages, lang]);

  useEffect(() => {
    localStorage.setItem('kn_lang', lang);
    document.documentElement.lang = lang;
    document.title = `${cms.clinicProfile.brandName[lang]} — Orthopedic & Post-Fracture Physiotherapy`;
  }, [lang, cms.clinicProfile.brandName]);

  useEffect(() => {
    const syncRoute = () => {
      setPortalMode(resolvePortalMode());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const publishedCourseCount = useMemo(() => {
    const resolved = resolveNalamCoursesConfig(cms.features);
    if (!resolved.enabled) return 0;
    return resolved.courses.filter((c) => c.enabled !== false).length;
  }, [cms.features]);

  const openCoursesPortal = (courseId = '') => {
    setSelectedCourseIdForPortal(courseId);
    setPortalMode('courses');
    window.history.replaceState(null, '', '#/courses');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToSection = (id: string) => {
    if (id === 'nalam-course') {
      openCoursesPortal();
      return;
    }
    if (portalMode === 'courses') {
      setPortalMode('public');
      setSelectedCourseIdForPortal('');
      window.history.replaceState(null, '', '/');
      window.setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 80);
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectServiceForBooking = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    if (serviceId === 'post-fracture-rehab') {
      setIsPostFracture(true);
    }
    scrollToSection('booking');
  };

  const portalFallback = (label: string) => (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF8FF] px-4">
      <PhysioLoader label={label} />
    </div>
  );

  if (portalMode === 'review') {
    return (
      <Suspense fallback={portalFallback('Loading Patient Review Portal...')}>
        <PatientReviewPage
          cms={cms}
          onGoHome={() => navigatePortal('public')}
        />
      </Suspense>
    );
  }

  if (portalMode === 'super-admin') {
    return (
      <>
        <Suspense fallback={portalFallback('Opening Super Admin Console...')}>
          <SuperAdminPortal
            cms={cms}
            onCmsUpdated={setCms}
            onSwitchPortal={navigatePortal}
          />
        </Suspense>
        <PWAInstallButton variant="floating" label="Install App" />
        <OfflineIndicator />
      </>
    );
  }

  if (portalMode === 'admin') {
    return (
      <>
        <Suspense fallback={portalFallback('Opening Admin Portal...')}>
          <AdminPortal
            cms={cms}
            onCmsUpdated={setCms}
            onSwitchPortal={navigatePortal}
          />
        </Suspense>
        <PWAInstallButton variant="floating" label="Install App" />
        <OfflineIndicator />
      </>
    );
  }

  if (portalMode === 'clinic') {
    return (
      <>
        <Suspense fallback={portalFallback('Opening Clinic Desk Portal...')}>
          <ClinicDeskPortal
            cms={cms}
            onCmsUpdated={setCms}
            onSwitchPortal={navigatePortal}
          />
        </Suspense>
        <PWAInstallButton variant="floating" label="Install App" />
        <OfflineIndicator />
      </>
    );
  }

  if (cms.features.maintenanceMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8FF] px-4">
        <div className="max-w-md w-full rounded-3xl bg-white border border-[#E5DDF5] shadow-xl p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#23084E] text-white flex items-center justify-center font-display font-extrabold text-xl">
            KN
          </div>
          <h1 className="font-display text-2xl font-bold text-[#23084E]">
            {cms.clinicProfile.brandName[lang]}
          </h1>
          <p className="text-sm text-[#4D3F68] leading-relaxed">
            {cms.features.maintenanceMessage ||
              'We are performing a brief scheduled upgrade. Please check back shortly or call our clinic helpline.'}
          </p>
          <p className="text-xs font-mono font-bold text-[#5B21B6]">
            Helpline: {cms.clinicProfile.phoneValue}
          </p>
        </div>
      </div>
    );
  }

  const rawAnnouncementUrl = (cms.features.announcementCtaUrl || '').trim();
  const safeAnnouncementUrl =
    rawAnnouncementUrl &&
    (rawAnnouncementUrl.startsWith('#') ||
      (rawAnnouncementUrl.startsWith('/') && !rawAnnouncementUrl.startsWith('//')) ||
      /^https?:\/\//i.test(rawAnnouncementUrl))
      ? rawAnnouncementUrl
      : '';

  const announcementClass =
    cms.features.announcementTone === 'alert'
      ? 'bg-rose-700 text-white'
      : cms.features.announcementTone === 'promo'
        ? 'bg-gradient-to-r from-[#5B21B6] to-[#7C3AED] text-white'
        : 'bg-[#23084E] text-purple-100';

  return (
    <div className="min-h-screen overflow-x-clip flex flex-col bg-[#FAF8FF] bg-[radial-gradient(ellipse_at_top_right,_rgba(109,40,217,0.10),_transparent_50%),radial-gradient(ellipse_at_bottom_left,_rgba(91,33,182,0.06),_transparent_45%)] text-[#170F26]">
      <motion.div
        aria-hidden="true"
        style={{ scaleX }}
        className="no-print fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#23084E] via-[#6D28D9] to-[#A78BFA] origin-left z-50 pointer-events-none"
      />
      {cms.features.announcementEnabled && cms.features.announcementText && (
        <div className={`no-print px-4 py-2 text-center text-xs font-semibold flex flex-wrap items-center justify-center gap-3 ${announcementClass}`}>
          <span>{cms.features.announcementText}</span>
          {cms.features.announcementCtaLabel && safeAnnouncementUrl && (
            <a
              href={safeAnnouncementUrl}
              onClick={(e) => {
                if (safeAnnouncementUrl.startsWith('#')) {
                  e.preventDefault();
                  scrollToSection(safeAnnouncementUrl.slice(1));
                }
              }}
              className="underline font-bold hover:opacity-85"
            >
              {cms.features.announcementCtaLabel}
            </a>
          )}
        </div>
      )}
      <Navbar
        lang={lang}
        onChangeLang={setLang}
        t={effectiveT}
        cms={cms}
        activeSection={portalMode === 'courses' ? 'courses' : undefined}
        nalamCourseCount={publishedCourseCount}
        onNavigateSection={scrollToSection}
        onOpenMyBookings={() => scrollToSection('my-bookings')}
      />

      {portalMode === 'courses' ? (
        <main className="flex-1">
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <PhysioLoader label="Loading Nalam Course Portal..." />
              </div>
            }
          >
            <NalamCoursePortal
              lang={lang}
              onChangeLang={setLang}
              cms={cms}
              initialCourseId={selectedCourseIdForPortal}
              learnerDefaultName={user?.displayName || ''}
              onBackHome={() => {
                setPortalMode('public');
                setSelectedCourseIdForPortal('');
                window.history.replaceState(null, '', '/');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBookClick={() => scrollToSection('booking')}
            />
          </Suspense>
        </main>
      ) : (
      <main className="flex-1">
        <HeroSection
          lang={lang}
          t={effectiveT}
          cms={cms}
          onBookClick={() => scrollToSection('booking')}
          onExploreBodyMap={() => scrollToSection('body-map')}
        />

        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <PhysioMotionMotif />
        </div>

        <div className="cv-auto">
          <ServicesSection
            lang={lang}
            t={effectiveT}
            services={cms.services}
            media={cms.media}
            selectedServiceId={selectedServiceId}
            onSelectService={handleSelectServiceForBooking}
          />
        </div>

        {cms.features.enableBodyMap && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <BodyPainExplorer
              lang={lang}
              t={effectiveT}
              bodyZones={cms.bodyZones}
              services={cms.services}
              onSelectServiceForBooking={handleSelectServiceForBooking}
            />
          </div>
        )}

        {cms.features.enableFractureRehab && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <FractureRehabSection
              lang={lang}
              t={effectiveT}
              phases={cms.fracturePhases}
              media={cms.media}
              enableTriageEstimator={cms.features.enableTriageEstimator}
              painScore={painScore}
              isPostFracture={isPostFracture}
              onChangePainScore={setPainScore}
              onChangePostFracture={setIsPostFracture}
              onApplyToBooking={() => {
                if (isPostFracture) {
                  setSelectedServiceId('post-fracture-rehab');
                }
                scrollToSection('booking');
              }}
            />
          </div>
        )}

        {cms.features.enableRehabToolkit !== false && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <RehabToolkitSection
              lang={lang}
              t={effectiveT}
              onSelectServiceWithNote={(serviceId, estimatedPain, isFracture) => {
                setSelectedServiceId(serviceId);
                setPainScore(estimatedPain);
                setIsPostFracture(isFracture);
                scrollToSection('booking');
              }}
            />
          </div>
        )}

        {cms.features.enableNalamCourse !== false && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <NalamCourseSection
              lang={lang}
              cms={cms}
              onBookClick={() => scrollToSection('booking')}
              onOpenPortal={(courseId) => openCoursesPortal(courseId || '')}
            />
          </div>
        )}

        {cms.features.enableOnlineBooking && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <BookingSection
              lang={lang}
              t={effectiveT}
              services={cms.services}
              timeSlots={cms.timeSlots}
              selectedServiceId={selectedServiceId}
              onChangeServiceId={setSelectedServiceId}
              painScore={painScore}
              onChangePainScore={setPainScore}
              isPostFracture={isPostFracture}
              onChangePostFracture={setIsPostFracture}
              clinicInfo={{
                brandName: cms.clinicProfile.brandName[lang],
                specialistName: cms.clinicProfile.specialistName[lang],
                clinicAddress: cms.clinicProfile.locationValue[lang],
                clinicPhone: cms.clinicProfile.phoneValue,
                logoUrl: cms.media?.logo,
              }}
            />
          </div>
        )}

        {cms.features.enableTestimonials && (
          <div className="cv-auto">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
              <PhysioMotionMotif />
            </div>
            <TestimonialsSection
              lang={lang}
              t={effectiveT}
              showcaseTestimonials={cms.showcaseTestimonials}
              enableSubmission={cms.features.enablePatientTestimonialSubmission}
            />
          </div>
        )}

        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <PhysioMotionMotif />
        </div>

        <div className="cv-auto">
          <SpecialistSection lang={lang} t={effectiveT} cms={cms} />
        </div>

        <GoogleBusinessPublicCard
          cms={cms}
          lang={lang}
          onBookClick={() => scrollToSection('booking')}
        />
      </main>
      )}

      <GoogleBusinessSeoSync cms={cms} />

      <Footer
        lang={lang}
        onChangeLang={setLang}
        t={effectiveT}
        cms={cms}
        onNavigateSection={scrollToSection}
      />

      <PassVerificationModal
        verification={passVerification}
        brandName={cms.clinicProfile.brandName[lang]}
        t={effectiveT}
        onDismiss={() => {
          setPassVerification(null);
          window.history.replaceState(null, '', window.location.pathname || '/');
        }}
      />

      {cms.features.enableAiChatbot !== false && (
        <Suspense fallback={null}>
          <ClinicAiChatbot
            cms={cms}
            lang={lang}
            onBookClick={() => scrollToSection('booking')}
          />
        </Suspense>
      )}

      <FeatureBroadcastModal
        broadcasts={cms.features.featureBroadcasts}
        portal="public"
        onNavigateAnchor={scrollToSection}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <MotionConfig reducedMotion="user">
          <ClinicApp />
        </MotionConfig>
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
