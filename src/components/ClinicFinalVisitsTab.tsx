import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { DeskBookingRecord, RegisteredPatient } from '../types/clinicDesk';

interface ClinicFinalVisitsTabProps {
  bookings: DeskBookingRecord[];
  patients: RegisteredPatient[];
  cms: ClinicCmsConfig;
  billingEnabled: boolean;
  onRestoreToQueue: (booking: DeskBookingRecord) => Promise<void>;
  onDeleteBooking: (booking: DeskBookingRecord) => void;
  onViewPass: (booking: DeskBookingRecord) => void;
  onViewHistory: (patient: RegisteredPatient) => void;
  onCreateBill: (booking: DeskBookingRecord, linkedPatient?: RegisteredPatient) => void;
  onBackToQueue: () => void;
  onPrintReport: () => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

type DatePreset = 'all' | 'today' | '7d' | 'month' | 'custom';

function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysAgoYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsv(val: string | number | boolean | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function ClinicFinalVisitsTab({
  bookings,
  patients,
  cms,
  billingEnabled,
  onRestoreToQueue,
  onDeleteBooking,
  onViewPass,
  onViewHistory,
  onCreateBill,
  onBackToQueue,
  onPrintReport,
  onNotify,
}: ClinicFinalVisitsTabProps) {
  const today = getTodayYmd();
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [serviceFilter, setServiceFilter] = useState('all');
  const [visitTypeFilter, setVisitTypeFilter] = useState<'all' | DeskBookingRecord['visitType']>('all');
  const [fractureFilter, setFractureFilter] = useState<'all' | 'fracture' | 'non_fracture'>('all');
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const finalizedAll = useMemo(
    () =>
      bookings
        .filter((b) => Boolean(b.finalSubmitted))
        .sort((a, b) =>
          (b.finalSubmittedAt || b.updatedAt || b.createdAt || '').localeCompare(
            a.finalSubmittedAt || a.updatedAt || a.createdAt || ''
          )
        ),
    [bookings]
  );

  const patientByPhone10 = useMemo(() => {
    const map: Record<string, RegisteredPatient> = {};
    for (const pt of patients) {
      const k = pt.phone.replace(/\D+/g, '').slice(-10);
      if (k.length >= 7) map[k] = pt;
    }
    return map;
  }, [patients]);

  const serviceOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of cms.services) {
      map.set(s.id, s.title.en);
    }
    for (const b of finalizedAll) {
      if (b.serviceId && !map.has(b.serviceId)) {
        map.set(b.serviceId, b.serviceTitle || b.serviceId);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [cms.services, finalizedAll]);

  const effectiveRange = useMemo(() => {
    if (datePreset === 'today') return { start: today, end: today, label: `Today (${today})` };
    if (datePreset === '7d') {
      const start = getDaysAgoYmd(6);
      return { start, end: today, label: `Last 7 Days (${start} to ${today})` };
    }
    if (datePreset === 'month') {
      const start = `${today.slice(0, 7)}-01`;
      return { start, end: today, label: `This Month (${start} to ${today})` };
    }
    if (datePreset === 'custom') {
      return {
        start: fromDate || '',
        end: toDate || '',
        label: `Custom (${fromDate || 'Any'} to ${toDate || 'Any'})`,
      };
    }
    return { start: '', end: '', label: 'All Dates' };
  }, [datePreset, fromDate, toDate, today]);

  const filteredVisits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return finalizedAll.filter((b) => {
      if (effectiveRange.start && b.appointmentDate < effectiveRange.start) return false;
      if (effectiveRange.end && b.appointmentDate > effectiveRange.end) return false;
      if (serviceFilter !== 'all' && b.serviceId !== serviceFilter) return false;
      if (visitTypeFilter !== 'all' && b.visitType !== visitTypeFilter) return false;
      if (fractureFilter === 'fracture' && !b.isPostFracture) return false;
      if (fractureFilter === 'non_fracture' && b.isPostFracture) return false;
      if (q) {
        const hay = [
          b.bookingCode,
          b.patientName,
          b.patientPhone,
          b.serviceTitle,
          b.visitType,
          b.notes,
          b.finalSubmittedBy || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    finalizedAll,
    effectiveRange.start,
    effectiveRange.end,
    serviceFilter,
    visitTypeFilter,
    fractureFilter,
    searchQuery,
  ]);

  const summary = useMemo(() => {
    const todayCount = filteredVisits.filter((b) => b.appointmentDate === today).length;
    const postFractureCount = filteredVisits.filter((b) => b.isPostFracture).length;
    const avgPain =
      filteredVisits.length > 0
        ? (
            filteredVisits.reduce((acc, b) => acc + (Number(b.painScore) || 0), 0) /
            filteredVisits.length
          ).toFixed(1)
        : '0.0';
    return {
      total: filteredVisits.length,
      todayCount,
      postFractureCount,
      avgPain,
    };
  }, [filteredVisits, today]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setDatePreset('all');
    setFromDate(`${today.slice(0, 7)}-01`);
    setToDate(today);
    setServiceFilter('all');
    setVisitTypeFilter('all');
    setFractureFilter('all');
  };

  const handleDownloadCsv = () => {
    if (filteredVisits.length === 0) {
      onNotify('err', 'No finalized visits match your current filters to export.');
      return;
    }
    const headers = [
      'Booking Code',
      'Visit Date',
      'Time Slot',
      'Patient Name',
      'Phone',
      'Visit Type',
      'Orthopedic Discipline',
      'Pain Score',
      'Post-Fracture',
      'Final Submitted At',
      'Submitted By',
      'Clinical / Desk Notes',
    ];
    const rows = filteredVisits.map((b) => [
      b.bookingCode,
      b.appointmentDate,
      b.timeSlot,
      b.patientName,
      b.patientPhone,
      b.visitType,
      b.serviceTitle,
      `${b.painScore}/10`,
      b.isPostFracture ? 'Yes' : 'No',
      formatDateTimeShort(b.finalSubmittedAt || b.updatedAt),
      b.finalSubmittedBy || 'Reception Desk',
      b.notes || '',
    ]);
    const csv =
      '\uFEFF' +
      [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join(
        '\r\n'
      );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kamatchi-nalam-final-visits-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('ok', `Downloaded CSV with ${filteredVisits.length} final submitted visit(s).`);
  };

  const handleDownloadJson = () => {
    if (filteredVisits.length === 0) {
      onNotify('err', 'No finalized visits match your current filters to export.');
      return;
    }
    const payload = {
      clinic: cms.clinicProfile.brandName.en,
      exportedAt: new Date().toISOString(),
      filterRange: effectiveRange.label,
      totalRecords: filteredVisits.length,
      visits: filteredVisits,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kamatchi-nalam-final-visits-${today}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('ok', `Downloaded JSON with ${filteredVisits.length} final submitted visit(s).`);
  };

  const handleDownloadPdf = () => {
    if (filteredVisits.length === 0) {
      onNotify('err', 'No finalized visits match your current filters to export.');
      return;
    }
    try {
      const docPdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      docPdf.setFillColor(35, 8, 78);
      docPdf.rect(0, 0, docPdf.internal.pageSize.getWidth(), 72, 'F');
      docPdf.setTextColor(255, 255, 255);
      docPdf.setFontSize(16);
      docPdf.text(cms.clinicProfile.brandName.en, 36, 30);
      docPdf.setFontSize(10);
      docPdf.text(
        `Final Submitted Queue & Walk-In Visits Register · ${effectiveRange.label}`,
        36,
        49
      );
      docPdf.text(
        `Printed: ${new Date().toLocaleString('en-IN')} · Total: ${filteredVisits.length} Visit(s)`,
        36,
        63
      );

      autoTable(docPdf, {
        startY: 90,
        head: [
          [
            'Code',
            'Visit Date',
            'Slot',
            'Patient Name',
            'Phone',
            'Type',
            'Discipline',
            'Pain',
            'Final Submitted',
            'Notes',
          ],
        ],
        body: filteredVisits.map((b) => [
          b.bookingCode,
          b.appointmentDate,
          b.timeSlot,
          b.patientName,
          b.patientPhone,
          b.visitType,
          b.serviceTitle,
          `${b.painScore}/10${b.isPostFracture ? ' (Fracture)' : ''}`,
          `${formatDateTimeShort(b.finalSubmittedAt || b.updatedAt)}${
            b.finalSubmittedBy ? `\nby ${b.finalSubmittedBy}` : ''
          }`,
          (b.notes || '—').slice(0, 80),
        ]),
        styles: { fontSize: 8, cellPadding: 4, textColor: [23, 15, 38] },
        headStyles: { fillColor: [91, 33, 182], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [250, 248, 255] },
        margin: { left: 36, right: 36 },
      });

      docPdf.save(`kamatchi-nalam-final-visits-${today}.pdf`);
      onNotify('ok', `Downloaded PDF report with ${filteredVisits.length} final submitted visit(s).`);
    } catch {
      onNotify('err', 'Could not generate PDF export.');
    }
  };

  return (
    <div className="printable-clinic-report space-y-6">
      {/* Official Clinic Print Header (visible on print & screen top) */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>Final Submitted Queue &amp; Walk-In Register</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
            {cms.clinicProfile.brandName.en} — Completed &amp; Final Submitted Visits
          </h2>
          <p className="text-xs text-[#4D3F68]">
            {cms.clinicProfile.specialistName.en} · Filter Period: {effectiveRange.label} ·{' '}
            Showing {filteredVisits.length} of {finalizedAll.length} final submitted visit(s)
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToQueue}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#5B21B6]" />
            <span>Active Queue</span>
          </button>
          <button
            type="button"
            onClick={onPrintReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Register</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold"
          >
            <FileJson className="w-3.5 h-3.5 text-[#5B21B6]" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-xs text-[#4D3F68]">Filtered Final Visits</div>
          <div className="font-display text-2xl font-bold text-[#23084E] mt-1 tabular-nums">
            {summary.total}
          </div>
        </div>
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-xs text-[#4D3F68]">Today&apos;s Finalized</div>
          <div className="font-display text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {summary.todayCount}
          </div>
        </div>
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-xs text-[#4D3F68]">Post-Fracture Visits</div>
          <div className="font-display text-2xl font-bold text-[#5B21B6] mt-1 tabular-nums">
            {summary.postFractureCount}
          </div>
        </div>
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-xs text-[#4D3F68]">Average Pain Score</div>
          <div className="font-display text-2xl font-bold text-[#23084E] mt-1 tabular-nums">
            {summary.avgPain} / 10
          </div>
        </div>
      </div>

      {/* Multi-Criteria Filter Panel */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#23084E]">
            <Filter className="w-4 h-4 text-[#5B21B6]" />
            <span>Filter Final Submitted Visits</span>
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-semibold text-[#5B21B6] hover:underline"
          >
            Reset All Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-[#5B21B6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Patient Name, Phone, Code (KN-DSK-...), Notes..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            />
          </div>

          <div>
            <select
              aria-label="Filter by date range preset"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
              className="w-full px-3 py-2 text-xs font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            >
              <option value="all">All Dates</option>
              <option value="today">Today ({today})</option>
              <option value="7d">Last 7 Days</option>
              <option value="month">This Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>

          <div>
            <select
              aria-label="Filter by orthopedic discipline"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            >
              <option value="all">All Disciplines</option>
              {serviceOptions.map((svc) => (
                <option key={svc.id} value={svc.id}>
                  {svc.title}
                </option>
              ))}
            </select>
          </div>

          {datePreset === 'custom' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-[#4D3F68] mb-1">
                  From Date
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-[#5B21B6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4D3F68] mb-1">
                  To Date
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-[#5B21B6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <select
              aria-label="Filter by visit type"
              value={visitTypeFilter}
              onChange={(e) =>
                setVisitTypeFilter(e.target.value as 'all' | DeskBookingRecord['visitType'])
              }
              className="w-full px-3 py-2 text-xs font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            >
              <option value="all">All Visit Types</option>
              <option value="Walk-In">Walk-In</option>
              <option value="Phone Desk">Phone Desk</option>
              <option value="Home Visit">Home Visit</option>
              <option value="Follow-Up">Follow-Up</option>
            </select>
          </div>

          <div>
            <select
              aria-label="Filter by fracture status"
              value={fractureFilter}
              onChange={(e) =>
                setFractureFilter(e.target.value as 'all' | 'fracture' | 'non_fracture')
              }
              className="w-full px-3 py-2 text-xs font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            >
              <option value="all">Fracture &amp; General Ortho</option>
              <option value="fracture">Post-Fracture Only</option>
              <option value="non_fracture">Non-Fracture Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Records List / Printable Table */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6">
        {filteredVisits.length === 0 ? (
          <div className="text-center py-12 text-sm text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5] space-y-2">
            <div className="font-semibold text-[#23084E]">
              {finalizedAll.length === 0
                ? 'No final submitted visits yet.'
                : 'No final submitted visits match your active filters.'}
            </div>
            <p className="text-xs max-w-md mx-auto">
              {finalizedAll.length === 0
                ? 'Go to Today Queue & Walk-Ins and click "Final Submit" on any completed patient visit—it will move here automatically with full filtering, download, and print tools.'
                : 'Try adjusting the search text, date range, discipline, or visit type filters above.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5DDF5] text-[#4D3F68] uppercase text-[11px] tracking-wider">
                  <th className="py-2.5 pr-3 font-semibold">Code &amp; Slot</th>
                  <th className="py-2.5 pr-3 font-semibold">Patient</th>
                  <th className="py-2.5 pr-3 font-semibold">Discipline &amp; Pain</th>
                  <th className="py-2.5 pr-3 font-semibold">Final Submitted</th>
                  <th className="py-2.5 pr-3 font-semibold">Notes</th>
                  <th className="no-print py-2.5 pl-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9FB]">
                {filteredVisits.map((b) => {
                  const cleanPhone10 = b.patientPhone.replace(/\D+/g, '').slice(-10);
                  const linkedPatient =
                    (b.patientId && patients.find((p) => p.id === b.patientId)) ||
                    (cleanPhone10.length >= 7 ? patientByPhone10[cleanPhone10] : undefined);
                  return (
                    <tr key={b.id} className="hover:bg-[#FAF8FF]/80 align-top">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#23084E]">{b.bookingCode}</div>
                        <div className="font-mono text-[11px] text-[#4D3F68] mt-0.5">
                          {b.appointmentDate} · {b.timeSlot}
                        </div>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold">
                          {b.visitType}
                        </span>
                      </td>
                      <td className="py-3 pr-3 min-w-[160px]">
                        <div className="font-semibold text-[#170F26]">{b.patientName}</div>
                        <div className="font-mono text-[11px] text-[#4D3F68]">{b.patientPhone}</div>
                      </td>
                      <td className="py-3 pr-3 min-w-[170px]">
                        <div className="font-medium text-[#23084E]">{b.serviceTitle}</div>
                        <div className="text-[11px] text-[#4D3F68] mt-0.5">
                          Pain: <strong className="font-mono">{b.painScore}/10</strong>
                          {b.isPostFracture && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                              Post-Fracture
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Finalized</span>
                        </div>
                        <div className="font-mono text-[11px] text-[#4D3F68] mt-0.5">
                          {formatDateTimeShort(b.finalSubmittedAt || b.updatedAt)}
                        </div>
                        {b.finalSubmittedBy && (
                          <div className="text-[10px] text-[#4D3F68]">By {b.finalSubmittedBy}</div>
                        )}
                      </td>
                      <td className="py-3 pr-3 max-w-[220px] text-[#4D3F68]">
                        {b.notes || '—'}
                      </td>
                      <td className="no-print py-3 pl-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {linkedPatient && (
                            <button
                              type="button"
                              onClick={() => onViewHistory(linkedPatient)}
                              title="View Patient Last History"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-[11px] font-semibold"
                            >
                              <History className="w-3 h-3" />
                              <span>History</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewPass(b)}
                            title="View QR Pass"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#5B21B6] text-[11px] font-semibold"
                          >
                            <QrCode className="w-3 h-3" />
                            <span>Pass</span>
                          </button>
                          {billingEnabled && (
                            <button
                              type="button"
                              onClick={() => onCreateBill(b, linkedPatient)}
                              title="Create Bill for Visit"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-semibold"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Bill</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={restoringId === b.id}
                            onClick={() => {
                              setRestoringId(b.id);
                              void onRestoreToQueue(b).finally(() => setRestoringId(null));
                            }}
                            title="Return visit back to Active Queue"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-[11px] font-semibold disabled:opacity-60"
                          >
                            <RotateCcw className="w-3 h-3 text-[#5B21B6]" />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBooking(b)}
                            aria-label={`Delete final visit ${b.bookingCode}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="no-print mt-4 pt-3 border-t border-[#F0E9FB] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4D3F68]">
          <span>
            Export actions (PDF, CSV, JSON, and Print) automatically include your currently filtered
            results.
          </span>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1 font-semibold text-[#5B21B6] hover:underline"
          >
            <Download className="w-3 h-3" />
            <span>Quick Export Filtered CSV ({filteredVisits.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
