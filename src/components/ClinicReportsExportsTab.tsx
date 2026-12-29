import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  IndianRupee,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { AppointmentRecord } from './BookingSection';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { DeskStoreSnapshot } from '../types/clinicDesk';
import {
  buildClinicReport,
  exportReportCsv,
  exportReportExcel,
  exportReportJson,
  exportReportPdf,
  exportReportPng,
  ReportFilterOptions,
  ReportPeriod,
  ReportSourceFilter,
} from '../lib/clinicReports';

interface ClinicReportsExportsTabProps {
  onlineAppointments: AppointmentRecord[];
  snapshot: DeskStoreSnapshot;
  cms: ClinicCmsConfig;
  googleConnected: boolean;
  onConnectGoogle: () => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMoney(currency: string, val: number): string {
  const num = Number(val) || 0;
  return `${currency}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ClinicReportsExportsTab({
  onlineAppointments,
  snapshot,
  cms,
  googleConnected,
  onConnectGoogle,
  onNotify,
}: ClinicReportsExportsTabProps) {
  const now = new Date();
  const currency = cms.deskPortal?.currencySymbol || '₹';

  const [filters, setFilters] = useState<ReportFilterOptions>({
    source: 'all',
    period: 'monthly',
    anchorDate: getTodayYmd(),
    month: now.getMonth() + 1,
    quarter: Math.floor(now.getMonth() / 3) + 1,
    year: now.getFullYear(),
    customStart: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
    customEnd: getTodayYmd(),
    status: 'all',
    serviceId: 'all',
  });
  const [logoError, setLogoError] = useState(false);

  const report = useMemo(
    () =>
      buildClinicReport(onlineAppointments, snapshot, cms.services, filters, {
        clinicName: cms.clinicProfile.brandName.en,
        specialistName: cms.clinicProfile.specialistName.en,
        clinicAddress: cms.clinicProfile.locationValue.en,
        clinicPhone: cms.clinicProfile.phoneValue,
        currencySymbol: currency,
      }),
    [onlineAppointments, snapshot, cms, filters, currency]
  );

  const periods: { id: ReportPeriod; label: string }[] = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'quarterly', label: 'Quarterly' },
    { id: 'yearly', label: 'Yearly' },
    { id: 'custom', label: 'Custom Range' },
  ];

  const sources: { id: ReportSourceFilter; label: string }[] = [
    { id: 'all', label: 'All Visits (Desk + Online)' },
    { id: 'desk', label: 'Clinic Desk Only' },
    { id: 'online', label: 'Online Bookings Only' },
  ];

  const maxBucket = Math.max(1, ...report.timelineBuckets.map((b) => b.total));
  const maxSpecialty = Math.max(1, ...report.specialtyBreakdown.map((s) => s.total));

  const runExport = (label: string, fn: () => void) => {
    try {
      fn();
      onNotify('ok', `Exported ${label} (${report.appointments.length} visit records).`);
    } catch {
      onNotify('err', `Could not generate ${label} export.`);
    }
  };

  return (
    <div className="space-y-6">
      {!googleConnected && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Clinic Desk Data Active · Optional Google Sync for Website Bookings
              </h3>
              <p className="text-xs text-amber-900 mt-0.5">
                Walk-in/desk bookings, patient billing, and expenses are already included below. Connect your authorized Google account to also merge online website slot bookings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onConnectGoogle}
            className="px-4 py-2 bg-[#23084E] hover:bg-[#5B21B6] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            Connect Google Workspace
          </button>
        </div>
      )}

      {/* Report Period, Source & Format Controls */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#170F26] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#5B21B6]" />
              <span>Clinic Reports &amp; Multi-Format Exports</span>
            </h2>
            <p className="text-xs text-[#4D3F68] mt-0.5">
              Unified clinic desk + online appointment analytics, billing collections, and expenses ready for print or download.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#23084E] hover:bg-[#5B21B6] text-white text-xs font-semibold rounded-lg transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Report
            </button>
            <button
              type="button"
              onClick={() => runExport('PDF Report', () => exportReportPdf(report))}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold rounded-lg transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF (.pdf)
            </button>
            <button
              type="button"
              onClick={() => runExport('Excel Workbook', () => exportReportExcel(report))}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#5B21B6]" />
              Excel (.xls)
            </button>
            <button
              type="button"
              onClick={() => runExport('CSV Spreadsheet', () => exportReportCsv(report))}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
              CSV (.csv)
            </button>
            <button
              type="button"
              onClick={() => runExport('JSON Dataset', () => exportReportJson(report))}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold rounded-lg transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-[#5B21B6]" />
              JSON (.json)
            </button>
            <button
              type="button"
              onClick={() => runExport('Summary PNG Card', () => exportReportPng(report))}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold rounded-lg transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#5B21B6]" />
              Summary (.png)
            </button>
          </div>
        </div>

        {/* Source & Period Selector Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E5DDF5]">
          <div className="flex flex-wrap gap-1.5">
            {periods.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, period: p.id }))}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  filters.period === p.id
                    ? 'bg-[#5B21B6] text-white'
                    : 'bg-[#FAF8FF] text-[#4D3F68] border border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 p-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg">
            {sources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, source: src.id }))}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  filters.source === src.id
                    ? 'bg-[#23084E] text-white'
                    : 'text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>
        </div>

        {/* Granular Date & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(filters.period === 'daily' || filters.period === 'weekly') && (
            <div>
              <label className="block font-medium text-[#4D3F68] mb-1">
                {filters.period === 'daily' ? 'Clinic Date' : 'Week Containing Date'}
              </label>
              <input
                type="date"
                value={filters.anchorDate}
                onChange={(e) => setFilters((p) => ({ ...p, anchorDate: e.target.value }))}
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg font-mono text-[#170F26]"
              />
            </div>
          )}

          {filters.period === 'monthly' && (
            <div>
              <label className="block font-medium text-[#4D3F68] mb-1">Month</label>
              <select
                value={filters.month}
                onChange={(e) => setFilters((p) => ({ ...p, month: Number(e.target.value) }))}
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[#170F26]"
              >
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = idx + 1;
                  const label = new Date(2026, idx, 1).toLocaleDateString('en-US', {
                    month: 'long',
                  });
                  return (
                    <option key={m} value={m}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {filters.period === 'quarterly' && (
            <div>
              <label className="block font-medium text-[#4D3F68] mb-1">Quarter</label>
              <select
                value={filters.quarter}
                onChange={(e) => setFilters((p) => ({ ...p, quarter: Number(e.target.value) }))}
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[#170F26]"
              >
                <option value={1}>Q1 (Jan – Mar)</option>
                <option value={2}>Q2 (Apr – Jun)</option>
                <option value={3}>Q3 (Jul – Sep)</option>
                <option value={4}>Q4 (Oct – Dec)</option>
              </select>
            </div>
          )}

          {(filters.period === 'monthly' ||
            filters.period === 'quarterly' ||
            filters.period === 'yearly') && (
            <div>
              <label className="block font-medium text-[#4D3F68] mb-1">Year</label>
              <select
                value={filters.year}
                onChange={(e) => setFilters((p) => ({ ...p, year: Number(e.target.value) }))}
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg font-mono text-[#170F26]"
              >
                {[2024, 2025, 2026, 2027, 2028].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filters.period === 'custom' && (
            <>
              <div>
                <label className="block font-medium text-[#4D3F68] mb-1">Start Date</label>
                <input
                  type="date"
                  value={filters.customStart}
                  onChange={(e) => setFilters((p) => ({ ...p, customStart: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg font-mono text-[#170F26]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#4D3F68] mb-1">End Date</label>
                <input
                  type="date"
                  value={filters.customEnd}
                  onChange={(e) => setFilters((p) => ({ ...p, customEnd: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg font-mono text-[#170F26]"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-medium text-[#4D3F68] mb-1">Orthopedic Specialty</label>
            <select
              value={filters.serviceId}
              onChange={(e) => setFilters((p) => ({ ...p, serviceId: e.target.value }))}
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[#170F26]"
            >
              <option value="all">All Specialties</option>
              {cms.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.number}. {s.title.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-[#4D3F68] mb-1">Visit Status</label>
            <select
              value={filters.status}
              onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[#170F26]"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending / Waiting</option>
              <option value="confirmed">Confirmed / Checked In</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>
      </div>

      {/* Printable Report Canvas */}
      <div className="printable-clinic-report bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xs">
        {/* Report Letterhead */}
        <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {!logoError ? (
              <img
                src={cms.media.logo}
                alt="Clinic Logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-11 h-11 rounded-full bg-white p-1 object-contain"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-white text-[#23084E] flex items-center justify-center">
                <Activity className="w-5 h-5" />
              </div>
            )}
            <div>
              <p className="text-[11px] font-semibold text-purple-200 tracking-wide">
                {report.periodLabel} · {report.sourceFilter.toUpperCase()}
              </p>
              <h3 className="font-display text-xl font-bold text-white">{report.clinicName}</h3>
              <p className="text-xs text-purple-100">
                {report.specialistName} · {report.clinicAddress}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-purple-100 font-mono tabular-nums">
            <div>
              {report.startDate} to {report.endDate}
            </div>
            <div className="text-purple-200 mt-0.5">
              Generated {report.generatedAtIso.slice(0, 10)}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-7">
          {/* 4 Operational KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="text-xs font-medium text-[#4D3F68]">Total Visits Logged</div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums mt-1">
                {report.totalAppointments}
              </div>
              <div className="text-[11px] text-[#5B21B6] mt-1 tabular-nums">
                {report.deskCount} desk · {report.onlineCount} online
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="text-xs font-medium text-[#4D3F68]">Confirmed / Done Rate</div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#5B21B6] tabular-nums mt-1">
                {report.activeRatePct}%
              </div>
              <div className="text-[11px] text-[#4D3F68] mt-1 tabular-nums">
                {report.pendingCount} pending · {report.completedCount} done · {report.cancelledCount}{' '}
                cancelled
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="text-xs font-medium text-[#4D3F68]">Post-Fracture Rehab</div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums mt-1">
                {report.postFractureCount}
              </div>
              <div className="text-[11px] text-[#5B21B6] mt-1 tabular-nums">
                {report.postFracturePct}% of visits · Avg Pain {report.avgPainScore}/10
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
              <div className="text-xs font-medium text-[#4D3F68] flex items-center gap-1">
                <IndianRupee className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Net Cashflow (Period)</span>
              </div>
              <div
                className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums mt-1 ${
                  report.financial.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatMoney(currency, report.financial.netCashflow)}
              </div>
              <div className="text-[11px] text-[#4D3F68] mt-1 tabular-nums">
                Collected {formatMoney(currency, report.financial.collectedTotal)} · Exp{' '}
                {formatMoney(currency, report.financial.expensesTotal)}
              </div>
            </div>
          </div>

          {/* Financial Period Breakdown Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-[#F3EEFC]/60 border border-[#E5DDF5] text-xs">
            <div>
              <div className="text-[#4D3F68]">Invoices Issued</div>
              <div className="font-mono font-bold text-sm text-[#23084E] tabular-nums mt-0.5">
                {report.financial.invoicesIssued} · {formatMoney(currency, report.financial.billedTotal)}
              </div>
            </div>
            <div>
              <div className="text-[#4D3F68]">Collected (Bills + Income)</div>
              <div className="font-mono font-bold text-sm text-emerald-700 tabular-nums mt-0.5">
                {formatMoney(currency, report.financial.collectedTotal)}
              </div>
            </div>
            <div>
              <div className="text-[#4D3F68]">Outstanding Dues</div>
              <div className="font-mono font-bold text-sm text-amber-700 tabular-nums mt-0.5">
                {formatMoney(currency, report.financial.outstandingDue)}
              </div>
            </div>
            <div>
              <div className="text-[#4D3F68]">Clinic Expenses</div>
              <div className="font-mono font-bold text-sm text-red-700 tabular-nums mt-0.5">
                {formatMoney(currency, report.financial.expensesTotal)}
              </div>
            </div>
          </div>

          {/* Trend Bars & Specialty Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Timeline Trend */}
            <div className="lg:col-span-5 border border-[#E5DDF5] rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#23084E] mb-4">
                <Calendar className="w-4 h-4 text-[#5B21B6]" />
                <span>Period Visit Trend</span>
              </div>

              {report.timelineBuckets.length === 0 ? (
                <p className="text-xs text-[#4D3F68] py-6">
                  No appointments logged in this time window.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {report.timelineBuckets.map((bucket) => {
                    const pct = Math.round((bucket.total / maxBucket) * 100);
                    return (
                      <div key={bucket.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-[#4D3F68]">{bucket.label}</span>
                          <span className="font-mono font-semibold text-[#23084E] tabular-nums">
                            {bucket.total}
                          </span>
                        </div>
                        <div className="h-2 rounded-sm bg-[#F3EEFC] overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.3 }}
                            className="h-full bg-[#5B21B6]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Specialty Breakdown Table */}
            <div className="lg:col-span-7 border border-[#E5DDF5] rounded-xl p-5 overflow-x-auto">
              <h4 className="text-sm font-bold text-[#23084E] mb-4">Specialty Case Distribution</h4>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E5DDF5] text-[#4D3F68]">
                    <th className="py-2 pr-3 font-semibold">Specialty</th>
                    <th className="py-2 px-2 font-semibold text-right">Visits</th>
                    <th className="py-2 px-2 font-semibold text-right">Active/Done</th>
                    <th className="py-2 px-2 font-semibold text-right">Fracture</th>
                    <th className="py-2 pl-2 font-semibold text-right">Avg Pain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EEFC]">
                  {report.specialtyBreakdown.map((row) => (
                    <tr key={row.serviceId}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#170F26]">{row.serviceTitle}</div>
                        <div className="mt-1 h-1.5 w-full max-w-[160px] rounded-sm bg-[#F3EEFC] overflow-hidden">
                          <div
                            className="h-full bg-[#5B21B6]"
                            style={{
                              width: `${Math.round((row.total / maxSpecialty) * 100)}%`,
                            }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-[#23084E] tabular-nums">
                        {row.total}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#4D3F68] tabular-nums">
                        {row.confirmedOrCompleted}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#5B21B6] tabular-nums">
                        {row.postFractureCount}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-[#4D3F68] tabular-nums">
                        {row.avgPain}/10
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Appointment Ledger Table */}
          <div className="border border-[#E5DDF5] rounded-xl overflow-x-auto">
            <div className="px-5 py-3.5 bg-[#FAF8FF] border-b border-[#E5DDF5] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#23084E]">
                Detailed Appointment Ledger ({report.appointments.length})
              </h4>
              <span className="text-xs font-mono text-[#4D3F68] tabular-nums">
                {report.startDate} to {report.endDate}
              </span>
            </div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#E5DDF5] text-[#4D3F68] bg-white">
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold">Code</th>
                  <th className="py-2.5 px-3 font-semibold">Date &amp; Slot</th>
                  <th className="py-2.5 px-3 font-semibold">Patient</th>
                  <th className="py-2.5 px-3 font-semibold">Specialty</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Pain</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EEFC]">
                {report.appointments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#4D3F68]">
                      No patient appointments recorded for this filter.
                    </td>
                  </tr>
                ) : (
                  report.appointments.map((apt) => (
                    <tr key={apt.id}>
                      <td className="py-2.5 px-3 font-medium text-[#4D3F68] whitespace-nowrap">
                        {apt.source === 'online' ? 'Online Web' : apt.visitType}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#23084E] tabular-nums whitespace-nowrap">
                        {apt.bookingCode}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#4D3F68] tabular-nums whitespace-nowrap">
                        {apt.appointmentDate} · {apt.timeSlot}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#170F26]">{apt.patientName}</div>
                        {apt.patientPhone && (
                          <div className="font-mono text-[11px] text-[#4D3F68]">
                            {apt.patientPhone}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#170F26]">
                        {apt.serviceTitle}
                        {apt.isPostFracture && (
                          <span className="ml-1.5 text-[10px] font-semibold text-[#5B21B6]">
                            · Post-Fracture
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#4D3F68] tabular-nums">
                        {apt.painScore}/10
                      </td>
                      <td className="py-2.5 px-4 font-semibold capitalize text-[#5B21B6] whitespace-nowrap">
                        {apt.rawStatusLabel}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
