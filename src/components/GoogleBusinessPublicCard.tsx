import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  ChevronDown,
  Clock,
  ExternalLink,
  MapPin,
  Megaphone,
  Navigation,
  Phone,
  Star,
  Tag,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { Language } from '../data/clinicData';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleReviewUrl,
  formatGbpTime12h,
  GBP_DAY_LABELS,
  getTodayGbpHoursSummary,
  isSafeGbpUrl,
  resolveGoogleBusinessProfileConfig,
} from '../lib/googleBusinessProfile';

interface GoogleBusinessPublicCardProps {
  cms: ClinicCmsConfig;
  lang: Language;
  onBookClick: () => void;
}

export function GoogleBusinessPublicCard({
  cms,
  lang,
  onBookClick,
}: GoogleBusinessPublicCardProps) {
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
    [cms]
  );

  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [showAllHours, setShowAllHours] = useState(false);

  if (!gbp.enabled || !gbp.showOnPublicWebsite) return null;

  const isTa = lang === 'ta';
  const businessName = isTa ? gbp.businessNameTa || gbp.businessNameEn : gbp.businessNameEn;
  const description = isTa ? gbp.descriptionTa || gbp.descriptionEn : gbp.descriptionEn;
  const today = getTodayGbpHoursSummary(gbp);
  const mapsUrl = buildGoogleMapsDirectionsUrl(gbp);
  const reviewUrl = buildGoogleReviewUrl(gbp);
  const fullAddress = [
    gbp.streetAddress,
    gbp.city,
    gbp.state,
    gbp.postalCode,
    gbp.country,
  ]
    .filter((v) => Boolean(v && v.trim()))
    .join(', ');

  const activePosts = gbp.posts
    .filter((p) => p.active)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 3);

  const activeFaqs = gbp.faqs.filter((f) => f.active && f.question.trim() && f.answer.trim()).slice(0, 6);

  const telHref = gbp.phone.trim() ? `tel:${gbp.phone.replace(/[^+\d]/g, '')}` : '';

  return (
    <section
      id="google-business-profile"
      aria-label="Google Business Profile"
      className="cv-auto py-16 sm:py-20 bg-[#F5F1FF] border-t border-[#E5DDF5]"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 space-y-8">
        {/* Heading Row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#5B21B6]">
              <MapPin className="w-3.5 h-3.5" />
              {isTa ? 'Google வணிக சுயவிவரம் & இடம்' : 'Find Us on Google'}
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#23084E] flex flex-wrap items-center gap-2">
              <span>{businessName}</span>
              {gbp.verificationStatus === 'verified' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  {isTa ? 'சரிபார்க்கப்பட்டது' : 'Verified on Google'}
                </span>
              )}
            </h2>
            <p className="text-sm text-[#4D3F68] leading-relaxed">{description}</p>
          </div>

          {gbp.displayRating > 0 && (
            <div className="inline-flex items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-[#E5DDF5] shadow-sm shrink-0">
              <div className="text-2xl font-display font-extrabold text-[#23084E]">
                {gbp.displayRating.toFixed(1)}
              </div>
              <div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-4 h-4 ${
                        n <= Math.round(gbp.displayRating)
                          ? 'text-amber-500 fill-amber-400'
                          : 'text-slate-200'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[11px] font-semibold text-[#4D3F68]">
                  {gbp.displayReviewCount > 0
                    ? `${gbp.displayReviewCount} Google reviews`
                    : gbp.primaryCategory}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Main Profile Card Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Details & CTAs */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E5DDF5] p-6 sm:p-7 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-[#F5F1FF] text-[#5B21B6] text-xs font-bold">
                {gbp.primaryCategory}
              </span>
              {gbp.secondaryCategories.slice(0, 3).map((cat) => (
                <span
                  key={cat}
                  className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[#4D3F68] text-xs font-medium"
                >
                  {cat}
                </span>
              ))}
            </div>

            <div className="space-y-3 text-sm text-[#23084E]">
              {fullAddress && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
                  <span>{fullAddress}</span>
                </div>
              )}
              {gbp.phone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#5B21B6] shrink-0" />
                  <a href={telHref} className="font-mono font-semibold hover:text-[#5B21B6]">
                    {gbp.phone}
                  </a>
                  {gbp.secondaryPhone && (
                    <span className="text-[#4D3F68] font-mono text-xs">· {gbp.secondaryPhone}</span>
                  )}
                </div>
              )}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Clock className="w-4 h-4 text-[#5B21B6] shrink-0" />
                  <span
                    className={`font-bold ${
                      today.isOpenNow ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {today.isOpenNow ? 'Open now' : 'Closed'}
                  </span>
                  <span className="text-[#4D3F68]">· {today.label}</span>
                  <button
                    type="button"
                    onClick={() => setShowAllHours((prev) => !prev)}
                    className="text-xs font-bold text-[#5B21B6] hover:underline"
                  >
                    {showAllHours ? 'Hide hours' : 'All hours'}
                  </button>
                </div>

                {showAllHours && (
                  <div className="ml-6 rounded-2xl bg-[#FAF8FF] border border-[#E5DDF5] p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {gbp.weeklyHours.map((h) => (
                      <div key={h.day} className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#23084E]">
                          {GBP_DAY_LABELS[h.day].full}
                        </span>
                        <span className={h.closed ? 'text-rose-600 font-semibold' : 'text-[#4D3F68]'}>
                          {h.closed
                            ? 'Closed'
                            : `${formatGbpTime12h(h.open)} – ${formatGbpTime12h(h.close)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {gbp.attributes.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {gbp.attributes.slice(0, 8).map((attr) => (
                  <span
                    key={attr}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-900 text-[11px] font-semibold"
                  >
                    ✓ {attr}
                  </span>
                ))}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={onBookClick}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#23084E] hover:bg-[#3A1478] text-white text-xs font-bold shadow-sm transition"
              >
                <Calendar className="w-3.5 h-3.5" />
                {isTa ? 'நேரம் முன்பதிவு' : 'Book Appointment'}
              </button>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5F1FF] hover:bg-[#E9E0FF] text-[#23084E] text-xs font-bold transition"
                >
                  <Navigation className="w-3.5 h-3.5 text-[#5B21B6]" />
                  {isTa ? 'வழிகாட்டி (Maps)' : 'Get Directions'}
                </a>
              )}
              {reviewUrl && (
                <a
                  href={reviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                  {isTa ? 'Google மதிப்பீடு' : 'Leave Google Review'}
                </a>
              )}
            </div>
          </div>

          {/* Right: Posts/Offers & Q&A */}
          <div className="lg:col-span-5 space-y-5">
            {activePosts.length > 0 && (
              <div className="bg-white rounded-3xl border border-[#E5DDF5] p-6 shadow-sm space-y-3">
                <h3 className="font-display text-sm font-extrabold text-[#23084E] flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-[#5B21B6]" />
                  {isTa ? 'சமீபத்திய அறிவிப்புகள் & சலுகைகள்' : 'Clinic Updates & Offers'}
                </h3>
                <div className="space-y-3">
                  {activePosts.map((post) => (
                    <div
                      key={post.id}
                      className="rounded-2xl bg-[#FAF8FF] border border-[#E5DDF5] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide">
                        <span className="inline-flex items-center gap-1 text-[#5B21B6]">
                          <Tag className="w-3 h-3" />
                          {post.type.replace('_', ' ')}
                        </span>
                        <span className="text-[#4D3F68]">{post.publishedAt}</span>
                      </div>
                      <p className="text-xs font-extrabold text-[#23084E]">{post.title}</p>
                      <p className="text-xs text-[#4D3F68] leading-relaxed">{post.summary}</p>
                      {post.couponCode && (
                        <p className="text-[11px] font-mono font-bold text-emerald-700">
                          Code: {post.couponCode}
                        </p>
                      )}
                      {isSafeGbpUrl(post.ctaUrl) && (
                        <a
                          href={post.ctaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5B21B6] hover:underline pt-0.5"
                        >
                          {post.ctaLabel || 'Learn more'}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeFaqs.length > 0 && (
              <div className="bg-white rounded-3xl border border-[#E5DDF5] p-6 shadow-sm space-y-2.5">
                <h3 className="font-display text-sm font-extrabold text-[#23084E] mb-2">
                  {isTa ? 'அடிக்கடி கேட்கப்படும் கேள்விகள் (Q&A)' : 'Questions & Answers'}
                </h3>
                {activeFaqs.map((faq) => {
                  const isOpen = openFaqId === faq.id;
                  return (
                    <div
                      key={faq.id}
                      className="rounded-2xl border border-[#E5DDF5] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                        className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs font-bold text-[#23084E] bg-[#FAF8FF] hover:bg-[#F3EDFF]"
                      >
                        <span>{faq.question}</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#5B21B6] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-3.5 py-2.5 text-xs text-[#4D3F68] leading-relaxed bg-white">
                          {faq.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
