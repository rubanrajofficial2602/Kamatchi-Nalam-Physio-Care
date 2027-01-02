import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  HelpCircle,
  Loader2,
  Lock,
  MapPin,
  Megaphone,
  MessageSquareText,
  Navigation,
  Pencil,
  Pin,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  buildGoogleMapsDirectionsUrl,
  buildMedicalClinicJsonLd,
  computeGbpCompletionScore,
  deriveGoogleReviewUrlFromPlaceId,
  formatGbpTime12h,
  GBP_ATTRIBUTE_PRESETS,
  GBP_CATEGORY_PRESETS,
  GBP_DAY_LABELS,
  GBP_DAY_ORDER,
  getTodayGbpHoursSummary,
  isSafeGbpUrl,
  resolveGoogleBusinessProfileConfig,
  type GbpFaqItem,
  type GbpPostItem,
  type GbpPostType,
  type GbpReplyTone,
  type GbpReviewReplyTemplate,
  type GbpSpecialHoursItem,
  type GbpVerificationStatus,
  type GoogleBusinessProfileConfig,
} from '../lib/googleBusinessProfile';

interface GoogleBusinessProfileManagerProps {
  cms: ClinicCmsConfig;
  authToken: string;
  role: 'admin' | 'superadmin';
  variant?: 'light' | 'dark';
  onCmsSaved: (nextCms: ClinicCmsConfig) => Promise<void> | void;
}

type ManagerSubTab =
  | 'overview'
  | 'profile'
  | 'hours'
  | 'posts'
  | 'qa_replies'
  | 'seo_preview';

function buildInitialDraft(cms: ClinicCmsConfig): GoogleBusinessProfileConfig {
  return resolveGoogleBusinessProfileConfig(cms.features.googleBusinessProfile, {
    brandNameEn: cms.clinicProfile.brandName.en,
    brandNameTa: cms.clinicProfile.brandName.ta,
    phone: cms.clinicProfile.phoneValue,
    secondaryPhone: cms.clinicProfile.secondaryPhone,
    address: cms.clinicProfile.locationValue.en,
    mapUrl: cms.clinicProfile.mapUrl,
    googleReviewUrl: cms.features.whatsappBillReview?.googleReviewUrl,
  });
}

export function GoogleBusinessProfileManager({
  cms,
  authToken,
  role,
  variant = 'light',
  onCmsSaved,
}: GoogleBusinessProfileManagerProps) {
  const isDark = variant === 'dark';
  const [draft, setDraft] = useState<GoogleBusinessProfileConfig>(() => buildInitialDraft(cms));
  const [subTab, setSubTab] = useState<ManagerSubTab>('overview');
  const [saving, setSaving] = useState(false);
  const [syncReviewUrlToWhatsApp, setSyncReviewUrlToWhatsApp] = useState(true);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newAttrInput, setNewAttrInput] = useState('');
  const [editingAttrIdx, setEditingAttrIdx] = useState<number | null>(null);
  const [editingAttrValue, setEditingAttrValue] = useState('');
  const [editingCatIdx, setEditingCatIdx] = useState<number | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  // Quick-add states
  const [newSpecial, setNewSpecial] = useState<Omit<GbpSpecialHoursItem, 'id'>>({
    label: '',
    date: '',
    closed: true,
    open: '09:00',
    close: '14:00',
  });
  const [newPost, setNewPost] = useState<Omit<GbpPostItem, 'id' | 'publishedAt'>>({
    type: 'update',
    title: '',
    summary: '',
    ctaLabel: 'Book Now',
    ctaUrl: '',
    couponCode: '',
    validUntil: '',
    pinned: false,
    active: true,
  });
  const [newFaq, setNewFaq] = useState<Omit<GbpFaqItem, 'id'>>({
    question: '',
    answer: '',
    active: true,
  });
  const [newTemplate, setNewTemplate] = useState<Omit<GbpReviewReplyTemplate, 'id'>>({
    label: '',
    tone: 'positive',
    replyEn: '',
    replyTa: '',
  });

  useEffect(() => {
    if (!saving) {
      setDraft(buildInitialDraft(cms));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cms.updatedAt]);

  const isLockedForAdmin = draft.superAdminLocked && role !== 'superadmin';
  const completion = useMemo(() => computeGbpCompletionScore(draft), [draft]);
  const todaySummary = useMemo(() => getTodayGbpHoursSummary(draft), [draft]);
  const mapsUrl = useMemo(() => buildGoogleMapsDirectionsUrl(draft), [draft]);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kamatchinalamphysio.in';
  const jsonLdPreview = useMemo(
    () => JSON.stringify(buildMedicalClinicJsonLd(draft, origin), null, 2),
    [draft, origin]
  );

  // Design tokens matching Admin (light) and Super Admin (dark)
  const cardCls = isDark
    ? 'bg-[#170D33]/90 border border-white/10 text-purple-50'
    : 'bg-white border border-[#E5DDF5] text-[#23084E] shadow-sm';
  const subtleBoxCls = isDark
    ? 'bg-[#0F0824] border border-white/10'
    : 'bg-[#FAF8FF] border border-[#E5DDF5]';
  const labelCls = isDark
    ? 'block text-[11px] font-bold text-purple-200/90 mb-1'
    : 'block text-[11px] font-bold text-[#4D3F68] mb-1';
  const inputCls = isDark
    ? 'w-full px-3.5 py-2.5 rounded-xl bg-[#0B061A] border border-white/15 text-sm text-white placeholder:text-purple-300/40 focus:outline-none focus:border-amber-400 disabled:opacity-60'
    : 'w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-sm text-[#23084E] placeholder:text-[#4D3F68]/50 focus:outline-none focus:border-[#5B21B6] disabled:opacity-60';
  const mutedTextCls = isDark ? 'text-purple-200/75' : 'text-[#4D3F68]';

  const updateField = <K extends keyof GoogleBusinessProfileConfig>(
    key: K,
    value: GoogleBusinessProfileConfig[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const persistDraft = async (
    nextDraft: GoogleBusinessProfileConfig,
    successMessage: string
  ): Promise<boolean> => {
    if (isLockedForAdmin) {
      setNotice({
        tone: 'err',
        text: 'Google Business Profile settings are locked by Super Admin.',
      });
      return false;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/google-business/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ ...nextDraft, syncReviewUrlToWhatsApp }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        cms?: ClinicCmsConfig;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.cms) {
        throw new Error(data.error || 'Could not save Google Business Profile settings.');
      }
      await onCmsSaved(data.cms);
      setDraft(buildInitialDraft(data.cms));
      setNotice({ tone: 'ok', text: successMessage });
      return true;
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e?: FormEvent) => {
    e?.preventDefault();
    await persistDraft(
      draft,
      'Google Business Profile saved & synced to your website and Cloud Firestore.'
    );
  };

  const handleGenerateReviewFromPlaceId = () => {
    const generated = deriveGoogleReviewUrlFromPlaceId(draft.placeId);
    if (!generated) {
      setNotice({ tone: 'err', text: 'Enter a valid Google Place ID (at least 10 characters) first.' });
      return;
    }
    updateField('googleReviewUrl', generated);
    setNotice({ tone: 'ok', text: 'Generated direct Google Review link from Place ID. Remember to Save!' });
  };

  const handleCopyMonToWeek = () => {
    const mon = draft.weeklyHours.find((h) => h.day === 'mon');
    if (!mon) return;
    updateField(
      'weeklyHours',
      draft.weeklyHours.map((h) =>
        h.day === 'sun' ? h : { ...h, closed: mon.closed, open: mon.open, close: mon.close }
      )
    );
    setNotice({ tone: 'ok', text: 'Copied Monday hours to Tuesday–Saturday.' });
  };

  const handleAddCategory = (raw: string) => {
    const val = raw.trim();
    if (!val) return;
    if (draft.secondaryCategories.some((c) => c.toLowerCase() === val.toLowerCase())) {
      setNotice({ tone: 'err', text: `Category "${val}" is already added.` });
      return;
    }
    if (draft.secondaryCategories.length >= 9) {
      setNotice({ tone: 'err', text: 'Maximum 9 secondary categories allowed.' });
      return;
    }
    const nextDraft = {
      ...draft,
      secondaryCategories: [...draft.secondaryCategories, val],
    };
    setDraft(nextDraft);
    setNewCategoryInput('');
    void persistDraft(nextDraft, `Added secondary category "${val}" & saved.`);
  };

  const handleRemoveCategory = (idx: number) => {
    if (isLockedForAdmin) return;
    const removed = draft.secondaryCategories[idx];
    const nextDraft = {
      ...draft,
      secondaryCategories: draft.secondaryCategories.filter((_, i) => i !== idx),
    };
    setDraft(nextDraft);
    if (editingCatIdx === idx) {
      setEditingCatIdx(null);
      setEditingCatValue('');
    }
    void persistDraft(nextDraft, `Removed secondary category "${removed}" & saved.`);
  };

  const handleSaveCategoryEdit = (idx: number) => {
    const val = editingCatValue.trim();
    if (!val) return;
    const duplicate = draft.secondaryCategories.some(
      (c, i) => i !== idx && c.toLowerCase() === val.toLowerCase()
    );
    if (duplicate) {
      setNotice({ tone: 'err', text: `Category "${val}" already exists.` });
      return;
    }
    const nextDraft = {
      ...draft,
      secondaryCategories: draft.secondaryCategories.map((c, i) => (i === idx ? val : c)),
    };
    setDraft(nextDraft);
    setEditingCatIdx(null);
    setEditingCatValue('');
    void persistDraft(nextDraft, `Updated secondary category to "${val}" & saved.`);
  };

  const handleToggleAttribute = (attr: string) => {
    const exists = draft.attributes.some((a) => a.toLowerCase() === attr.toLowerCase());
    if (!exists && draft.attributes.length >= 20) {
      setNotice({ tone: 'err', text: 'Maximum 20 attributes & highlights allowed.' });
      return;
    }
    const nextAttrs = exists
      ? draft.attributes.filter((a) => a.toLowerCase() !== attr.toLowerCase())
      : [...draft.attributes, attr];
    const nextDraft = { ...draft, attributes: nextAttrs };
    setDraft(nextDraft);
    void persistDraft(
      nextDraft,
      exists
        ? `Removed highlight "${attr}" & saved.`
        : `Added highlight "${attr}" & saved.`
    );
  };

  const handleAddAttribute = () => {
    const val = newAttrInput.trim();
    if (!val) return;
    if (draft.attributes.some((a) => a.toLowerCase() === val.toLowerCase())) {
      setNotice({ tone: 'err', text: `Attribute "${val}" is already listed.` });
      return;
    }
    if (draft.attributes.length >= 20) {
      setNotice({ tone: 'err', text: 'Maximum 20 attributes & highlights allowed.' });
      return;
    }
    const nextDraft = { ...draft, attributes: [...draft.attributes, val] };
    setDraft(nextDraft);
    setNewAttrInput('');
    void persistDraft(nextDraft, `Added attribute "${val}" & saved.`);
  };

  const handleRemoveAttribute = (idx: number) => {
    if (isLockedForAdmin) return;
    const removed = draft.attributes[idx];
    const nextDraft = {
      ...draft,
      attributes: draft.attributes.filter((_, i) => i !== idx),
    };
    setDraft(nextDraft);
    if (editingAttrIdx === idx) {
      setEditingAttrIdx(null);
      setEditingAttrValue('');
    }
    void persistDraft(nextDraft, `Deleted attribute "${removed}" & saved.`);
  };

  const handleSaveAttributeEdit = (idx: number) => {
    const val = editingAttrValue.trim();
    if (!val) return;
    const duplicate = draft.attributes.some(
      (a, i) => i !== idx && a.toLowerCase() === val.toLowerCase()
    );
    if (duplicate) {
      setNotice({ tone: 'err', text: `Attribute "${val}" already exists.` });
      return;
    }
    const nextDraft = {
      ...draft,
      attributes: draft.attributes.map((a, i) => (i === idx ? val : a)),
    };
    setDraft(nextDraft);
    setEditingAttrIdx(null);
    setEditingAttrValue('');
    void persistDraft(nextDraft, `Updated attribute to "${val}" & saved.`);
  };

  const handleAddSpecialHours = () => {
    if (!newSpecial.label.trim() || !newSpecial.date) {
      setNotice({ tone: 'err', text: 'Enter both a holiday name and date.' });
      return;
    }
    updateField('specialHours', [
      ...draft.specialHours,
      { ...newSpecial, id: `sp-${Date.now()}`, label: newSpecial.label.trim() },
    ]);
    setNewSpecial({ label: '', date: '', closed: true, open: '09:00', close: '14:00' });
  };

  const handleAddPost = () => {
    if (!newPost.title.trim() || !newPost.summary.trim()) {
      setNotice({ tone: 'err', text: 'Enter both a post title and summary.' });
      return;
    }
    const created: GbpPostItem = {
      ...newPost,
      id: `post-${Date.now()}`,
      title: newPost.title.trim(),
      summary: newPost.summary.trim(),
      ctaLabel: newPost.ctaLabel.trim() || 'Book Now',
      ctaUrl: newPost.ctaUrl.trim(),
      couponCode: newPost.couponCode?.trim() || undefined,
      validUntil: newPost.validUntil || undefined,
      publishedAt: new Date().toISOString().slice(0, 10),
    };
    updateField('posts', [created, ...draft.posts]);
    setNewPost({
      type: 'update',
      title: '',
      summary: '',
      ctaLabel: 'Book Now',
      ctaUrl: '',
      couponCode: '',
      validUntil: '',
      pinned: false,
      active: true,
    });
  };

  const handleAddFaq = () => {
    if (!newFaq.question.trim() || !newFaq.answer.trim()) {
      setNotice({ tone: 'err', text: 'Enter both a question and an answer.' });
      return;
    }
    updateField('faqs', [
      ...draft.faqs,
      { id: `faq-${Date.now()}`, question: newFaq.question.trim(), answer: newFaq.answer.trim(), active: true },
    ]);
    setNewFaq({ question: '', answer: '', active: true });
  };

  const handleAddTemplate = () => {
    if (!newTemplate.label.trim() || (!newTemplate.replyEn.trim() && !newTemplate.replyTa.trim())) {
      setNotice({ tone: 'err', text: 'Enter a template label and at least one reply message.' });
      return;
    }
    updateField('reviewReplyTemplates', [
      ...draft.reviewReplyTemplates,
      {
        id: `rep-${Date.now()}`,
        label: newTemplate.label.trim(),
        tone: newTemplate.tone,
        replyEn: newTemplate.replyEn.trim(),
        replyTa: newTemplate.replyTa.trim(),
      },
    ]);
    setNewTemplate({ label: '', tone: 'positive', replyEn: '', replyTa: '' });
  };

  const subTabs: { id: ManagerSubTab; label: string; icon: typeof Building2 }[] = [
    { id: 'overview', label: 'Overview', icon: Sparkles },
    { id: 'profile', label: 'Profile & Contact', icon: Building2 },
    { id: 'hours', label: 'Hours & Holidays', icon: CalendarClock },
    { id: 'posts', label: 'Posts & Offers', icon: Megaphone },
    { id: 'qa_replies', label: 'Q&A & Replies', icon: MessageSquareText },
    { id: 'seo_preview', label: 'SEO & Preview', icon: Code2 },
  ];

  const renderInterpolated = (tpl: string) =>
    tpl
      .replaceAll('{{businessName}}', draft.businessNameEn || 'Kamatchi Nalam Physio Care')
      .replaceAll('{{phone}}', draft.phone || cms.clinicProfile.phoneValue || '');

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header Banner */}
      <div className={`rounded-3xl p-5 sm:p-6 ${cardCls}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[11px] font-bold">
                <MapPin className="w-3.5 h-3.5" />
                Google Business Profile Manager
              </span>
              {draft.verificationStatus === 'verified' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified Listing
                </span>
              ) : draft.verificationStatus === 'pending' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                  Verification Pending
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-500/15 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
                  Setup In Progress
                </span>
              )}
              {draft.superAdminLocked && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] font-bold">
                  <Lock className="w-3 h-3" />
                  Locked by Super Admin
                </span>
              )}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold">
              {draft.businessNameEn}
            </h2>
            <p className={`text-xs leading-relaxed max-w-2xl ${mutedTextCls}`}>
              Manage your clinic&apos;s Google Business Profile details, hours, holiday closures, posts &amp; offers, Q&amp;A, bilingual review reply templates, and Google Search Schema (JSON-LD) from one place. Changes save directly to your website &amp; Cloud Firestore with zero data loss.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {role === 'superadmin' && (
              <button
                type="button"
                onClick={() => updateField('superAdminLocked', !draft.superAdminLocked)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${
                  draft.superAdminLocked
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-white/5 border-white/15 text-purple-100 hover:bg-white/10'
                }`}
              >
                {draft.superAdminLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {draft.superAdminLocked ? 'Locked for Admin' : 'Lock for Admin'}
              </button>
            )}
            <a
              href="https://business.google.com/locations"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${
                isDark
                  ? 'bg-white/5 border-white/15 text-white hover:bg-white/10'
                  : 'bg-[#FAF8FF] border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]'
              }`}
            >
              Open Google Business
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="submit"
              disabled={saving || isLockedForAdmin}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-md transition disabled:opacity-50 ${
                isDark
                  ? 'bg-amber-400 hover:bg-amber-300 text-[#120726]'
                  : 'bg-[#23084E] hover:bg-[#3A1478] text-white'
              }`}
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving…' : 'Save & Sync Profile'}
            </button>
          </div>
        </div>

        {/* Honest sync note */}
        <div className={`mt-4 rounded-2xl px-4 py-2.5 text-[11px] leading-relaxed ${subtleBoxCls} ${mutedTextCls}`}>
          <strong>Direct Sync Note:</strong> Saving here updates your public website Google Business Profile card, your <code className="font-mono">MedicalClinic</code> &amp; <code className="font-mono">FAQPage</code> SEO Schema in Google Search, and Cloud Firestore immediately. Automated remote writes into Google&apos;s own dashboard require Google Business Profile API OAuth approval from Google — use the one-click <strong>Copy</strong> and <strong>Open Google Business</strong> buttons to mirror updates onto Google directly.
        </div>

        {isLockedForAdmin && (
          <div className="mt-3 rounded-2xl px-4 py-2.5 bg-rose-500/10 border border-rose-400/40 text-xs font-semibold text-rose-700 dark:text-rose-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            These Google Business Profile settings are currently locked by Super Admin (read-only mode).
          </div>
        )}

        {notice && (
          <div
            className={`mt-3 rounded-2xl px-4 py-2.5 text-xs font-semibold border flex items-center gap-2 ${
              notice.tone === 'ok'
                ? isDark
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : isDark
                  ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {notice.tone === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Sub-navigation tabs */}
      <div className={`p-1.5 rounded-2xl flex flex-wrap gap-1 ${subtleBoxCls}`}>
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                active
                  ? isDark
                    ? 'bg-amber-400 text-[#120726] shadow-sm'
                    : 'bg-[#23084E] text-white shadow-sm'
                  : isDark
                    ? 'text-purple-200 hover:bg-white/10'
                    : 'text-[#4D3F68] hover:bg-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB: OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-7 rounded-3xl p-6 space-y-5 ${cardCls}`}>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-extrabold">Profile Strength Score</h3>
                <p className={`text-xs ${mutedTextCls}`}>
                  {completion.completed} of {completion.total} Google Business Profile essentials completed
                </p>
              </div>
              <div className="text-3xl font-display font-extrabold text-emerald-500">
                {completion.score}%
              </div>
            </div>
            <div className={`h-3 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-[#EFE9FB]'}`}>
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5B21B6] via-blue-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${completion.score}%` }}
              />
            </div>

            {completion.missing.length > 0 ? (
              <div className="space-y-2">
                <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  Recommended Next Steps
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {completion.missing.map((item) => (
                    <div
                      key={item}
                      className={`px-3 py-2 rounded-xl text-xs font-medium ${subtleBoxCls}`}
                    >
                      ○ {item}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="px-4 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Every Google Business Profile checklist item is complete!
              </div>
            )}

            {/* Quick switches */}
            <div className="pt-2 space-y-2.5 border-t border-current/10">
              <label className="flex items-center justify-between gap-3 cursor-pointer text-xs font-bold">
                <span>Enable Google Business Profile Hub</span>
                <input
                  type="checkbox"
                  disabled={isLockedForAdmin}
                  checked={draft.enabled}
                  onChange={(e) => updateField('enabled', e.target.checked)}
                  className="w-4 h-4 accent-[#5B21B6]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer text-xs font-bold">
                <span>Show Profile Card, Updates &amp; Q&amp;A on Public Website</span>
                <input
                  type="checkbox"
                  disabled={isLockedForAdmin}
                  checked={draft.showOnPublicWebsite}
                  onChange={(e) => updateField('showOnPublicWebsite', e.target.checked)}
                  className="w-4 h-4 accent-[#5B21B6]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer text-xs font-bold">
                <span>Auto-Inject Google Search Schema (MedicalClinic + FAQPage JSON-LD)</span>
                <input
                  type="checkbox"
                  disabled={isLockedForAdmin}
                  checked={draft.syncToSeoSchema}
                  onChange={(e) => updateField('syncToSeoSchema', e.target.checked)}
                  className="w-4 h-4 accent-[#5B21B6]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer text-xs font-bold">
                <span>Also mirror Google Review URL into WhatsApp Bill &amp; Reviews</span>
                <input
                  type="checkbox"
                  disabled={isLockedForAdmin}
                  checked={syncReviewUrlToWhatsApp}
                  onChange={(e) => setSyncReviewUrlToWhatsApp(e.target.checked)}
                  className="w-4 h-4 accent-[#5B21B6]"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            {/* Synced status snapshot */}
            <div className={`rounded-3xl p-6 space-y-4 ${cardCls}`}>
              <h3 className="font-display text-base font-extrabold">Listing Status &amp; Rating Snapshot</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Verification Status</label>
                  <select
                    disabled={isLockedForAdmin}
                    value={draft.verificationStatus}
                    onChange={(e) =>
                      updateField('verificationStatus', e.target.value as GbpVerificationStatus)
                    }
                    className={inputCls}
                  >
                    <option value="not_verified">Not Verified Yet</option>
                    <option value="pending">Pending Google Verification</option>
                    <option value="verified">Verified on Google</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Opening Date</label>
                  <input
                    type="date"
                    disabled={isLockedForAdmin}
                    value={draft.openingDate}
                    onChange={(e) => updateField('openingDate', e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Display Rating (0–5)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5"
                    disabled={isLockedForAdmin}
                    value={draft.displayRating}
                    onChange={(e) => updateField('displayRating', Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Google Review Count</label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLockedForAdmin}
                    value={draft.displayReviewCount}
                    onChange={(e) =>
                      updateField('displayReviewCount', Math.max(0, Math.floor(Number(e.target.value) || 0)))
                    }
                    className={inputCls}
                  />
                </div>
              </div>
              <p className={`text-[11px] ${mutedTextCls}`}>
                Enter your real Google rating &amp; review count as shown in Google Business Manager so your website card and search schema stay accurate.
              </p>
            </div>

            {/* Quick shortcuts */}
            <div className={`rounded-3xl p-6 space-y-3 ${cardCls}`}>
              <h3 className="font-display text-sm font-extrabold">Quick Actions</h3>
              <div className="flex flex-wrap gap-2">
                {isSafeGbpUrl(draft.googleReviewUrl) && (
                  <button
                    type="button"
                    onClick={() => void copyText('rev-link', draft.googleReviewUrl)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${subtleBoxCls}`}
                  >
                    {copiedId === 'rev-link' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'rev-link' ? 'Review Link Copied!' : 'Copy Review Link'}
                  </button>
                )}
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${subtleBoxCls}`}
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Preview on Maps
                  </a>
                )}
                <a
                  href="https://search.google.com/test/rich-results"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${subtleBoxCls}`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Test Rich Results
                </a>
              </div>
              <p className={`text-[11px] ${mutedTextCls}`}>
                Today&apos;s hours: <strong className={todaySummary.isOpenNow ? 'text-emerald-500' : 'text-rose-500'}>{todaySummary.isOpenNow ? 'Open now' : 'Closed'}</strong> · {todaySummary.label}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: PROFILE & CONTACT */}
      {subTab === 'profile' && (
        <div className={`rounded-3xl p-6 space-y-6 ${cardCls}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Business Name (English)</label>
              <input
                type="text"
                maxLength={120}
                disabled={isLockedForAdmin}
                value={draft.businessNameEn}
                onChange={(e) => updateField('businessNameEn', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Business Name (Tamil)</label>
              <input
                type="text"
                maxLength={120}
                disabled={isLockedForAdmin}
                value={draft.businessNameTa}
                onChange={(e) => updateField('businessNameTa', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Primary Category</label>
              <input
                list="gbp-category-presets"
                disabled={isLockedForAdmin}
                value={draft.primaryCategory}
                onChange={(e) => updateField('primaryCategory', e.target.value)}
                className={inputCls}
              />
              <datalist id="gbp-category-presets">
                {GBP_CATEGORY_PRESETS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>
                Secondary Categories ({draft.secondaryCategories.length}/9)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  list="gbp-category-presets"
                  disabled={isLockedForAdmin}
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCategory(newCategoryInput);
                    }
                  }}
                  placeholder="e.g. Orthopedic clinic"
                  className={inputCls}
                />
                <button
                  type="button"
                  disabled={isLockedForAdmin}
                  onClick={() => handleAddCategory(newCategoryInput)}
                  className="px-3.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold shrink-0"
                >
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {draft.secondaryCategories.map((cat, idx) => (
                  <span
                    key={`${cat}-${idx}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${subtleBoxCls}`}
                  >
                    {editingCatIdx === idx ? (
                      <>
                        <input
                          type="text"
                          value={editingCatValue}
                          onChange={(e) => setEditingCatValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCategoryEdit(idx);
                            } else if (e.key === 'Escape') {
                              setEditingCatIdx(null);
                            }
                          }}
                          autoFocus
                          className="w-36 px-1.5 py-0.5 rounded border border-[#5B21B6] bg-white text-[#23084E] text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(idx)}
                          aria-label="Save category edit"
                          className="text-emerald-600 hover:text-emerald-800"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatIdx(null)}
                          aria-label="Cancel category edit"
                          className="text-slate-500 hover:text-slate-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <span>{cat}</span>
                        {!isLockedForAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setEditingCatIdx(idx);
                                setEditingCatValue(cat);
                              }}
                              aria-label={`Edit ${cat}`}
                              title="Edit category"
                              className="text-indigo-500 hover:text-indigo-700 p-0.5"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleRemoveCategory(idx);
                              }}
                              aria-label={`Remove ${cat}`}
                              title="Remove category"
                              className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </span>
                ))}
                {draft.secondaryCategories.length === 0 && (
                  <span className={`text-[11px] italic ${mutedTextCls}`}>
                    No secondary categories added yet.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>
                Business Description — English ({draft.descriptionEn.length}/750)
              </label>
              <textarea
                rows={4}
                maxLength={750}
                disabled={isLockedForAdmin}
                value={draft.descriptionEn}
                onChange={(e) => updateField('descriptionEn', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>
                Business Description — Tamil ({draft.descriptionTa.length}/750)
              </label>
              <textarea
                rows={4}
                maxLength={750}
                disabled={isLockedForAdmin}
                value={draft.descriptionTa}
                onChange={(e) => updateField('descriptionTa', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          {/* Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className={labelCls}>Street Address / Landmark</label>
              <input
                type="text"
                maxLength={220}
                disabled={isLockedForAdmin}
                value={draft.streetAddress}
                onChange={(e) => updateField('streetAddress', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>City</label>
              <input
                type="text"
                maxLength={80}
                disabled={isLockedForAdmin}
                value={draft.city}
                onChange={(e) => updateField('city', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>State</label>
              <input
                type="text"
                maxLength={80}
                disabled={isLockedForAdmin}
                value={draft.state}
                onChange={(e) => updateField('state', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>PIN / Postal Code</label>
              <input
                type="text"
                maxLength={16}
                disabled={isLockedForAdmin}
                value={draft.postalCode}
                onChange={(e) => updateField('postalCode', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          {/* Contact & Links */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Primary Phone</label>
              <input
                type="tel"
                disabled={isLockedForAdmin}
                value={draft.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Secondary Phone (optional)</label>
              <input
                type="tel"
                disabled={isLockedForAdmin}
                value={draft.secondaryPhone}
                onChange={(e) => updateField('secondaryPhone', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Website URL</label>
              <input
                type="url"
                disabled={isLockedForAdmin}
                value={draft.websiteUrl}
                onChange={(e) => updateField('websiteUrl', e.target.value)}
                placeholder="https://..."
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Google Maps Listing URL</label>
              <input
                type="url"
                disabled={isLockedForAdmin}
                value={draft.googleMapsUrl}
                onChange={(e) => updateField('googleMapsUrl', e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Google Place ID (optional)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  disabled={isLockedForAdmin}
                  value={draft.placeId}
                  onChange={(e) => updateField('placeId', e.target.value)}
                  placeholder="ChIJ..."
                  className={inputCls}
                />
                <button
                  type="button"
                  disabled={isLockedForAdmin}
                  onClick={handleGenerateReviewFromPlaceId}
                  className="px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold whitespace-nowrap shrink-0"
                >
                  Make Review Link
                </button>
              </div>
            </div>
            <div>
              <label className={labelCls}>Direct Google Review Link</label>
              <input
                type="url"
                disabled={isLockedForAdmin}
                value={draft.googleReviewUrl}
                onChange={(e) => updateField('googleReviewUrl', e.target.value)}
                placeholder="https://search.google.com/local/writereview?placeid=..."
                className={inputCls}
              />
            </div>
          </div>

          {/* Attributes & Highlights (Full Add / Edit / Delete) */}
          <div className="space-y-3 pt-3 border-t border-current/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-extrabold">
                Clinic Attributes &amp; Highlights ({draft.attributes.length}/20)
              </h3>
              <span className={`text-[11px] ${mutedTextCls}`}>
                Add, edit, or delete updates automatically &amp; syncs to Cloud Firestore
              </span>
            </div>

            {/* Preset quick toggles */}
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold ${mutedTextCls}`}>
                Quick Presets (click to add/remove)
              </div>
              <div className="flex flex-wrap gap-2">
                {GBP_ATTRIBUTE_PRESETS.map((attr) => {
                  const selected = draft.attributes.some(
                    (a) => a.toLowerCase() === attr.toLowerCase()
                  );
                  return (
                    <button
                      key={attr}
                      type="button"
                      disabled={isLockedForAdmin}
                      onClick={() => handleToggleAttribute(attr)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        selected
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-200'
                          : `${subtleBoxCls} ${mutedTextCls}`
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {attr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Add new custom attribute */}
            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                maxLength={80}
                disabled={isLockedForAdmin}
                value={newAttrInput}
                onChange={(e) => setNewAttrInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddAttribute();
                  }
                }}
                placeholder="Add custom attribute or highlight…"
                className={inputCls}
              />
              <button
                type="button"
                disabled={isLockedForAdmin}
                onClick={handleAddAttribute}
                className="inline-flex items-center gap-1 px-4 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>

            {/* Active Attributes & Highlights list with Edit & Delete */}
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold ${mutedTextCls}`}>
                Active Attributes &amp; Highlights
              </div>
              {draft.attributes.length === 0 ? (
                <div className={`text-xs italic p-3 rounded-xl border border-dashed ${subtleBoxCls} ${mutedTextCls}`}>
                  No attributes or highlights added yet. Toggle a preset above or type a custom one.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {draft.attributes.map((attr, idx) => (
                    <div
                      key={`${attr}-${idx}`}
                      className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold border ${subtleBoxCls}`}
                    >
                      {editingAttrIdx === idx ? (
                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                          <input
                            type="text"
                            maxLength={80}
                            value={editingAttrValue}
                            onChange={(e) => setEditingAttrValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveAttributeEdit(idx);
                              } else if (e.key === 'Escape') {
                                setEditingAttrIdx(null);
                              }
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[#5B21B6] bg-white text-[#23084E] text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveAttributeEdit(idx)}
                            aria-label="Save attribute"
                            className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAttrIdx(null)}
                            aria-label="Cancel edit"
                            className="p-1 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="truncate flex-1">{attr}</span>
                          {!isLockedForAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setEditingAttrIdx(idx);
                                  setEditingAttrValue(attr);
                                }}
                                aria-label={`Edit ${attr}`}
                                title="Edit attribute"
                                className="p-1 rounded-lg text-indigo-600 hover:bg-indigo-500/15"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleRemoveAttribute(idx);
                                }}
                                aria-label={`Delete ${attr}`}
                                title="Delete attribute"
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: HOURS & HOLIDAYS */}
      {subTab === 'hours' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-7 rounded-3xl p-6 space-y-4 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-extrabold">Weekly Regular Hours</h3>
              <button
                type="button"
                disabled={isLockedForAdmin}
                onClick={handleCopyMonToWeek}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${subtleBoxCls}`}
              >
                Copy Mon → Tue–Sat
              </button>
            </div>
            <div className="space-y-2.5">
              {GBP_DAY_ORDER.map((day) => {
                const row = draft.weeklyHours.find((h) => h.day === day)!;
                const setRow = (patch: Partial<typeof row>) => {
                  updateField(
                    'weeklyHours',
                    draft.weeklyHours.map((h) => (h.day === day ? { ...h, ...patch } : h))
                  );
                };
                return (
                  <div
                    key={day}
                    className={`rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 ${subtleBoxCls}`}
                  >
                    <div className="flex items-center gap-3 w-36">
                      <span className="font-bold text-xs w-20">{GBP_DAY_LABELS[day].full}</span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isLockedForAdmin}
                          checked={row.closed}
                          onChange={(e) => setRow({ closed: e.target.checked })}
                          className="accent-rose-500"
                        />
                        Closed
                      </label>
                    </div>
                    {!row.closed && (
                      <div className="flex items-center gap-2 text-xs">
                        <input
                          type="time"
                          disabled={isLockedForAdmin}
                          value={row.open}
                          onChange={(e) => setRow({ open: e.target.value })}
                          className={`px-2.5 py-1.5 rounded-lg border font-mono ${isDark ? 'bg-[#0B061A] border-white/15 text-white' : 'bg-white border-[#E5DDF5]'}`}
                        />
                        <span>to</span>
                        <input
                          type="time"
                          disabled={isLockedForAdmin}
                          value={row.close}
                          onChange={(e) => setRow({ close: e.target.value })}
                          className={`px-2.5 py-1.5 rounded-lg border font-mono ${isDark ? 'bg-[#0B061A] border-white/15 text-white' : 'bg-white border-[#E5DDF5]'}`}
                        />
                        <span className={`hidden sm:inline text-[11px] ${mutedTextCls}`}>
                          ({formatGbpTime12h(row.open)}–{formatGbpTime12h(row.close)})
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className={`lg:col-span-5 rounded-3xl p-6 space-y-4 ${cardCls}`}>
            <h3 className="font-display text-base font-extrabold">Holiday / Special Hours</h3>
            <p className={`text-xs ${mutedTextCls}`}>
              Override regular timings for Pongal, Diwali, Christmas, New Year, or special clinic camps.
            </p>
            <div className="space-y-2.5">
              <input
                type="text"
                disabled={isLockedForAdmin}
                value={newSpecial.label}
                onChange={(e) => setNewSpecial((p) => ({ ...p, label: e.target.value }))}
                placeholder="e.g. Pongal Holiday"
                className={inputCls}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  disabled={isLockedForAdmin}
                  value={newSpecial.date}
                  onChange={(e) => setNewSpecial((p) => ({ ...p, date: e.target.value }))}
                  className={inputCls}
                />
                <label className={`flex items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold border ${subtleBoxCls}`}>
                  <input
                    type="checkbox"
                    disabled={isLockedForAdmin}
                    checked={newSpecial.closed}
                    onChange={(e) => setNewSpecial((p) => ({ ...p, closed: e.target.checked }))}
                  />
                  Closed All Day
                </label>
              </div>
              {!newSpecial.closed && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    disabled={isLockedForAdmin}
                    value={newSpecial.open}
                    onChange={(e) => setNewSpecial((p) => ({ ...p, open: e.target.value }))}
                    className={inputCls}
                  />
                  <input
                    type="time"
                    disabled={isLockedForAdmin}
                    value={newSpecial.close}
                    onChange={(e) => setNewSpecial((p) => ({ ...p, close: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              )}
              <button
                type="button"
                disabled={isLockedForAdmin}
                onClick={handleAddSpecialHours}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Special Hours
              </button>
            </div>

            <div className="space-y-2 pt-2">
              {draft.specialHours.length === 0 ? (
                <p className={`text-xs text-center py-4 ${mutedTextCls}`}>No special holiday hours added yet.</p>
              ) : (
                draft.specialHours.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl p-3 flex items-center justify-between gap-2 text-xs ${subtleBoxCls}`}
                  >
                    <div>
                      <p className="font-bold">{item.label}</p>
                      <p className={`text-[11px] font-mono ${mutedTextCls}`}>
                        {item.date} · {item.closed ? 'Closed' : `${formatGbpTime12h(item.open)} – ${formatGbpTime12h(item.close)}`}
                      </p>
                    </div>
                    {!isLockedForAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            'specialHours',
                            draft.specialHours.filter((h) => h.id !== item.id)
                          )
                        }
                        className="text-rose-500 hover:text-rose-700 p-1"
                        aria-label="Remove special hours"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: POSTS & OFFERS */}
      {subTab === 'posts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-5 rounded-3xl p-6 space-y-3.5 ${cardCls}`}>
            <h3 className="font-display text-base font-extrabold">Create Google Post / Offer</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Post Type</label>
                <select
                  disabled={isLockedForAdmin}
                  value={newPost.type}
                  onChange={(e) => setNewPost((p) => ({ ...p, type: e.target.value as GbpPostType }))}
                  className={inputCls}
                >
                  <option value="update">Clinic Update</option>
                  <option value="offer">Special Offer</option>
                  <option value="event">Camp / Event</option>
                  <option value="health_tip">Physio Health Tip</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Valid Until (optional)</label>
                <input
                  type="date"
                  disabled={isLockedForAdmin}
                  value={newPost.validUntil || ''}
                  onChange={(e) => setNewPost((p) => ({ ...p, validUntil: e.target.value }))}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Title</label>
              <input
                type="text"
                maxLength={100}
                disabled={isLockedForAdmin}
                value={newPost.title}
                onChange={(e) => setNewPost((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Free Posture Screening Camp this Saturday"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Summary / Description</label>
              <textarea
                rows={4}
                maxLength={1200}
                disabled={isLockedForAdmin}
                value={newPost.summary}
                onChange={(e) => setNewPost((p) => ({ ...p, summary: e.target.value }))}
                placeholder="Share clear details patients can read on Google & your website…"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Button Label</label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={isLockedForAdmin}
                  value={newPost.ctaLabel}
                  onChange={(e) => setNewPost((p) => ({ ...p, ctaLabel: e.target.value }))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Coupon Code (optional)</label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={isLockedForAdmin}
                  value={newPost.couponCode || ''}
                  onChange={(e) => setNewPost((p) => ({ ...p, couponCode: e.target.value }))}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Button Link URL (optional)</label>
              <input
                type="url"
                disabled={isLockedForAdmin}
                value={newPost.ctaUrl}
                onChange={(e) => setNewPost((p) => ({ ...p, ctaUrl: e.target.value }))}
                placeholder="https://..."
                className={inputCls}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                disabled={isLockedForAdmin}
                checked={newPost.pinned}
                onChange={(e) => setNewPost((p) => ({ ...p, pinned: e.target.checked }))}
              />
              Pin this post to top
            </label>
            <button
              type="button"
              disabled={isLockedForAdmin}
              onClick={handleAddPost}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Post (Save to Publish)
            </button>
          </div>

          <div className={`lg:col-span-7 rounded-3xl p-6 space-y-3 ${cardCls}`}>
            <h3 className="font-display text-base font-extrabold">
              Published Posts &amp; Offers ({draft.posts.length})
            </h3>
            {draft.posts.length === 0 ? (
              <p className={`text-xs text-center py-8 ${mutedTextCls}`}>
                No posts yet. Create clinic updates, offers, or health tips to showcase on your public profile card and copy directly into Google Business Manager.
              </p>
            ) : (
              draft.posts.map((post) => {
                const copyPayload = `${post.title}\n\n${post.summary}${
                  post.couponCode ? `\n\nOffer Code: ${post.couponCode}` : ''
                }${post.ctaUrl ? `\n${post.ctaUrl}` : ''}`;
                return (
                  <div key={post.id} className={`rounded-2xl p-4 space-y-2 ${subtleBoxCls}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide">
                        <span className="text-[#5B21B6] dark:text-amber-300">
                          {post.type.replace('_', ' ')}
                        </span>
                        {post.pinned && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-300">
                            <Pin className="w-3 h-3" /> Pinned
                          </span>
                        )}
                        <span className={mutedTextCls}>{post.publishedAt}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyText(post.id, copyPayload)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[11px] font-bold"
                        >
                          {copiedId === post.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedId === post.id ? 'Copied' : 'Copy for Google'}
                        </button>
                        {!isLockedForAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                updateField(
                                  'posts',
                                  draft.posts.map((p) => (p.id === post.id ? { ...p, pinned: !p.pinned } : p))
                                )
                              }
                              className={`p-1.5 rounded-lg ${post.pinned ? 'text-amber-500' : mutedTextCls}`}
                              title="Toggle pin"
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateField('posts', draft.posts.filter((p) => p.id !== post.id))
                              }
                              className="p-1.5 rounded-lg text-rose-500"
                              title="Delete post"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-sm font-extrabold">{post.title}</p>
                    <p className={`text-xs leading-relaxed ${mutedTextCls}`}>{post.summary}</p>
                    {post.couponCode && (
                      <p className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-300">
                        Code: {post.couponCode}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB: Q&A & REVIEW REPLIES */}
      {subTab === 'qa_replies' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Q&A Manager */}
          <div className={`lg:col-span-6 rounded-3xl p-6 space-y-4 ${cardCls}`}>
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#5B21B6]" />
              <h3 className="font-display text-base font-extrabold">Business Q&amp;A (Synced to FAQ Schema)</h3>
            </div>
            <div className="space-y-2.5">
              <input
                type="text"
                disabled={isLockedForAdmin}
                value={newFaq.question}
                onChange={(e) => setNewFaq((p) => ({ ...p, question: e.target.value }))}
                placeholder="Patient question…"
                className={inputCls}
              />
              <textarea
                rows={3}
                disabled={isLockedForAdmin}
                value={newFaq.answer}
                onChange={(e) => setNewFaq((p) => ({ ...p, answer: e.target.value }))}
                placeholder="Official clinic answer…"
                className={inputCls}
              />
              <button
                type="button"
                disabled={isLockedForAdmin}
                onClick={handleAddFaq}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" /> Add Q&amp;A
              </button>
            </div>
            <div className="space-y-2.5 pt-2">
              {draft.faqs.map((faq) => (
                <div key={faq.id} className={`rounded-2xl p-3.5 space-y-1.5 ${subtleBoxCls}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold">{faq.question}</p>
                    {!isLockedForAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          updateField('faqs', draft.faqs.filter((f) => f.id !== faq.id))
                        }
                        className="text-rose-500 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className={`text-xs leading-relaxed ${mutedTextCls}`}>{faq.answer}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Bilingual Review Reply Templates */}
          <div className={`lg:col-span-6 rounded-3xl p-6 space-y-4 ${cardCls}`}>
            <div className="flex items-center gap-2">
              <MessageSquareText className="w-4 h-4 text-emerald-500" />
              <h3 className="font-display text-base font-extrabold">Google Review Reply Templates (EN / TA)</h3>
            </div>
            <div className="space-y-2.5">
              {draft.reviewReplyTemplates.map((tpl) => {
                const enOut = renderInterpolated(tpl.replyEn);
                const taOut = renderInterpolated(tpl.replyTa);
                return (
                  <div key={tpl.id} className={`rounded-2xl p-3.5 space-y-2 ${subtleBoxCls}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">{tpl.label}</span>
                      <div className="flex items-center gap-1.5">
                        {enOut && (
                          <button
                            type="button"
                            onClick={() => void copyText(`${tpl.id}-en`, enOut)}
                            className="px-2 py-1 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-bold"
                          >
                            {copiedId === `${tpl.id}-en` ? 'Copied!' : 'Copy EN'}
                          </button>
                        )}
                        {taOut && (
                          <button
                            type="button"
                            onClick={() => void copyText(`${tpl.id}-ta`, taOut)}
                            className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold"
                          >
                            {copiedId === `${tpl.id}-ta` ? 'Copied!' : 'Copy TA'}
                          </button>
                        )}
                        {!isLockedForAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'reviewReplyTemplates',
                                draft.reviewReplyTemplates.filter((t) => t.id !== tpl.id)
                              )
                            }
                            className="text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {enOut && <p className={`text-[11px] leading-relaxed ${mutedTextCls}`}>{enOut}</p>}
                    {taOut && <p className={`text-[11px] leading-relaxed ${mutedTextCls}`}>{taOut}</p>}
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-current/10 space-y-2">
              <p className={`text-[11px] font-bold ${mutedTextCls}`}>Add Reply Template</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={isLockedForAdmin}
                  value={newTemplate.label}
                  onChange={(e) => setNewTemplate((p) => ({ ...p, label: e.target.value }))}
                  placeholder="Label (e.g. Post-Fracture Thanks)"
                  className={inputCls}
                />
                <select
                  disabled={isLockedForAdmin}
                  value={newTemplate.tone}
                  onChange={(e) =>
                    setNewTemplate((p) => ({ ...p, tone: e.target.value as GbpReplyTone }))
                  }
                  className={inputCls}
                >
                  <option value="positive">Positive</option>
                  <option value="neutral">Neutral</option>
                  <option value="followup">Follow-up</option>
                </select>
              </div>
              <textarea
                rows={2}
                disabled={isLockedForAdmin}
                value={newTemplate.replyEn}
                onChange={(e) => setNewTemplate((p) => ({ ...p, replyEn: e.target.value }))}
                placeholder="English reply (supports {{businessName}}, {{phone}})"
                className={inputCls}
              />
              <textarea
                rows={2}
                disabled={isLockedForAdmin}
                value={newTemplate.replyTa}
                onChange={(e) => setNewTemplate((p) => ({ ...p, replyTa: e.target.value }))}
                placeholder="Tamil reply (supports {{businessName}}, {{phone}})"
                className={inputCls}
              />
              <button
                type="button"
                disabled={isLockedForAdmin}
                onClick={handleAddTemplate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" /> Add Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: SEO & PREVIEW */}
      {subTab === 'seo_preview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Simulated Google Search Card */}
          <div className={`lg:col-span-5 rounded-3xl p-6 space-y-4 ${cardCls}`}>
            <h3 className="font-display text-base font-extrabold">Google Search Panel Preview</h3>
            <div className="rounded-2xl bg-white text-[#202124] border border-slate-200 p-4 shadow-sm space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-lg font-bold text-[#202124] leading-tight">
                    {draft.businessNameEn}
                  </h4>
                  <div className="flex items-center gap-1.5 text-xs text-[#5f6368] mt-0.5">
                    <span className="font-bold text-[#202124]">{draft.displayRating.toFixed(1)}</span>
                    <span className="inline-flex">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-3.5 h-3.5 ${
                            n <= Math.round(draft.displayRating)
                              ? 'text-amber-500 fill-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </span>
                    <span>
                      ({draft.displayReviewCount} Google reviews)
                    </span>
                  </div>
                  <p className="text-xs text-[#5f6368] mt-0.5">{draft.primaryCategory}</p>
                </div>
                {draft.verificationStatus === 'verified' && (
                  <BadgeCheck className="w-5 h-5 text-blue-600 shrink-0" />
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Website
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Directions
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Call
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Review
                </span>
              </div>
              <div className="text-xs text-[#3c4043] space-y-1 pt-2 border-t border-slate-100">
                <p>
                  <strong>Address:</strong>{' '}
                  {[draft.streetAddress, draft.city, draft.state, draft.postalCode].filter(Boolean).join(', ') ||
                    'Add address in Profile & Contact'}
                </p>
                <p>
                  <strong>Hours:</strong>{' '}
                  <span className={todaySummary.isOpenNow ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                    {todaySummary.isOpenNow ? 'Open now' : 'Closed'}
                  </span>{' '}
                  · {todaySummary.label}
                </p>
                <p>
                  <strong>Phone:</strong> {draft.phone || 'Add phone number'}
                </p>
              </div>
            </div>
          </div>

          {/* JSON-LD Structured Data */}
          <div className={`lg:col-span-7 rounded-3xl p-6 space-y-3 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold">Live Schema.org JSON-LD</h3>
                <p className={`text-xs ${mutedTextCls}`}>
                  Auto-injected into your public website <code className="font-mono">&lt;head&gt;</code> when enabled.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('jsonld', jsonLdPreview)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                {copiedId === 'jsonld' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'jsonld' ? 'Copied JSON-LD!' : 'Copy JSON-LD'}
              </button>
            </div>
            <pre className="rounded-2xl bg-[#0B061A] text-emerald-200 p-4 text-[11px] font-mono overflow-x-auto max-h-[380px] leading-relaxed">
              {jsonLdPreview}
            </pre>
          </div>
        </div>
      )}
    </form>
  );
}
