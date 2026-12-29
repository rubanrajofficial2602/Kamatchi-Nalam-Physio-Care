import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppointmentRecord } from '../components/BookingSection';
import type { ManagedService } from '../data/defaultCmsConfig';
import type {
  ClinicIncomeRecord,
  DeskBookingRecord,
  DeskExpenseRecord,
  DeskStoreSnapshot,
  PatientInvoiceRecord,
} from '../types/clinicDesk';

export type ReportPeriod =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'custom';

export type ReportSourceFilter = 'all' | 'desk' | 'online';

export interface ReportFilterOptions {
  source: ReportSourceFilter;
  period: ReportPeriod;
  anchorDate: string; // YYYY-MM-DD (used for daily/weekly)
  month: number; // 1-12 (used for monthly)
  quarter: number; // 1-4 (used for quarterly)
  year: number; // YYYY (used for monthly/quarterly/yearly)
  customStart: string;
  customEnd: string;
  status: string; // 'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled'
  serviceId: string; // 'all' | service.id
}

export interface UnifiedReportAppointment {
  id: string;
  source: 'online' | 'desk';
  bookingCode: string;
  appointmentDate: string;
  timeSlot: string;
  slotKey: string;
  patientName: string;
  patientPhone: string;
  patientEmail: string;
  serviceId: string;
  serviceTitle: string;
  painScore: number;
  isPostFracture: boolean;
  language: 'en' | 'ta' | 'hi';
  normalizedStatus: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  rawStatusLabel: string;
  visitType: string;
  notes: string;
  clinicNotes: string;
}

export interface SpecialtyBreakdownRow {
  serviceId: string;
  serviceTitle: string;
  total: number;
  confirmedOrCompleted: number;
  cancelled: number;
  postFractureCount: number;
  avgPain: number;
}

export interface TimelineBucket {
  key: string;
  label: string;
  total: number;
  postFracture: number;
}

export interface FinancialPeriodSummary {
  currencySymbol: string;
  invoicesIssued: number;
  billedTotal: number;
  collectedTotal: number;
  outstandingDue: number;
  manualIncomeTotal: number;
  expensesTotal: number;
  netCashflow: number;
}

export interface ComputedClinicReport {
  clinicName: string;
  specialistName: string;
  clinicAddress: string;
  clinicPhone: string;
  generatedAtIso: string;
  sourceFilter: ReportSourceFilter;
  periodLabel: string;
  startDate: string;
  endDate: string;
  totalAppointments: number;
  onlineCount: number;
  deskCount: number;
  pendingCount: number;
  confirmedCount: number;
  completedCount: number;
  cancelledCount: number;
  activeRatePct: number;
  postFractureCount: number;
  postFracturePct: number;
  avgPainScore: number;
  languageCounts: {
    en: number;
    ta: number;
    hi: number;
  };
  financial: FinancialPeriodSummary;
  specialtyBreakdown: SpecialtyBreakdownRow[];
  timelineBuckets: TimelineBucket[];
  appointments: UnifiedReportAppointment[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isValidYmd(s: string | undefined): s is string {
  return Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));
}

export function resolveReportRange(filters: ReportFilterOptions): {
  startDate: string;
  endDate: string;
  periodLabel: string;
} {
  const yr = Number.isFinite(filters.year) ? filters.year : new Date().getFullYear();
  const mo = Math.min(12, Math.max(1, Number(filters.month) || 1));

  if (filters.period === 'daily') {
    const day = isValidYmd(filters.anchorDate) ? filters.anchorDate : formatDateYmd(new Date());
    return {
      startDate: day,
      endDate: day,
      periodLabel: `Daily Report · ${day}`,
    };
  }

  if (filters.period === 'weekly') {
    const anchor = isValidYmd(filters.anchorDate) ? filters.anchorDate : formatDateYmd(new Date());
    const base = new Date(`${anchor}T00:00:00`);
    const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
    const dayOfWeek = safeBase.getDay(); // 0 Sun..6 Sat
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = new Date(safeBase);
    start.setDate(safeBase.getDate() + mondayOffset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const startStr = formatDateYmd(start);
    const endStr = formatDateYmd(end);
    return {
      startDate: startStr,
      endDate: endStr,
      periodLabel: `Weekly Report · ${startStr} to ${endStr}`,
    };
  }

  if (filters.period === 'monthly') {
    const lastDay = new Date(yr, mo, 0).getDate();
    const monthName = new Date(yr, mo - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    return {
      startDate: `${yr}-${pad2(mo)}-01`,
      endDate: `${yr}-${pad2(mo)}-${pad2(lastDay)}`,
      periodLabel: `Monthly Report · ${monthName}`,
    };
  }

  if (filters.period === 'quarterly') {
    const q = Math.min(4, Math.max(1, Number(filters.quarter) || 1));
    const startMonth = (q - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const lastDay = new Date(yr, endMonth, 0).getDate();
    return {
      startDate: `${yr}-${pad2(startMonth)}-01`,
      endDate: `${yr}-${pad2(endMonth)}-${pad2(lastDay)}`,
      periodLabel: `Quarterly Report · Q${q} ${yr}`,
    };
  }

  if (filters.period === 'yearly') {
    return {
      startDate: `${yr}-01-01`,
      endDate: `${yr}-12-31`,
      periodLabel: `Yearly Report · ${yr}`,
    };
  }

  const rawStart = isValidYmd(filters.customStart) ? filters.customStart : `${yr}-01-01`;
  const rawEnd = isValidYmd(filters.customEnd) ? filters.customEnd : formatDateYmd(new Date());
  const [startDate, endDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  return {
    startDate,
    endDate,
    periodLabel: `Custom Range · ${startDate} to ${endDate}`,
  };
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function mapOnlineAppointment(apt: AppointmentRecord): UnifiedReportAppointment {
  const rawStatus = apt.status || 'pending';
  const normalizedStatus: UnifiedReportAppointment['normalizedStatus'] =
    rawStatus === 'confirmed' || rawStatus === 'completed' || rawStatus === 'cancelled'
      ? rawStatus
      : 'pending';
  const lang = apt.language === 'ta' || apt.language === 'hi' ? apt.language : 'en';
  return {
    id: `online-${apt.id}`,
    source: 'online',
    bookingCode: apt.bookingCode || 'ONLINE',
    appointmentDate: apt.appointmentDate || '',
    timeSlot: apt.timeSlot || '',
    slotKey: apt.slotKey || '',
    patientName: apt.patientName || 'Patient',
    patientPhone: apt.patientPhone || '',
    patientEmail: apt.patientEmail || '',
    serviceId: apt.serviceId || 'general',
    serviceTitle: apt.serviceTitle || 'Orthopedic Consultation',
    painScore: Number(apt.painScore) || 0,
    isPostFracture: Boolean(apt.isPostFracture),
    language: lang,
    normalizedStatus,
    rawStatusLabel: rawStatus,
    visitType: 'Online Web',
    notes: apt.notes || '',
    clinicNotes: apt.clinicNotes || '',
  };
}

function mapDeskBooking(b: DeskBookingRecord): UnifiedReportAppointment {
  let normalizedStatus: UnifiedReportAppointment['normalizedStatus'] = 'pending';
  let rawStatusLabel = 'Waiting';
  if (b.queueStatus === 'checked_in' || b.queueStatus === 'in_session') {
    normalizedStatus = 'confirmed';
    rawStatusLabel = b.queueStatus === 'in_session' ? 'In Therapy' : 'Checked In';
  } else if (b.queueStatus === 'completed') {
    normalizedStatus = 'completed';
    rawStatusLabel = 'Completed';
  } else if (b.queueStatus === 'cancelled') {
    normalizedStatus = 'cancelled';
    rawStatusLabel = 'Cancelled';
  }

  return {
    id: `desk-${b.id}`,
    source: 'desk',
    bookingCode: b.bookingCode || 'DESK',
    appointmentDate: b.appointmentDate || '',
    timeSlot: b.timeSlot || '',
    slotKey: b.slotKey || '',
    patientName: b.patientName || 'Patient',
    patientPhone: b.patientPhone || '',
    patientEmail: '',
    serviceId: b.serviceId || 'general',
    serviceTitle: b.serviceTitle || 'Orthopedic Physiotherapy',
    painScore: Number(b.painScore) || 0,
    isPostFracture: Boolean(b.isPostFracture),
    language: 'en',
    normalizedStatus,
    rawStatusLabel,
    visitType: b.visitType || 'Walk-In',
    notes: b.notes || '',
    clinicNotes: '',
  };
}

export function buildClinicReport(
  onlineAppointments: AppointmentRecord[],
  deskSnapshot: DeskStoreSnapshot,
  services: ManagedService[],
  filters: ReportFilterOptions,
  clinicMeta: {
    clinicName: string;
    specialistName: string;
    clinicAddress: string;
    clinicPhone: string;
    currencySymbol?: string;
  }
): ComputedClinicReport {
  const { startDate, endDate, periodLabel } = resolveReportRange(filters);
  const currencySymbol = clinicMeta.currencySymbol || '₹';

  // Combine sources according to source filter (deduplicate if desk note references online bookingCode)
  const onlineMapped =
    filters.source === 'desk' ? [] : (onlineAppointments || []).map(mapOnlineAppointment);
  const deskMapped =
    filters.source === 'online' ? [] : (deskSnapshot.bookings || []).map(mapDeskBooking);

  const combined = [...deskMapped, ...onlineMapped];

  const filtered = combined
    .filter((apt) => {
      const dateOk =
        Boolean(apt.appointmentDate) &&
        apt.appointmentDate >= startDate &&
        apt.appointmentDate <= endDate;
      const statusOk =
        filters.status === 'all' || apt.normalizedStatus === filters.status;
      const serviceOk =
        filters.serviceId === 'all' || apt.serviceId === filters.serviceId;
      return dateOk && statusOk && serviceOk;
    })
    .sort((a, b) => {
      if (a.appointmentDate !== b.appointmentDate) {
        return a.appointmentDate.localeCompare(b.appointmentDate);
      }
      return (a.slotKey || '').localeCompare(b.slotKey || '');
    });

  let onlineCount = 0;
  let deskCount = 0;
  let pendingCount = 0;
  let confirmedCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let postFractureCount = 0;
  let totalPain = 0;
  const languageCounts = { en: 0, ta: 0, hi: 0 };

  const specialtyMap = new Map<
    string,
    {
      serviceId: string;
      serviceTitle: string;
      total: number;
      confirmedOrCompleted: number;
      cancelled: number;
      postFractureCount: number;
      painSum: number;
    }
  >();

  for (const svc of services) {
    specialtyMap.set(svc.id, {
      serviceId: svc.id,
      serviceTitle: svc.title.en,
      total: 0,
      confirmedOrCompleted: 0,
      cancelled: 0,
      postFractureCount: 0,
      painSum: 0,
    });
  }

  for (const apt of filtered) {
    if (apt.source === 'online') onlineCount += 1;
    else deskCount += 1;

    if (apt.normalizedStatus === 'pending') pendingCount += 1;
    else if (apt.normalizedStatus === 'confirmed') confirmedCount += 1;
    else if (apt.normalizedStatus === 'completed') completedCount += 1;
    else if (apt.normalizedStatus === 'cancelled') cancelledCount += 1;

    if (apt.isPostFracture) postFractureCount += 1;
    totalPain += Number(apt.painScore) || 0;

    if (apt.language === 'ta') languageCounts.ta += 1;
    else if (apt.language === 'hi') languageCounts.hi += 1;
    else languageCounts.en += 1;

    const existing = specialtyMap.get(apt.serviceId) || {
      serviceId: apt.serviceId,
      serviceTitle: apt.serviceTitle || apt.serviceId,
      total: 0,
      confirmedOrCompleted: 0,
      cancelled: 0,
      postFractureCount: 0,
      painSum: 0,
    };

    existing.total += 1;
    if (apt.normalizedStatus === 'confirmed' || apt.normalizedStatus === 'completed') {
      existing.confirmedOrCompleted += 1;
    }
    if (apt.normalizedStatus === 'cancelled') {
      existing.cancelled += 1;
    }
    if (apt.isPostFracture) {
      existing.postFractureCount += 1;
    }
    existing.painSum += Number(apt.painScore) || 0;
    specialtyMap.set(apt.serviceId, existing);
  }

  const totalAppointments = filtered.length;
  const activeRatePct =
    totalAppointments > 0
      ? Math.round(((confirmedCount + completedCount) / totalAppointments) * 100)
      : 0;
  const postFracturePct =
    totalAppointments > 0 ? Math.round((postFractureCount / totalAppointments) * 100) : 0;
  const avgPainScore =
    totalAppointments > 0 ? Math.round((totalPain / totalAppointments) * 10) / 10 : 0;

  const specialtyBreakdown: SpecialtyBreakdownRow[] = Array.from(specialtyMap.values())
    .filter((row) => row.total > 0 || filters.serviceId === 'all')
    .map((row) => ({
      serviceId: row.serviceId,
      serviceTitle: row.serviceTitle,
      total: row.total,
      confirmedOrCompleted: row.confirmedOrCompleted,
      cancelled: row.cancelled,
      postFractureCount: row.postFractureCount,
      avgPain: row.total > 0 ? Math.round((row.painSum / row.total) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  // Build trend timeline buckets tailored to selected period (never truncated arbitrarily)
  const timelineBuckets: TimelineBucket[] = [];
  if (filters.period === 'yearly') {
    for (let m = 1; m <= 12; m += 1) {
      const prefix = `${filters.year}-${pad2(m)}`;
      const matching = filtered.filter((a) => a.appointmentDate.startsWith(prefix));
      timelineBuckets.push({
        key: prefix,
        label: MONTH_LABELS[m - 1],
        total: matching.length,
        postFracture: matching.filter((a) => a.isPostFracture).length,
      });
    }
  } else if (filters.period === 'quarterly') {
    const q = Math.min(4, Math.max(1, filters.quarter));
    const startM = (q - 1) * 3 + 1;
    for (let m = startM; m < startM + 3; m += 1) {
      const prefix = `${filters.year}-${pad2(m)}`;
      const matching = filtered.filter((a) => a.appointmentDate.startsWith(prefix));
      timelineBuckets.push({
        key: prefix,
        label: `${MONTH_LABELS[m - 1]} ${filters.year}`,
        total: matching.length,
        postFracture: matching.filter((a) => a.isPostFracture).length,
      });
    }
  } else if (filters.period === 'daily') {
    const morning = filtered.filter((a) => Number(a.slotKey || '0') < 1400);
    const evening = filtered.filter((a) => Number(a.slotKey || '0') >= 1400);
    timelineBuckets.push(
      {
        key: 'morning',
        label: 'Morning Shift',
        total: morning.length,
        postFracture: morning.filter((a) => a.isPostFracture).length,
      },
      {
        key: 'evening',
        label: 'Evening Shift',
        total: evening.length,
        postFracture: evening.filter((a) => a.isPostFracture).length,
      }
    );
  } else {
    // Group by appointmentDate across full range (monthly/weekly/custom)
    const byDate = new Map<string, { total: number; postFracture: number }>();
    for (const apt of filtered) {
      const prev = byDate.get(apt.appointmentDate) || { total: 0, postFracture: 0 };
      prev.total += 1;
      if (apt.isPostFracture) prev.postFracture += 1;
      byDate.set(apt.appointmentDate, prev);
    }
    Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([dateKey, counts]) => {
        timelineBuckets.push({
          key: dateKey,
          label: dateKey.length >= 10 ? dateKey.slice(5) : dateKey,
          total: counts.total,
          postFracture: counts.postFracture,
        });
      });
  }

  // Compute Financial Summary for the selected window
  const periodInvoices: PatientInvoiceRecord[] = (deskSnapshot.invoices || []).filter(
    (inv) =>
      inv.paymentStatus !== 'void' &&
      inv.visitDate >= startDate &&
      inv.visitDate <= endDate &&
      (filters.serviceId === 'all' || inv.serviceId === filters.serviceId)
  );
  const billedTotal = periodInvoices.reduce((s, inv) => s + (Number(inv.totalAmount) || 0), 0);
  const outstandingDue = periodInvoices.reduce((s, inv) => s + (Number(inv.balanceDue) || 0), 0);

  // Payment collections recorded inside [startDate, endDate]
  const collectedFromInvoices = (deskSnapshot.invoices || [])
    .filter((inv) => inv.paymentStatus !== 'void')
    .flatMap((inv) => inv.payments || [])
    .filter((p) => {
      const d = (p.recordedAt || '').slice(0, 10);
      return d >= startDate && d <= endDate;
    })
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);

  const periodManualIncomes: ClinicIncomeRecord[] = (deskSnapshot.incomes || []).filter(
    (inc) => inc.incomeDate >= startDate && inc.incomeDate <= endDate
  );
  const manualIncomeTotal = periodManualIncomes.reduce(
    (s, inc) => s + (Number(inc.amount) || 0),
    0
  );

  const periodExpenses: DeskExpenseRecord[] = (deskSnapshot.expenses || []).filter(
    (ex) => ex.expenseDate >= startDate && ex.expenseDate <= endDate
  );
  const expensesTotal = periodExpenses.reduce((s, ex) => s + (Number(ex.amount) || 0), 0);

  const collectedTotal = collectedFromInvoices + manualIncomeTotal;
  const netCashflow = collectedTotal - expensesTotal;

  return {
    clinicName: clinicMeta.clinicName,
    specialistName: clinicMeta.specialistName,
    clinicAddress: clinicMeta.clinicAddress,
    clinicPhone: clinicMeta.clinicPhone,
    generatedAtIso: new Date().toISOString(),
    sourceFilter: filters.source,
    periodLabel,
    startDate,
    endDate,
    totalAppointments,
    onlineCount,
    deskCount,
    pendingCount,
    confirmedCount,
    completedCount,
    cancelledCount,
    activeRatePct,
    postFractureCount,
    postFracturePct,
    avgPainScore,
    languageCounts,
    financial: {
      currencySymbol,
      invoicesIssued: periodInvoices.length,
      billedTotal,
      collectedTotal,
      outstandingDue,
      manualIncomeTotal,
      expensesTotal,
      netCashflow,
    },
    specialtyBreakdown,
    timelineBuckets,
    appointments: filtered,
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
    URL.revokeObjectURL(url);
  }, 1500);
}

function sanitizeFileSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'clinic-report'
  );
}

function pdfSafeText(val: string | number | boolean | undefined | null): string {
  return String(val ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[·•]/g, '|')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatMoneyAscii(currency: string, val: number): string {
  const prefix = currency === '₹' ? 'Rs. ' : currency;
  return `${prefix}${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(val: string | number | boolean | undefined | null): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportReportCsv(report: ComputedClinicReport): void {
  const cur = report.financial.currencySymbol;
  const lines: string[] = [];
  lines.push(
    ['Clinic Report', report.clinicName, report.periodLabel].map(escapeCsvCell).join(',')
  );
  lines.push(
    [
      'Date Range',
      `${report.startDate} to ${report.endDate}`,
      `Source: ${report.sourceFilter.toUpperCase()}`,
      `Generated ${report.generatedAtIso.slice(0, 10)}`,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');
  lines.push(
    [
      'Total Appointments',
      'Clinic Desk',
      'Online Web',
      'Active/Done Rate %',
      'Pending',
      'Confirmed',
      'Completed',
      'Cancelled',
      'Post-Fracture',
      'Avg Pain',
      'Collected Revenue',
      'Billed Total',
      'Outstanding Due',
      'Expenses',
      'Net Cashflow',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    [
      report.totalAppointments,
      report.deskCount,
      report.onlineCount,
      `${report.activeRatePct}%`,
      report.pendingCount,
      report.confirmedCount,
      report.completedCount,
      report.cancelledCount,
      report.postFractureCount,
      `${report.avgPainScore}/10`,
      `${cur}${report.financial.collectedTotal}`,
      `${cur}${report.financial.billedTotal}`,
      `${cur}${report.financial.outstandingDue}`,
      `${cur}${report.financial.expensesTotal}`,
      `${cur}${report.financial.netCashflow}`,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');
  lines.push(
    [
      'Source',
      'Booking Code',
      'Date',
      'Time Slot',
      'Patient Name',
      'Phone',
      'Specialty',
      'Visit Type',
      'Pain Score',
      'Post-Fracture',
      'Language',
      'Status',
      'Notes',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const apt of report.appointments) {
    lines.push(
      [
        apt.source === 'online' ? 'Online' : 'Clinic Desk',
        apt.bookingCode,
        apt.appointmentDate,
        apt.timeSlot,
        apt.patientName,
        apt.patientPhone,
        apt.serviceTitle,
        apt.visitType,
        `${apt.painScore}/10`,
        apt.isPostFracture ? 'Yes' : 'No',
        (apt.language || 'en').toUpperCase(),
        apt.rawStatusLabel,
        apt.clinicNotes || apt.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(
    blob,
    `kamatchi-nalam-report-${sanitizeFileSlug(report.periodLabel)}.csv`
  );
}

function escapeHtml(s: string | number | boolean | undefined | null): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportReportExcel(report: ComputedClinicReport): void {
  const cur = report.financial.currencySymbol;
  const specialtyRows = report.specialtyBreakdown
    .filter((s) => s.total > 0)
    .map(
      (s) => `
      <tr>
        <td>${escapeHtml(s.serviceTitle)}</td>
        <td>${s.total}</td>
        <td>${s.confirmedOrCompleted}</td>
        <td>${s.cancelled}</td>
        <td>${s.postFractureCount}</td>
        <td>${s.avgPain}/10</td>
      </tr>`
    )
    .join('');

  const aptRows = report.appointments
    .map(
      (a) => `
      <tr>
        <td>${a.source === 'online' ? 'Online' : 'Clinic Desk'}</td>
        <td>${escapeHtml(a.bookingCode)}</td>
        <td>${escapeHtml(a.appointmentDate)}</td>
        <td>${escapeHtml(a.timeSlot)}</td>
        <td>${escapeHtml(a.patientName)}</td>
        <td>${escapeHtml(a.patientPhone)}</td>
        <td>${escapeHtml(a.serviceTitle)}</td>
        <td>${escapeHtml(a.visitType)}</td>
        <td>${a.painScore}/10</td>
        <td>${a.isPostFracture ? 'Yes' : 'No'}</td>
        <td>${escapeHtml(a.rawStatusLabel)}</td>
        <td>${escapeHtml(a.clinicNotes || a.notes || '')}</td>
      </tr>`
    )
    .join('');

  const html = `
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: Arial, sans-serif; color: #170F26; }
        h1 { color: #23084E; font-size: 18px; }
        h2 { color: #5B21B6; font-size: 14px; margin-top: 18px; }
        table { border-collapse: collapse; width: 100%; margin-top: 8px; }
        th { background-color: #23084E; color: #FFFFFF; padding: 8px; border: 1px solid #D5C7F2; font-size: 12px; text-align: left; }
        td { padding: 6px 8px; border: 1px solid #E5DDF5; font-size: 12px; }
      </style>
    </head>
    <body>
      <h1>${escapeHtml(report.clinicName)} - ${escapeHtml(report.periodLabel)}</h1>
      <p>Specialist: ${escapeHtml(report.specialistName)} | Range: ${escapeHtml(report.startDate)} to ${escapeHtml(report.endDate)} | Generated: ${escapeHtml(report.generatedAtIso.slice(0, 10))}</p>
      <h2>Executive &amp; Financial Summary</h2>
      <table>
        <tr>
          <th>Total Visits</th><th>Desk / Online</th><th>Active/Done Rate</th><th>Pending</th><th>Confirmed</th><th>Completed</th><th>Cancelled</th><th>Post-Fracture</th><th>Collected</th><th>Expenses</th><th>Net Cashflow</th>
        </tr>
        <tr>
          <td>${report.totalAppointments}</td>
          <td>${report.deskCount} / ${report.onlineCount}</td>
          <td>${report.activeRatePct}%</td>
          <td>${report.pendingCount}</td>
          <td>${report.confirmedCount}</td>
          <td>${report.completedCount}</td>
          <td>${report.cancelledCount}</td>
          <td>${report.postFractureCount} (${report.postFracturePct}%)</td>
          <td>${escapeHtml(cur)}${report.financial.collectedTotal.toLocaleString('en-IN')}</td>
          <td>${escapeHtml(cur)}${report.financial.expensesTotal.toLocaleString('en-IN')}</td>
          <td>${escapeHtml(cur)}${report.financial.netCashflow.toLocaleString('en-IN')}</td>
        </tr>
      </table>
      <h2>Specialty Breakdown</h2>
      <table>
        <tr><th>Orthopedic Specialty</th><th>Total</th><th>Confirmed/Completed</th><th>Cancelled</th><th>Post-Fracture</th><th>Avg Pain</th></tr>
        ${specialtyRows || '<tr><td colspan="6">No appointments in selected period.</td></tr>'}
      </table>
      <h2>Appointment Ledger</h2>
      <table>
        <tr><th>Source</th><th>Booking Code</th><th>Date</th><th>Time Slot</th><th>Patient</th><th>Phone</th><th>Specialty</th><th>Visit Type</th><th>Pain</th><th>Post-Fracture</th><th>Status</th><th>Notes</th></tr>
        ${aptRows || '<tr><td colspan="12">No records matching filter.</td></tr>'}
      </table>
    </body>
  </html>`;

  const blob = new Blob(['\uFEFF' + html], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  triggerDownload(
    blob,
    `kamatchi-nalam-report-${sanitizeFileSlug(report.periodLabel)}.xls`
  );
}

export function exportReportJson(report: ComputedClinicReport): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(
    blob,
    `kamatchi-nalam-report-${sanitizeFileSlug(report.periodLabel)}.json`
  );
}

export function exportReportPdf(report: ComputedClinicReport): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const cur = report.financial.currencySymbol;

  // Royal Violet Banner
  doc.setFillColor(35, 8, 78);
  doc.rect(0, 0, 595, 92, 'F');

  doc.setTextColor(221, 214, 254);
  doc.setFontSize(9);
  doc.text('ORTHOPEDIC CLINIC OPERATIONS & FINANCIAL REPORT', 40, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(pdfSafeText(report.clinicName), 40, 50);

  doc.setFontSize(10);
  doc.setTextColor(237, 233, 254);
  doc.text(
    pdfSafeText(`${report.periodLabel} | ${report.specialistName}`),
    40,
    70
  );

  // Operational & Financial KPI Table
  autoTable(doc, {
    startY: 110,
    head: [
      [
        'Total Visits',
        'Desk / Online',
        'Active Rate',
        'Completed',
        'Post-Fracture',
        'Collected',
        'Expenses',
        'Net Cashflow',
      ],
    ],
    body: [
      [
        String(report.totalAppointments),
        `${report.deskCount} / ${report.onlineCount}`,
        `${report.activeRatePct}%`,
        String(report.completedCount),
        `${report.postFractureCount} (${report.postFracturePct}%)`,
        formatMoneyAscii(cur, report.financial.collectedTotal),
        formatMoneyAscii(cur, report.financial.expensesTotal),
        formatMoneyAscii(cur, report.financial.netCashflow),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [91, 33, 182], textColor: 255, fontSize: 8 },
    bodyStyles: { textColor: [23, 15, 38], fontSize: 9, fontStyle: 'bold' },
  });

  // Specialty Breakdown
  const afterKpiY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 168;

  doc.setTextColor(35, 8, 78);
  doc.setFontSize(12);
  doc.text('Specialty Breakdown', 40, afterKpiY + 24);

  const activeSpecs = report.specialtyBreakdown.filter((r) => r.total > 0);
  autoTable(doc, {
    startY: afterKpiY + 32,
    head: [
      ['Specialty', 'Total', 'Confirmed/Done', 'Cancelled', 'Post-Fracture', 'Avg Pain'],
    ],
    body:
      activeSpecs.length > 0
        ? activeSpecs.map((r) => [
            pdfSafeText(r.serviceTitle),
            String(r.total),
            String(r.confirmedOrCompleted),
            String(r.cancelled),
            String(r.postFractureCount),
            `${r.avgPain}/10`,
          ])
        : [['No appointments in this period', '0', '0', '0', '0', '0/10']],
    theme: 'striped',
    headStyles: { fillColor: [35, 8, 78], textColor: 255, fontSize: 8 },
    bodyStyles: { textColor: [23, 15, 38], fontSize: 8 },
  });

  // Appointment Ledger
  const afterSpecY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 280;

  doc.setTextColor(35, 8, 78);
  doc.setFontSize(12);
  doc.text(
    `Appointment Ledger (${report.appointments.length} Records)`,
    40,
    afterSpecY + 24
  );

  autoTable(doc, {
    startY: afterSpecY + 32,
    head: [['Source', 'Code', 'Date', 'Slot', 'Patient', 'Specialty', 'Pain', 'Status']],
    body:
      report.appointments.length > 0
        ? report.appointments.map((a) => [
            a.source === 'online' ? 'Online' : 'Desk',
            pdfSafeText(a.bookingCode),
            pdfSafeText(a.appointmentDate),
            pdfSafeText(a.timeSlot),
            pdfSafeText(a.patientName),
            pdfSafeText(a.serviceTitle),
            `${a.painScore}/10`,
            pdfSafeText(a.rawStatusLabel.toUpperCase()),
          ])
        : [['-', '-', '-', '-', 'No matching bookings', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [91, 33, 182], textColor: 255, fontSize: 7.5 },
    bodyStyles: { textColor: [23, 15, 38], fontSize: 7.5 },
  });

  doc.save(`kamatchi-nalam-report-${sanitizeFileSlug(report.periodLabel)}.pdf`);
}

export function exportReportPng(report: ComputedClinicReport): void {
  const width = 1280;
  const height = 960;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cur = report.financial.currencySymbol;

  ctx.fillStyle = '#FAF8FF';
  ctx.fillRect(0, 0, width, height);

  // Header Band
  const grad = ctx.createLinearGradient(0, 0, width, 160);
  grad.addColorStop(0, '#23084E');
  grad.addColorStop(1, '#5B21B6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 160);

  ctx.fillStyle = '#DDD6FE';
  ctx.font = '600 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('CLINICAL OPERATIONS & FINANCIAL REPORT', 56, 48);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(report.clinicName.slice(0, 48), 56, 92);

  ctx.fillStyle = '#EDE9FE';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${pdfSafeText(report.periodLabel)}  |  ${report.startDate} to ${report.endDate}`,
    56,
    130
  );

  // 4 KPI Cards
  const kpis = [
    {
      label: 'TOTAL VISITS',
      value: `${report.totalAppointments}`,
      sub: `${report.deskCount} Desk · ${report.onlineCount} Online`,
    },
    {
      label: 'ACTIVE / DONE RATE',
      value: `${report.activeRatePct}%`,
      sub: `${report.completedCount} completed · ${report.cancelledCount} cancelled`,
    },
    {
      label: 'COLLECTED REVENUE',
      value: formatMoneyAscii(cur, report.financial.collectedTotal),
      sub: `Billed ${formatMoneyAscii(cur, report.financial.billedTotal)}`,
    },
    {
      label: 'NET CASHFLOW',
      value: formatMoneyAscii(cur, report.financial.netCashflow),
      sub: `Expenses ${formatMoneyAscii(cur, report.financial.expensesTotal)}`,
    },
  ];

  const cardW = 276;
  const gap = 21;
  kpis.forEach((k, idx) => {
    const x = 56 + idx * (cardW + gap);
    const y = 192;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E5DDF5';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, cardW, 136);
    ctx.strokeRect(x, y, cardW, 136);

    ctx.fillStyle = '#5B21B6';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(k.label, x + 20, y + 36);

    ctx.fillStyle = '#23084E';
    ctx.font = '700 28px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value.slice(0, 16), x + 20, y + 78);

    ctx.fillStyle = '#4D3F68';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(k.sub.slice(0, 32), x + 20, y + 112);
  });

  // Specialty Bar Breakdown Panel
  const panelY = 360;
  const panelW = width - 112;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E5DDF5';
  ctx.fillRect(56, panelY, panelW, 540);
  ctx.strokeRect(56, panelY, panelW, 540);

  ctx.fillStyle = '#23084E';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('Specialty Visit Distribution', 84, panelY + 46);

  const topRows = report.specialtyBreakdown.filter((r) => r.total > 0).slice(0, 9);
  const maxVal = Math.max(1, ...topRows.map((r) => r.total));

  if (topRows.length === 0) {
    ctx.fillStyle = '#4D3F68';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('No appointments recorded for the selected period.', 84, panelY + 110);
  } else {
    topRows.forEach((row, i) => {
      const ry = panelY + 86 + i * 48;
      ctx.fillStyle = '#170F26';
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(row.serviceTitle.slice(0, 32), 84, ry + 18);

      const barX = 400;
      const barMaxW = 580;
      const barW = Math.max(16, (row.total / maxVal) * barMaxW);

      ctx.fillStyle = '#F3EEFC';
      ctx.fillRect(barX, ry, barMaxW, 24);

      ctx.fillStyle = '#5B21B6';
      ctx.fillRect(barX, ry, barW, 24);

      ctx.fillStyle = '#23084E';
      ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(
        `${row.total} (${row.postFractureCount} fracture)`,
        barX + barMaxW + 18,
        ry + 18
      );
    });
  }

  const filename = `kamatchi-nalam-report-${sanitizeFileSlug(report.periodLabel)}.png`;
  canvas.toBlob((blob) => {
    if (blob) {
      triggerDownload(blob, filename);
    }
  }, 'image/png');
}
