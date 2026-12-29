import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { FeatureUpdateBroadcast } from '../data/defaultCmsConfig';

const ACK_STORAGE_KEY = 'kn_seen_feature_broadcasts_v1';

function loadAcknowledgedKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(ACK_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveAcknowledgedKeys(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(Array.from(keys).slice(-200)));
  } catch {
    // ignore storage errors
  }
}

function getSafeHref(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : '';
  } catch {
    return '';
  }
}

interface FeatureBroadcastModalProps {
  broadcasts?: FeatureUpdateBroadcast[];
  portal: 'public' | 'clinic' | 'admin';
  onNavigateAnchor?: (sectionId: string) => void;
  previewBroadcast?: FeatureUpdateBroadcast | null;
  onClosePreview?: () => void;
}

export const FeatureBroadcastModal: React.FC<FeatureBroadcastModalProps> = ({
  broadcasts,
  portal,
  onNavigateAnchor,
  previewBroadcast,
  onClosePreview,
}) => {
  const [ackKeys, setAckKeys] = useState<Set<string>>(() => loadAcknowledgedKeys());
  const [readChecked, setReadChecked] = useState(false);

  const activeBroadcast = useMemo(() => {
    if (previewBroadcast) return previewBroadcast;
    const list = (broadcasts || []).filter(
      (b) => b.enabled && (b.audience === 'all' || b.audience === portal)
    );
    return (
      list.find((b) => !ackKeys.has(`${b.id}:${b.updatedAt || b.createdAt}`)) || null
    );
  }, [broadcasts, portal, ackKeys, previewBroadcast]);

  if (!activeBroadcast) return null;

  const isPreview = Boolean(previewBroadcast);
  const safeHref = getSafeHref(activeBroadcast.ctaUrl);

  const headerGrad =
    activeBroadcast.severity === 'maintenance'
      ? 'from-slate-900 via-slate-800 to-indigo-950'
      : activeBroadcast.severity === 'important'
        ? 'from-amber-700 via-orange-700 to-rose-800'
        : 'from-[#23084E] via-[#4C1D95] to-[#6D28D9]';

  const SeverityIcon =
    activeBroadcast.severity === 'maintenance'
      ? Wrench
      : activeBroadcast.severity === 'important'
        ? AlertTriangle
        : Sparkles;

  const handleDismiss = () => {
    if (isPreview) {
      onClosePreview?.();
      return;
    }
    const key = `${activeBroadcast.id}:${activeBroadcast.updatedAt || activeBroadcast.createdAt}`;
    setAckKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      saveAcknowledgedKeys(next);
      return next;
    });
    setReadChecked(false);
  };

  const canClose = isPreview || !activeBroadcast.requireAcknowledge || readChecked;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeBroadcast.title}
      className="no-print fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-[#0E0720]/75 backdrop-blur-md"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-white/30 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Big Hero Banner Header */}
        <div
          className={`relative bg-gradient-to-br ${headerGrad} px-6 sm:px-8 py-6 sm:py-7 text-white`}
        >
          <button
            type="button"
            onClick={handleDismiss}
            disabled={!canClose}
            aria-label="Close update notification"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-extrabold uppercase tracking-wider">
              <SeverityIcon className="w-3.5 h-3.5 text-amber-300" />
              {activeBroadcast.severity === 'maintenance'
                ? 'System Notice'
                : activeBroadcast.severity === 'important'
                  ? 'Important Update'
                  : 'New Feature Update'}
            </span>
            {activeBroadcast.version && (
              <span className="px-2.5 py-1 rounded-full bg-amber-400 text-[#1F0B42] text-[11px] font-mono font-extrabold">
                {activeBroadcast.version}
              </span>
            )}
            {isPreview && (
              <span className="px-2.5 py-1 rounded-full bg-cyan-400/25 border border-cyan-200/40 text-cyan-100 text-[10px] font-bold uppercase">
                Live Preview
              </span>
            )}
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight pr-8">
            {activeBroadcast.title}
          </h2>
        </div>

        {/* Body */}
        <div className="px-6 sm:px-8 py-6 space-y-5 max-h-[60vh] overflow-y-auto">
          <p className="text-sm sm:text-[15px] leading-relaxed text-[#2D2145] whitespace-pre-wrap">
            {activeBroadcast.message}
          </p>

          {activeBroadcast.highlights.length > 0 && (
            <div className="rounded-2xl bg-[#FAF8FF] border border-[#E5DDF5] p-4 sm:p-5 space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B21B6]">
                What’s New in This Update
              </p>
              <ul className="space-y-2">
                {activeBroadcast.highlights.map((item, idx) => (
                  <li key={`${idx}-${item}`} className="flex items-start gap-2.5 text-sm text-[#23084E]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!isPreview && activeBroadcast.requireAcknowledge && (
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={readChecked}
                onChange={(e) => setReadChecked(e.target.checked)}
                className="w-4 h-4 rounded border-amber-400 text-[#5B21B6] focus:ring-[#5B21B6]"
              />
              <span>I have read this update notification and want to continue.</span>
            </label>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 sm:px-8 py-4 bg-[#FAF8FF] border-t border-[#E5DDF5] flex flex-wrap items-center justify-between gap-3">
          <div>
            {activeBroadcast.ctaLabel && safeHref && (
              <a
                href={safeHref}
                onClick={(e) => {
                  if (safeHref.startsWith('#')) {
                    e.preventDefault();
                    if (!isPreview) {
                      const key = `${activeBroadcast.id}:${activeBroadcast.updatedAt || activeBroadcast.createdAt}`;
                      const next = new Set(ackKeys);
                      next.add(key);
                      saveAcknowledgedKeys(next);
                      setAckKeys(next);
                    }
                    onClosePreview?.();
                    onNavigateAnchor?.(safeHref.slice(1));
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#5B21B6] hover:underline"
              >
                {activeBroadcast.ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            disabled={!canClose}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#32106D] hover:to-[#6D28D9] disabled:opacity-45 text-white text-xs font-extrabold shadow-md transition inline-flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            {isPreview ? 'Close Preview' : 'Got It — Continue'}
          </button>
        </div>
      </div>
    </div>
  );
};
