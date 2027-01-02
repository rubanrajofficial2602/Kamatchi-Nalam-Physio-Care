import type { Express, Request } from 'express';
import type { ClinicCmsConfig } from './src/data/defaultCmsConfig.ts';
import { resolveWhatsAppBillReviewConfig } from './src/lib/whatsappBillReview.ts';
import {
  DEFAULT_GBP_REPLY_TEMPLATES,
  GBP_DAY_ORDER,
  isSafeGbpUrl,
  resolveGoogleBusinessProfileConfig,
  type GbpDayHours,
  type GbpFaqItem,
  type GbpPostItem,
  type GbpPostType,
  type GbpReplyTone,
  type GbpReviewReplyTemplate,
  type GbpSpecialHoursItem,
  type GbpVerificationStatus,
  type GoogleBusinessProfileConfig,
} from './src/lib/googleBusinessProfile.ts';

export interface GbpStaffSession {
  sub: string;
  role: 'desk' | 'admin' | 'superadmin';
}

export interface GoogleBusinessRouteDeps {
  readCmsConfig: () => ClinicCmsConfig;
  writeCmsConfig: (cfg: ClinicCmsConfig) => void;
  resolveManagerAuth: (req: Request) => GbpStaffSession | null;
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function cleanUrl(val: unknown, maxLen = 500): string {
  const s = cleanStr(val, maxLen);
  if (!s) return '';
  return isSafeGbpUrl(s) ? s : '';
}

function cleanId(val: unknown, fallback: string): string {
  const s = cleanStr(val, 48).replace(/[^a-zA-Z0-9_-]/g, '-');
  return s || fallback;
}

function cleanTime(val: unknown, fallback: string): string {
  const s = cleanStr(val, 5);
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

function cleanDate(val: unknown): string {
  const s = cleanStr(val, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

export function registerGoogleBusinessRoutes(
  app: Express,
  deps: GoogleBusinessRouteDeps
): void {
  app.post('/api/google-business/config', (req, res) => {
    const session = deps.resolveManagerAuth(req);
    if (!session || (session.role !== 'admin' && session.role !== 'superadmin')) {
      res.status(403).json({ error: 'Admin or Super Admin session required.' });
      return;
    }

    const currentCms = deps.readCmsConfig();
    const existing = resolveGoogleBusinessProfileConfig(
      currentCms.features.googleBusinessProfile,
      {
        brandNameEn: currentCms.clinicProfile.brandName.en,
        brandNameTa: currentCms.clinicProfile.brandName.ta,
        phone: currentCms.clinicProfile.phoneValue,
        secondaryPhone: currentCms.clinicProfile.secondaryPhone,
        address: currentCms.clinicProfile.locationValue.en,
        mapUrl: currentCms.clinicProfile.mapUrl,
        googleReviewUrl: currentCms.features.whatsappBillReview?.googleReviewUrl,
      }
    );

    if (existing.superAdminLocked && session.role !== 'superadmin') {
      res.status(403).json({
        error: 'Google Business Profile settings are locked by Super Admin.',
      });
      return;
    }

    const body = (req.body || {}) as Partial<GoogleBusinessProfileConfig> & {
      syncReviewUrlToWhatsApp?: boolean;
    };

    const weeklyHours: GbpDayHours[] = GBP_DAY_ORDER.map((day) => {
      const found = Array.isArray(body.weeklyHours)
        ? body.weeklyHours.find((h) => h && h.day === day)
        : undefined;
      const prev = existing.weeklyHours.find((h) => h.day === day)!;
      return {
        day,
        closed: typeof found?.closed === 'boolean' ? found.closed : prev.closed,
        open: cleanTime(found?.open, prev.open),
        close: cleanTime(found?.close, prev.close),
      };
    });

    const specialHours: GbpSpecialHoursItem[] = Array.isArray(body.specialHours)
      ? body.specialHours
          .filter((item): item is GbpSpecialHoursItem => Boolean(item) && typeof item === 'object')
          .slice(0, 25)
          .map((item, idx) => ({
            id: cleanId(item.id, `sp-${Date.now()}-${idx}`),
            label: cleanStr(item.label, 80) || 'Holiday Hours',
            date: cleanDate(item.date),
            closed: Boolean(item.closed),
            open: cleanTime(item.open, '09:00'),
            close: cleanTime(item.close, '17:00'),
          }))
          .filter((item) => Boolean(item.date))
      : existing.specialHours;

    const posts: GbpPostItem[] = Array.isArray(body.posts)
      ? body.posts
          .filter((p): p is GbpPostItem => Boolean(p) && typeof p === 'object')
          .slice(0, 30)
          .map((p, idx) => {
            const type: GbpPostType =
              p.type === 'offer' || p.type === 'event' || p.type === 'health_tip'
                ? p.type
                : 'update';
            return {
              id: cleanId(p.id, `post-${Date.now()}-${idx}`),
              type,
              title: cleanStr(p.title, 100) || 'Clinic Update',
              summary: cleanStr(p.summary, 1200),
              ctaLabel: cleanStr(p.ctaLabel, 40) || 'Book Now',
              ctaUrl: cleanUrl(p.ctaUrl),
              couponCode: cleanStr(p.couponCode, 40) || undefined,
              validUntil: cleanDate(p.validUntil) || undefined,
              publishedAt: cleanDate(p.publishedAt) || new Date().toISOString().slice(0, 10),
              pinned: Boolean(p.pinned),
              active: p.active !== false,
            };
          })
      : existing.posts;

    const faqs: GbpFaqItem[] = Array.isArray(body.faqs)
      ? body.faqs
          .filter((f): f is GbpFaqItem => Boolean(f) && typeof f === 'object')
          .slice(0, 30)
          .map((f, idx) => ({
            id: cleanId(f.id, `faq-${Date.now()}-${idx}`),
            question: cleanStr(f.question, 200),
            answer: cleanStr(f.answer, 800),
            active: f.active !== false,
          }))
          .filter((f) => f.question && f.answer)
      : existing.faqs;

    const reviewReplyTemplates: GbpReviewReplyTemplate[] = Array.isArray(body.reviewReplyTemplates)
      ? body.reviewReplyTemplates
          .filter((t): t is GbpReviewReplyTemplate => Boolean(t) && typeof t === 'object')
          .slice(0, 12)
          .map((t, idx) => {
            const tone: GbpReplyTone =
              t.tone === 'neutral' || t.tone === 'followup' ? t.tone : 'positive';
            return {
              id: cleanId(t.id, `rep-${Date.now()}-${idx}`),
              label: cleanStr(t.label, 60) || 'Reply Template',
              tone,
              replyEn: cleanStr(t.replyEn, 600),
              replyTa: cleanStr(t.replyTa, 600),
            };
          })
          .filter((t) => t.replyEn || t.replyTa)
      : existing.reviewReplyTemplates;

    const verificationStatus: GbpVerificationStatus =
      body.verificationStatus === 'verified' || body.verificationStatus === 'pending'
        ? body.verificationStatus
        : 'not_verified';

    const displayRatingRaw = Number(body.displayRating);
    const displayRating = Number.isFinite(displayRatingRaw)
      ? Math.min(5, Math.max(0, Math.round(displayRatingRaw * 10) / 10))
      : existing.displayRating;

    const displayReviewCountRaw = Number(body.displayReviewCount);
    const displayReviewCount = Number.isFinite(displayReviewCountRaw)
      ? Math.max(0, Math.floor(displayReviewCountRaw))
      : existing.displayReviewCount;

    const nextCfg: GoogleBusinessProfileConfig = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
      superAdminLocked:
        session.role === 'superadmin' && typeof body.superAdminLocked === 'boolean'
          ? body.superAdminLocked
          : existing.superAdminLocked,
      showOnPublicWebsite:
        typeof body.showOnPublicWebsite === 'boolean'
          ? body.showOnPublicWebsite
          : existing.showOnPublicWebsite,
      syncToSeoSchema:
        typeof body.syncToSeoSchema === 'boolean'
          ? body.syncToSeoSchema
          : existing.syncToSeoSchema,
      businessNameEn: cleanStr(body.businessNameEn, 120) || existing.businessNameEn,
      businessNameTa: cleanStr(body.businessNameTa, 120) || existing.businessNameTa,
      primaryCategory: cleanStr(body.primaryCategory, 80) || existing.primaryCategory,
      secondaryCategories: Array.isArray(body.secondaryCategories)
        ? Array.from(
            new Map(
              body.secondaryCategories
                .map((c) => cleanStr(c, 80))
                .filter(Boolean)
                .map((c) => [c.toLowerCase(), c])
            ).values()
          ).slice(0, 9)
        : existing.secondaryCategories,
      descriptionEn: cleanStr(body.descriptionEn, 750),
      descriptionTa: cleanStr(body.descriptionTa, 750),
      streetAddress: cleanStr(body.streetAddress, 220),
      city: cleanStr(body.city, 80),
      state: cleanStr(body.state, 80),
      postalCode: cleanStr(body.postalCode, 16).replace(/[^a-zA-Z0-9\s-]/g, ''),
      country: cleanStr(body.country, 60) || 'India',
      phone: cleanStr(body.phone, 24).replace(/[^0-9+\-\s()]/g, ''),
      secondaryPhone: cleanStr(body.secondaryPhone, 24).replace(/[^0-9+\-\s()]/g, ''),
      websiteUrl: cleanUrl(body.websiteUrl),
      bookingUrl: cleanUrl(body.bookingUrl),
      googleMapsUrl: cleanUrl(body.googleMapsUrl),
      googleReviewUrl: cleanUrl(body.googleReviewUrl),
      placeId: cleanStr(body.placeId, 120).replace(/[^a-zA-Z0-9_-]/g, ''),
      verificationStatus,
      displayRating,
      displayReviewCount,
      openingDate: cleanDate(body.openingDate),
      weeklyHours,
      specialHours,
      attributes: Array.isArray(body.attributes)
        ? Array.from(
            new Map(
              body.attributes
                .map((a) => cleanStr(a, 80))
                .filter(Boolean)
                .map((a) => [a.toLowerCase(), a])
            ).values()
          ).slice(0, 20)
        : existing.attributes,
      posts,
      faqs,
      reviewReplyTemplates:
        reviewReplyTemplates.length > 0
          ? reviewReplyTemplates
          : DEFAULT_GBP_REPLY_TEMPLATES,
    };

    const nextFeatures: ClinicCmsConfig['features'] = {
      ...currentCms.features,
      googleBusinessProfile: nextCfg,
    };

    if (body.syncReviewUrlToWhatsApp && nextCfg.googleReviewUrl) {
      nextFeatures.whatsappBillReview = {
        ...resolveWhatsAppBillReviewConfig(currentCms.features.whatsappBillReview),
        googleReviewUrl: nextCfg.googleReviewUrl,
      };
    }

    const updatedCms: ClinicCmsConfig = {
      ...currentCms,
      features: nextFeatures,
      updatedAt: new Date().toISOString(),
    };

    deps.writeCmsConfig(updatedCms);
    res.json({ ok: true, cms: updatedCms });
  });
}
