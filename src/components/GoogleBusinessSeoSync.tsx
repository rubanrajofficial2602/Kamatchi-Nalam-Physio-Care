import { useEffect, useMemo } from 'react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  buildMedicalClinicJsonLd,
  resolveGoogleBusinessProfileConfig,
} from '../lib/googleBusinessProfile';

interface GoogleBusinessSeoSyncProps {
  cms: ClinicCmsConfig;
}

const SCRIPT_ID = 'kn-google-business-jsonld';

export function GoogleBusinessSeoSync({ cms }: GoogleBusinessSeoSyncProps) {
  const gbp = useMemo(
    () =>
      resolveGoogleBusinessProfileConfig(cms.features.googleBusinessProfile, {
        brandNameEn: cms.clinicProfile.brandName.en,
        brandNameTa: cms.clinicProfile.brandName.ta,
        phone: cms.clinicProfile.phoneValue,
        secondaryPhone: cms.clinicProfile.secondaryPhone,
        address: cms.clinicProfile.locationValue.en,
        mapUrl: cms.clinicProfile.mapUrl,
        googleReviewUrl: cms.features.whatsappBillReview?.googleReviewUrl,
      }),
    [
      cms.features.googleBusinessProfile,
      cms.features.whatsappBillReview?.googleReviewUrl,
      cms.clinicProfile.brandName.en,
      cms.clinicProfile.brandName.ta,
      cms.clinicProfile.phoneValue,
      cms.clinicProfile.secondaryPhone,
      cms.clinicProfile.locationValue.en,
      cms.clinicProfile.mapUrl,
    ]
  );

  useEffect(() => {
    const existing = document.getElementById(SCRIPT_ID);
    if (!gbp.enabled || !gbp.syncToSeoSchema) {
      existing?.remove();
      return;
    }

    const origin = window.location.origin;
    const rawLogo = cms.media?.logo || '';
    const imageUrl =
      rawLogo.startsWith('http://') || rawLogo.startsWith('https://')
        ? rawLogo
        : rawLogo.startsWith('/')
          ? `${origin}${rawLogo}`
          : undefined;

    const jsonLd = buildMedicalClinicJsonLd(gbp, origin, imageUrl);
    const scriptEl =
      existing instanceof HTMLScriptElement ? existing : document.createElement('script');
    scriptEl.id = SCRIPT_ID;
    scriptEl.type = 'application/ld+json';
    scriptEl.textContent = JSON.stringify(jsonLd);
    if (!existing) {
      document.head.appendChild(scriptEl);
    }
  }, [gbp, cms.media?.logo]);

  return null;
}
