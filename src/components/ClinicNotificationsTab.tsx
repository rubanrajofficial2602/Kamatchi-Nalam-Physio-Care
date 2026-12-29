import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  MessageCircle,
  Package,
  RotateCcw,
  Sparkles,
  UserPlus,
  ArrowRight,
  Search,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { DeskStoreSnapshot } from '../types/clinicDesk';
import type { AppointmentRecord } from './BookingSection';
import { formatWhatsAppNumber } from '../lib/appointmentPass';

export type NotificationCategory =
  | 'urgent'
  | 'bookings'
  | 'followups'
  | 'dues'
  | 'packages'
  | 'new_patients';

export interface ClinicNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: 'high' | 'medium' | 'info';
  title: string;
  subtitle: string;
  detail: string;
  timestampLabel: string;
  patientId?: string;
  phone?: string;
  whatsappText?: string;
  actionLabel: string;
  targetTab:
    | 'online'
    | 'existing_patients'
    | 'billing'
    | 'clinical_notes'
    | 'initial_assessment'
    | 'ai_copilot';
}

export const READ_NOTIFS_STORAGE_KEY = 'kn_clinic_read_notifications_v1';

export function loadReadNotificationIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(READ_NOTIFS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(ids).slice(-500);
    window.localStorage.setItem(READ_NOTIFS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildClinicNotifications(
  snapshot: DeskStoreSnapshot,
  onlineAppointments: AppointmentRecord[],
  cms: ClinicCmsConfig,
  currency: string
): ClinicNotificationItem[] {
  const today = getTodayIso();
  const clinicName = cms.clinicProfile.brandName.en;
  const clinicPhone = cms.clinicProfile.phoneValue;
  const items: ClinicNotificationItem[] = [];

  // 1. Pending online bookings
  for (const appt of onlineAppointments) {
    if (appt.status !== 'pending') continue;
    const isUrgent = appt.painScore >= 7 || appt.isPostFracture;
    const waText = `Vanakkam ${appt.patientName}, thank you for booking with ${clinicName}. Your appointment request (${appt.bookingCode}) for ${appt.serviceTitle} on ${appt.appointmentDate} at ${appt.timeSlot} is being confirmed. Helpline: ${clinicPhone}`;
    items.push({
      id: `online-pending:${appt.id}`,
      category: isUrgent ? 'urgent' : 'bookings',
      severity: isUrgent ? 'high' : 'medium',
      title: isUrgent
        ? `Urgent Online Booking: ${appt.patientName}`
        : `New Online Booking: ${appt.patientName}`,
      subtitle: `${appt.bookingCode} • ${appt.appointmentDate} • ${appt.timeSlot}`,
      detail: `${appt.serviceTitle} • Pain ${appt.painScore}/10${
        appt.isPostFracture ? ' • Post-Fracture Priority' : ''
      }`,
      timestampLabel: appt.appointmentDate === today ? 'Today' : appt.appointmentDate,
      phone: appt.patientPhone,
      whatsappText: waText,
      actionLabel: 'Review Booking',
      targetTab: 'online',
    });
  }

  // 2. Today / Overdue clinical follow-ups (latest note per patient)
  const latestNoteByPatient = new Map<string, NonNullable<DeskStoreSnapshot['clinicalNotes']>[number]>();
  for (const note of snapshot.clinicalNotes || []) {
    const existing = latestNoteByPatient.get(note.patientId);
    if (!existing || note.visitDate >= existing.visitDate) {
      latestNoteByPatient.set(note.patientId, note);
    }
  }
  const patientMap = new Map(snapshot.patients.map((p) => [p.id, p]));
  for (const note of latestNoteByPatient.values()) {
    if (!note.nextFollowUpDate) continue;
    if (note.nextFollowUpDate <= today) {
      const patient = patientMap.get(note.patientId);
      const isOverdue = note.nextFollowUpDate < today;
      const phone = patient?.phone || '';
      const waText = `Vanakkam ${note.patientName}, friendly reminder from ${clinicName}: your physiotherapy follow-up session was scheduled for ${note.nextFollowUpDate}. Please call ${clinicPhone} or reply to confirm your preferred slot.`;
      items.push({
        id: `followup:${note.id}:${note.nextFollowUpDate}`,
        category: 'followups',
        severity: isOverdue ? 'high' : 'medium',
        title: isOverdue
          ? `Overdue Follow-Up: ${note.patientName}`
          : `Follow-Up Due Today: ${note.patientName}`,
        subtitle: `${note.patientCode} • Scheduled ${note.nextFollowUpDate}`,
        detail: `Last Pain Score ${note.painScore}/10 • ${
          note.plan ? note.plan.slice(0, 90) : 'Reassessment & rehab progression'
        }`,
        timestampLabel: isOverdue ? `Due ${note.nextFollowUpDate}` : 'Today',
        patientId: note.patientId,
        phone,
        whatsappText: waText,
        actionLabel: 'Open SOAP Chart',
        targetTab: 'clinical_notes',
      });
    }
  }

  // 3. Outstanding invoice dues
  for (const inv of snapshot.invoices) {
    if (inv.paymentStatus === 'void' || inv.balanceDue <= 0) continue;
    const isOverdue = Boolean(inv.dueDate && inv.dueDate < today);
    const waText = `Vanakkam ${inv.patientName}, gentle payment reminder from ${clinicName} for invoice ${inv.invoiceNumber}. Pending balance: ${currency}${inv.balanceDue.toLocaleString('en-IN')}. You may pay via Cash/UPI on your next visit or call ${clinicPhone}.`;
    items.push({
      id: `due:${inv.id}:${Math.round(inv.balanceDue)}`,
      category: 'dues',
      severity: isOverdue || inv.balanceDue >= 2500 ? 'high' : 'medium',
      title: `Pending Balance: ${inv.patientName} (${currency}${inv.balanceDue.toLocaleString('en-IN')})`,
      subtitle: `${inv.invoiceNumber} • Visit ${inv.visitDate}${
        inv.dueDate ? ` • Due ${inv.dueDate}` : ''
      }`,
      detail: `Paid ${currency}${inv.amountPaid.toLocaleString('en-IN')} of ${currency}${inv.totalAmount.toLocaleString('en-IN')} (${inv.packageType})`,
      timestampLabel: isOverdue ? `Overdue ${inv.dueDate}` : inv.visitDate,
      patientId: inv.patientId,
      phone: inv.patientPhone,
      whatsappText: waText,
      actionLabel: 'Open Billing',
      targetTab: 'billing',
    });
  }

  // 4. High pain / post-fracture safety alerts (recently updated patients without completed discharge)
  for (const p of snapshot.patients) {
    if (p.painScore >= 8 || p.isPostFracture) {
      const remaining = Math.max(0, (p.totalSessions || 1) - (p.completedSessions || 0));
      if (remaining === 0 && (p.totalSessions || 0) > 0 && p.painScore < 8) continue;
      items.push({
        id: `clinical-alert:${p.id}:${p.painScore}:${p.isPostFracture ? 'pf' : 'hp'}`,
        category: 'urgent',
        severity: p.painScore >= 8 ? 'high' : 'medium',
        title: `${p.isPostFracture ? 'Post-Fracture Care' : 'High Pain Watch'}: ${p.fullName}`,
        subtitle: `${p.patientCode} • Pain ${p.painScore}/10 • ${p.primaryCondition}`,
        detail: `${p.medicalFlags ? `Flags: ${p.medicalFlags} • ` : ''}${remaining} session(s) remaining`,
        timestampLabel: p.lastVisitDate || p.registrationDate || 'Active',
        patientId: p.id,
        phone: p.phone,
        whatsappText: `Vanakkam ${p.fullName}, checking in from ${clinicName}. How is your pain level today? Please call ${clinicPhone} if symptoms increase or you need to adjust your rehab session.`,
        actionLabel: 'View Patient',
        targetTab: 'existing_patients',
      });
    }
  }

  // 5. Packages near completion (1 session left)
  for (const p of snapshot.patients) {
    const total = Number(p.totalSessions || 0);
    const done = Number(p.completedSessions || 0);
    if (total >= 3 && total - done === 1) {
      const waText = `Vanakkam ${p.fullName}, you have 1 session remaining in your ${p.packageName} at ${clinicName}. Let us know if you would like to continue or renew your rehab plan. Helpline: ${clinicPhone}`;
      items.push({
        id: `pkg-expiring:${p.id}:${done}`,
        category: 'packages',
        severity: 'info',
        title: `Package Ending Soon: ${p.fullName}`,
        subtitle: `${p.patientCode} • ${done}/${total} sessions completed`,
        detail: `${p.packageName} • Consider renewal or discharge assessment`,
        timestampLabel: p.lastVisitDate || today,
        patientId: p.id,
        phone: p.phone,
        whatsappText: waText,
        actionLabel: 'View Patient',
        targetTab: 'existing_patients',
      });
    }
  }

  // 6. Newly registered patients today
  for (const p of snapshot.patients) {
    const regDate = p.registrationDate || (p.createdAt || '').slice(0, 10);
    if (regDate === today) {
      items.push({
        id: `new-patient:${p.id}`,
        category: 'new_patients',
        severity: 'info',
        title: `Registered Today: ${p.fullName}`,
        subtitle: `${p.patientCode} • ${p.primaryCondition}`,
        detail: `${p.packageName} • ${p.phone}${p.referredBy ? ` • Ref: ${p.referredBy}` : ''}`,
        timestampLabel: 'Registered Today',
        patientId: p.id,
        phone: p.phone,
        whatsappText: `Vanakkam ${p.fullName}, welcome to ${clinicName}! Your patient ID is ${p.patientCode}. For appointments or support, call ${clinicPhone}.`,
        actionLabel: 'Open Assessment',
        targetTab: 'initial_assessment',
      });
    }
  }

  const severityWeight = { high: 0, medium: 1, info: 2 };
  items.sort((a, b) => severityWeight[a.severity] - severityWeight[b.severity]);
  return items;
}

interface ClinicNotificationsTabProps {
  notifications: ClinicNotificationItem[];
  readIds: Set<string>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onResetRead: () => void;
  onNavigate: (item: ClinicNotificationItem) => void;
}

const CATEGORY_META: Record<
  'all' | NotificationCategory,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  all: { label: 'All Alerts', icon: Bell },
  urgent: { label: 'Urgent & Clinical', icon: AlertTriangle },
  bookings: { label: 'Online Bookings', icon: Globe },
  followups: { label: 'Follow-Ups', icon: CalendarClock },
  dues: { label: 'Payment Dues', icon: CreditCard },
  packages: { label: 'Packages', icon: Package },
  new_patients: { label: 'New Today', icon: UserPlus },
};

export const ClinicNotificationsTab: React.FC<ClinicNotificationsTabProps> = ({
  notifications,
  readIds,
  onMarkRead,
  onMarkAllRead,
  onResetRead,
  onNavigate,
}) => {
  const [category, setCategory] = useState<'all' | NotificationCategory>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const out: Record<'all' | NotificationCategory, number> = {
      all: notifications.length,
      urgent: 0,
      bookings: 0,
      followups: 0,
      dues: 0,
      packages: 0,
      new_patients: 0,
    };
    for (const n of notifications) {
      out[n.category] += 1;
    }
    return out;
  }, [notifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notifications.filter((n) => {
      if (category !== 'all' && n.category !== category) return false;
      if (onlyUnread && readIds.has(n.id)) return false;
      if (
        q &&
        !`${n.title} ${n.subtitle} ${n.detail}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [notifications, category, onlyUnread, query, readIds]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-[#23084E]/10 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#23084E] via-[#3A1478] to-[#5B21B6] px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
                Clinic Notifications & Smart Alerts
                {unreadCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-bold">
                    {unreadCount} unread
                  </span>
                )}
              </h2>
              <p className="text-xs text-white/80">
                Live cloud-synced reminders for online bookings, follow-ups, pending dues, high-pain safety alerts, and new registrations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              disabled={unreadCount === 0}
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-45 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark All Read
            </button>
            <button
              type="button"
              onClick={onResetRead}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Show Cleared
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="px-6 py-4 bg-[#FAF8FF] border-b border-[#23084E]/10 space-y-3">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CATEGORY_META) as Array<'all' | NotificationCategory>).map((key) => {
              const Meta = CATEGORY_META[key];
              const Icon = Meta.icon;
              const active = category === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border ${
                    active
                      ? 'bg-[#23084E] text-white border-[#23084E] shadow-sm'
                      : 'bg-white text-[#23084E] border-[#23084E]/15 hover:border-[#5B21B6]/40'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {Meta.label}
                  <span
                    className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-[#23084E]/8 text-[#23084E]'
                    }`}
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#23084E]/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search alerts by patient name, ID, invoice..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#23084E]/15 text-xs text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#23084E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
                className="rounded border-[#23084E]/30 text-[#5B21B6] focus:ring-[#5B21B6]"
              />
              Unread only
            </label>
          </div>
        </div>

        {/* List */}
        <div className="p-5 sm:p-6">
          {filtered.length === 0 ? (
            <div className="text-center py-12 px-4 rounded-2xl bg-[#FAF8FF] border border-dashed border-[#23084E]/15">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2.5" />
              <p className="text-sm font-extrabold text-[#23084E]">You are all caught up</p>
              <p className="text-xs text-[#23084E]/65 mt-1">
                No matching alerts right now. New bookings, follow-ups, dues, and patient registrations appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => {
                const isRead = readIds.has(item.id);
                const Meta = CATEGORY_META[item.category];
                const Icon = Meta.icon;
                const badgeStyle =
                  item.severity === 'high'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : item.severity === 'medium'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-violet-50 text-[#5B21B6] border-violet-200';
                const waDigits = item.phone ? formatWhatsAppNumber(item.phone) : '';
                const waUrl =
                  waDigits && item.whatsappText
                    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(item.whatsappText)}`
                    : '';

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isRead
                        ? 'bg-slate-50/70 border-slate-200 opacity-75'
                        : item.severity === 'high'
                        ? 'bg-rose-50/40 border-rose-200 shadow-sm'
                        : 'bg-white border-[#23084E]/12 shadow-sm hover:border-[#5B21B6]/35'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${badgeStyle}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {!isRead && (
                            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                          )}
                          <h3 className="text-sm font-extrabold text-[#23084E] truncate">
                            {item.title}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeStyle}`}
                          >
                            {Meta.label}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-[#23084E]/65 mt-0.5 flex items-center gap-1.5">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{item.subtitle}</span>
                        </p>
                        <p className="text-xs text-[#23084E]/80 mt-1">{item.detail}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate(item)}
                        className="px-3 py-1.5 rounded-xl bg-[#23084E] hover:bg-[#3A1478] text-white text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        {item.actionLabel}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(item.id)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-[#23084E]/15 hover:bg-slate-100 text-[#23084E] text-xs font-bold transition"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-violet-50 border border-violet-200/80 px-4 py-3 text-xs text-[#23084E]/80 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[#5B21B6] shrink-0" />
        <span>
          Alerts are computed live from your cloud-synced patients, online bookings, SOAP follow-up dates, and billing dues — so they stay updated on every computer and device without risking publish resets.
        </span>
      </div>
    </div>
  );
};
