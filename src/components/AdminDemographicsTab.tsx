import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  HeartPulse,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';
import type { AppointmentRecord } from './BookingSection';
import {
  canSyncWithFirestore,
  fetchAllClinicCloudData,
  mergeDeskSnapshots,
  readLocalDeskBackup,
} from '../lib/clinicFirestoreSync';

interface AdminDemographicsTabProps {
  cms: ClinicCmsConfig;
  adminToken: string;
  isAdmin: boolean;
  appointments: AppointmentRecord[];
  cloudSyncRevision?: number;
}

type DateRangeFilter = 'all' | '30d' | '90d' | '365d';
type GenderFilter = 'all' | 'Female' | 'Male' | 'Other';
type CaseFilter = 'all' | 'fracture' | 'general';
type ConditionMode = 'service' | 'primary';

const GENDER_COLORS: Record<'Female' | 'Male' | 'Other', string> = {
  Female: '#7C3AED',
  Male: '#2563EB',
  Other: '#0D9488',
};

const CASE_COLORS = {
  fracture: '#D97706',
  general: '#5B21B6',
};

const BAR_PALETTE = [
  '#23084E',
  '#4C1D95',
  '#5B21B6',
  '#6D28D9',
  '#7C3AED',
  '#8B5CF6',
  '#0D9488',
  '#2563EB',
  '#D97706',
  '#DB2777',
];

const AGE_BANDS = ['0–17', '18–30', '31–45', '46–60', '61–75', '76+'] as const;

function getAgeBand(age: number): (typeof AGE_BANDS)[number] {
  if (age <= 17) return '0–17';
  if (age <= 30) return '18–30';
  if (age <= 45) return '31–45';
  if (age <= 60) return '46–60';
  if (age <= 75) return '61–75';
  return '76+';
}

function getPainColor(score: number): string {
  if (score <= 3) return '#10B981';
  if (score <= 6) return '#F59E0B';
  return '#E11D48';
}

function getPatientDateStr(p: RegisteredPatient): string {
  return (p.registrationDate || p.createdAt || p.lastVisitDate || '').slice(0, 10);
}

function emptyDeskSnapshot(): DeskStoreSnapshot {
  return {
    patients: [],
    bookings: [],
    slotBlocks: [],
    invoices: [],
    clinicalNotes: [],
    initialAssessments: [],
    claimBills: [],
    expenses: [],
    incomes: [],
    inventory: [],
  };
}

function truncateLabel(label: string, max = 22): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

export function AdminDemographicsTab({
  cms,
  adminToken,
  isAdmin,
  appointments,
  cloudSyncRevision,
}: AdminDemographicsTabProps) {
  const [snapshot, setSnapshot] = useState<DeskStoreSnapshot>(() =>
    readLocalDeskBackup() || emptyDeskSnapshot()
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string>('');

  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [caseFilter, setCaseFilter] = useState<CaseFilter>('all');
  const [ageChartStacked, setAgeChartStacked] = useState<boolean>(false);
  const [conditionMode, setConditionMode] = useState<ConditionMode>('service');

  const loadAnalyticsData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const localBackup = readLocalDeskBackup();
      let serverSnap: DeskStoreSnapshot | null = null;
      if (adminToken) {
        const res = await fetch('/api/admin/desk/snapshot', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }).catch(() => null);
        if (res && res.ok) {
          serverSnap = (await res.json()) as DeskStoreSnapshot;
        }
      }
      let cloudSnap: DeskStoreSnapshot | null = null;
      if (canSyncWithFirestore(isAdmin)) {
        const cloudRes = await fetchAllClinicCloudData().catch(() => null);
        if (cloudRes) {
          cloudSnap = cloudRes.snapshot;
        }
      }
      const merged = mergeDeskSnapshots(serverSnap, localBackup, cloudSnap);
      setSnapshot(merged);
      setLastSyncedLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      setErrorMsg('Could not refresh clinic records right now. Showing cached data.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isAdmin]);

  useEffect(() => {
    void loadAnalyticsData();
  }, [loadAnalyticsData, cloudSyncRevision]);

  const serviceTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of cms.services || []) {
      map.set(s.id, s.title.en);
    }
    return map;
  }, [cms.services]);

  const filteredPatients = useMemo(() => {
    const nowMs = Date.now();
    const maxAgeDays =
      dateRange === '30d'
        ? 30
        : dateRange === '90d'
          ? 90
          : dateRange === '365d'
            ? 365
            : null;

    return (snapshot.patients || []).filter((p) => {
      if (genderFilter !== 'all' && p.gender !== genderFilter) return false;
      if (caseFilter === 'fracture' && !p.isPostFracture) return false;
      if (caseFilter === 'general' && p.isPostFracture) return false;
      if (maxAgeDays !== null) {
        const dateStr = getPatientDateStr(p);
        if (!dateStr) return false;
        const parsed = Date.parse(dateStr);
        if (!Number.isFinite(parsed)) return false;
        if ((nowMs - parsed) / (1000 * 60 * 60 * 24) > maxAgeDays) return false;
      }
      return true;
    });
  }, [snapshot.patients, dateRange, genderFilter, caseFilter]);

  const filteredAppointments = useMemo(() => {
    const nowMs = Date.now();
    const maxAgeDays =
      dateRange === '30d'
        ? 30
        : dateRange === '90d'
          ? 90
          : dateRange === '365d'
            ? 365
            : null;

    return (appointments || []).filter((a) => {
      if (caseFilter === 'fracture' && !a.isPostFracture) return false;
      if (caseFilter === 'general' && a.isPostFracture) return false;
      if (maxAgeDays !== null && a.appointmentDate) {
        const parsed = Date.parse(a.appointmentDate);
        if (!Number.isFinite(parsed)) return false;
        if ((nowMs - parsed) / (1000 * 60 * 60 * 24) > maxAgeDays) return false;
      }
      return true;
    });
  }, [appointments, dateRange, caseFilter]);

  // Age Band × Gender Demographics
  const ageGenderData = useMemo(() => {
    const buckets: Record<string, { ageGroup: string; Female: number; Male: number; Other: number; total: number }> = {};
    for (const band of AGE_BANDS) {
      buckets[band] = { ageGroup: band, Female: 0, Male: 0, Other: 0, total: 0 };
    }
    for (const p of filteredPatients) {
      const band = getAgeBand(Number(p.age) || 0);
      const g = p.gender === 'Female' || p.gender === 'Male' ? p.gender : 'Other';
      buckets[band][g] += 1;
      buckets[band].total += 1;
    }
    return AGE_BANDS.map((band) => buckets[band]);
  }, [filteredPatients]);

  // Gender Donut Data
  const genderData = useMemo(() => {
    const counts = { Female: 0, Male: 0, Other: 0 };
    for (const p of filteredPatients) {
      if (p.gender === 'Female') counts.Female += 1;
      else if (p.gender === 'Male') counts.Male += 1;
      else counts.Other += 1;
    }
    return (['Female', 'Male', 'Other'] as const)
      .map((name) => ({ name, value: counts[name], color: GENDER_COLORS[name] }))
      .filter((d) => d.value > 0);
  }, [filteredPatients]);

  // Post-Fracture vs General Ortho Donut
  const caseMixData = useMemo(() => {
    let fracture = 0;
    let general = 0;
    for (const p of filteredPatients) {
      if (p.isPostFracture) fracture += 1;
      else general += 1;
    }
    return [
      { name: 'Post-Fracture Rehab', value: fracture, color: CASE_COLORS.fracture },
      { name: 'General Orthopedic', value: general, color: CASE_COLORS.general },
    ].filter((d) => d.value > 0);
  }, [filteredPatients]);

  // Condition Prevalence Ranking
  const conditionRows = useMemo(() => {
    const map = new Map<
      string,
      {
        condition: string;
        count: number;
        fractureCount: number;
        ageSum: number;
        painSum: number;
        completedSessionsSum: number;
      }
    >();

    for (const p of filteredPatients) {
      const label =
        conditionMode === 'service'
          ? serviceTitleMap.get(p.serviceId) ||
            (p.primaryCondition || '').trim() ||
            'General Physiotherapy'
          : (p.primaryCondition || '').trim() ||
            serviceTitleMap.get(p.serviceId) ||
            'Unspecified Condition';

      const key = label.trim().toLowerCase();
      const existing = map.get(key) || {
        condition: label.trim(),
        count: 0,
        fractureCount: 0,
        ageSum: 0,
        painSum: 0,
        completedSessionsSum: 0,
      };
      existing.count += 1;
      if (p.isPostFracture) existing.fractureCount += 1;
      existing.ageSum += Number(p.age) || 0;
      existing.painSum += Number(p.painScore) || 0;
      existing.completedSessionsSum += Number(p.completedSessions) || 0;
      map.set(key, existing);
    }

    const total = filteredPatients.length || 1;
    return Array.from(map.values())
      .map((item) => ({
        condition: item.condition,
        shortName: truncateLabel(item.condition, 24),
        count: item.count,
        sharePct: Math.round((item.count / total) * 1000) / 10,
        fractureCount: item.fractureCount,
        avgAge: Math.round((item.ageSum / item.count) * 10) / 10,
        avgPain: Math.round((item.painSum / item.count) * 10) / 10,
        avgSessions: Math.round((item.completedSessionsSum / item.count) * 10) / 10,
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredPatients, conditionMode, serviceTitleMap]);

  // Pain Severity Histogram (1..10)
  const painHistogramData = useMemo(() => {
    const counts = Array.from({ length: 10 }, (_, idx) => ({
      score: `${idx + 1}`,
      numeric: idx + 1,
      patients: 0,
      color: getPainColor(idx + 1),
    }));
    for (const p of filteredPatients) {
      const s = Math.min(10, Math.max(1, Math.round(Number(p.painScore) || 1)));
      counts[s - 1].patients += 1;
    }
    return counts;
  }, [filteredPatients]);

  // Monthly Patient Registration + Online Booking Trend
  const monthlyTrendData = useMemo(() => {
    const map = new Map<string, { ym: string; label: string; registered: number; onlineBookings: number }>();

    const ensureBucket = (ym: string) => {
      if (!/^\d{4}-\d{2}$/.test(ym)) return null;
      let b = map.get(ym);
      if (!b) {
        const [y, m] = ym.split('-');
        const dt = new Date(Number(y), Number(m) - 1, 1);
        b = {
          ym,
          label: dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          registered: 0,
          onlineBookings: 0,
        };
        map.set(ym, b);
      }
      return b;
    };

    for (const p of filteredPatients) {
      const ym = getPatientDateStr(p).slice(0, 7);
      const b = ensureBucket(ym);
      if (b) b.registered += 1;
    }
    for (const a of filteredAppointments) {
      const ym = (a.appointmentDate || '').slice(0, 7);
      const b = ensureBucket(ym);
      if (b) b.onlineBookings += 1;
    }

    return Array.from(map.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .slice(-12);
  }, [filteredPatients, filteredAppointments]);

  // KPI Metrics
  const kpis = useMemo(() => {
    const total = filteredPatients.length;
    const avgAge =
      total > 0
        ? (filteredPatients.reduce((s, p) => s + (Number(p.age) || 0), 0) / total).toFixed(1)
        : '—';
    const avgPain =
      total > 0
        ? (filteredPatients.reduce((s, p) => s + (Number(p.painScore) || 0), 0) / total).toFixed(1)
        : '—';
    const fractureCount = filteredPatients.filter((p) => p.isPostFracture).length;
    const fracturePct = total > 0 ? Math.round((fractureCount / total) * 100) : 0;
    const topBand =
      total > 0
        ? [...ageGenderData].sort((a, b) => b.total - a.total)[0]?.ageGroup || '—'
        : '—';
    const topCondition = conditionRows[0]?.condition || '—';
    const topConditionPct = conditionRows[0]?.sharePct ?? 0;
    return {
      total,
      avgAge,
      avgPain,
      fractureCount,
      fracturePct,
      topBand,
      topCondition,
      topConditionPct,
      onlineBookings: filteredAppointments.length,
    };
  }, [filteredPatients, ageGenderData, conditionRows, filteredAppointments.length]);

  const handleExportCsv = () => {
    const headers = [
      'Condition',
      'Patients',
      'Share (%)',
      'Post-Fracture Cases',
      'Average Age',
      'Average Pain Score',
      'Avg Sessions Completed',
    ];
    const rows = conditionRows.map((r) => [
      `"${r.condition.replace(/"/g, '""')}"`,
      r.count,
      r.sharePct,
      r.fractureCount,
      r.avgAge,
      r.avgPain,
      r.avgSessions,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `patient-demographics-conditions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#23084E] via-[#3B0F7A] to-[#5B21B6] p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-purple-200">
            <BarChart3 className="w-3.5 h-3.5" />
            Clinical Analytics · Live Records
            {lastSyncedLabel && (
              <span className="font-mono text-emerald-300">· Updated {lastSyncedLabel}</span>
            )}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold">
            Patient Demographics &amp; Condition Prevalence
          </h2>
          <p className="text-xs sm:text-sm text-purple-100/90 max-w-2xl">
            Interactive charts summarizing patient age brackets, gender balance, post-fracture case
            load, top orthopedic conditions, pain severity, and monthly registration inflow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAnalyticsData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={conditionRows.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-45 text-[#1F0B42] text-xs font-extrabold transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 font-semibold text-[#4D3F68]">
            Period:
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
              className="px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] font-bold text-[#23084E]"
            >
              <option value="all">All Time</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="365d">Last 12 Months</option>
            </select>
          </label>

          <label className="flex items-center gap-2 font-semibold text-[#4D3F68]">
            Gender:
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
              className="px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] font-bold text-[#23084E]"
            >
              <option value="all">All Genders</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label className="flex items-center gap-2 font-semibold text-[#4D3F68]">
            Case Type:
            <select
              value={caseFilter}
              onChange={(e) => setCaseFilter(e.target.value as CaseFilter)}
              className="px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] font-bold text-[#23084E]"
            >
              <option value="all">All Cases</option>
              <option value="fracture">Post-Fracture Rehab</option>
              <option value="general">General Orthopedic</option>
            </select>
          </label>
        </div>

        {(dateRange !== 'all' || genderFilter !== 'all' || caseFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setDateRange('all');
              setGenderFilter('all');
              setCaseFilter('all');
            }}
            className="text-xs font-bold text-[#5B21B6] hover:underline"
          >
            Clear Filters
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-900">
          {errorMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4D3F68]">
            <span>Registered Patients</span>
            <Users className="w-4 h-4 text-[#5B21B6]" />
          </div>
          <div className="font-display text-2xl font-extrabold text-[#23084E]">
            {kpis.total}
          </div>
          <div className="text-[11px] text-[#4D3F68]">
            {kpis.fractureCount} post-fracture ({kpis.fracturePct}%)
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4D3F68]">
            <span>Average Age</span>
            <Activity className="w-4 h-4 text-blue-600" />
          </div>
          <div className="font-display text-2xl font-extrabold text-[#23084E]">
            {kpis.avgAge}
            {kpis.avgAge !== '—' && <span className="text-sm font-bold text-[#4D3F68]"> yrs</span>}
          </div>
          <div className="text-[11px] text-[#4D3F68]">
            Peak band: <strong className="text-[#23084E]">{kpis.topBand}</strong>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4D3F68]">
            <span>Avg Pain Score</span>
            <HeartPulse className="w-4 h-4 text-rose-600" />
          </div>
          <div className="font-display text-2xl font-extrabold text-[#23084E]">
            {kpis.avgPain}
            {kpis.avgPain !== '—' && <span className="text-sm font-bold text-[#4D3F68]"> / 10</span>}
          </div>
          <div className="text-[11px] text-[#4D3F68]">VAS intake severity</div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4D3F68]">
            <span>Top Condition</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display text-base font-extrabold text-[#23084E] truncate" title={kpis.topCondition}>
            {kpis.topCondition}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold">
            {kpis.total > 0 ? `${kpis.topConditionPct}% of patients` : 'No data yet'}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E5DDF5] p-4 space-y-1 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#4D3F68]">
            <span>Online Bookings</span>
            <BarChart3 className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display text-2xl font-extrabold text-[#23084E]">
            {kpis.onlineBookings}
          </div>
          <div className="text-[11px] text-[#4D3F68]">Website appointments</div>
        </div>
      </div>

      {/* Empty State */}
      {filteredPatients.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-[#C9B7EC] p-12 text-center space-y-2">
          <Users className="w-10 h-10 mx-auto text-[#7C3AED]/60" />
          <h3 className="font-display text-lg font-bold text-[#23084E]">
            No matching patient records yet
          </h3>
          <p className="text-xs text-[#4D3F68] max-w-md mx-auto">
            {snapshot.patients.length === 0
              ? 'Register patients in the Clinic Portal (or click Refresh Data if signed in with your cloud account) to populate age, gender, and condition prevalence charts.'
              : 'Try broadening the Period, Gender, or Case Type filters above to inspect more records.'}
          </p>
        </div>
      ) : (
        <>
          {/* ROW 1: Age & Gender BarChart + Gender/Case Donut Pies */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#23084E]">
                    Age Group &amp; Gender Demographics
                  </h3>
                  <p className="text-xs text-[#4D3F68]">
                    Patient distribution across age bands broken down by gender.
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAgeChartStacked(false)}
                    className={`px-2.5 py-1 rounded-md transition ${
                      !ageChartStacked ? 'bg-[#23084E] text-white' : 'text-[#4D3F68]'
                    }`}
                  >
                    Grouped
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgeChartStacked(true)}
                    className={`px-2.5 py-1 rounded-md transition ${
                      ageChartStacked ? 'bg-[#23084E] text-white' : 'text-[#4D3F68]'
                    }`}
                  >
                    Stacked
                  </button>
                </div>
              </div>

              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ageGenderData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE9FA" vertical={false} />
                    <XAxis dataKey="ageGroup" tick={{ fontSize: 12, fill: '#4D3F68' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4D3F68' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5DDF5',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Female"
                      stackId={ageChartStacked ? 'a' : undefined}
                      fill={GENDER_COLORS.Female}
                      radius={ageChartStacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="Male"
                      stackId={ageChartStacked ? 'a' : undefined}
                      fill={GENDER_COLORS.Male}
                      radius={ageChartStacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="Other"
                      stackId={ageChartStacked ? 'a' : undefined}
                      fill={GENDER_COLORS.Other}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-6">
              <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#23084E]">
                  Gender Distribution
                </h3>
                <div className="h-[190px] w-full flex items-center">
                  <ResponsiveContainer width="58%" height="100%">
                    <PieChart>
                      <Pie
                        data={genderData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={44}
                        outerRadius={72}
                        paddingAngle={3}
                      >
                        {genderData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E5DDF5',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="w-[42%] space-y-2 text-xs pr-2">
                    {genderData.map((g) => (
                      <div key={g.name} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold text-[#23084E]">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: g.color }}
                          />
                          {g.name}
                        </span>
                        <span className="font-mono font-bold text-[#4D3F68]">
                          {g.value} ({Math.round((g.value / filteredPatients.length) * 100)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-2">
                <h3 className="font-display text-sm font-bold text-[#23084E]">
                  Recovery Case Mix
                </h3>
                <div className="h-[190px] w-full flex items-center">
                  <ResponsiveContainer width="58%" height="100%">
                    <PieChart>
                      <Pie
                        data={caseMixData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={44}
                        outerRadius={72}
                        paddingAngle={3}
                      >
                        {caseMixData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E5DDF5',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="w-[42%] space-y-2 text-xs pr-2">
                    {caseMixData.map((c) => (
                      <div key={c.name} className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-semibold text-[#23084E]">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="truncate">{c.name}</span>
                        </div>
                        <div className="font-mono font-bold text-[#4D3F68] pl-4">
                          {c.value} ({Math.round((c.value / filteredPatients.length) * 100)}%)
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ROW 2: Condition Prevalence Horizontal BarChart */}
          <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Condition Prevalence (Top {Math.min(10, conditionRows.length)})
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  Most commonly treated physiotherapy conditions ranked by patient count.
                </p>
              </div>

              <div className="inline-flex rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setConditionMode('service')}
                  className={`px-3 py-1 rounded-md transition ${
                    conditionMode === 'service' ? 'bg-[#23084E] text-white' : 'text-[#4D3F68]'
                  }`}
                >
                  By Service Category
                </button>
                <button
                  type="button"
                  onClick={() => setConditionMode('primary')}
                  className={`px-3 py-1 rounded-md transition ${
                    conditionMode === 'primary' ? 'bg-[#23084E] text-white' : 'text-[#4D3F68]'
                  }`}
                >
                  By Primary Condition
                </button>
              </div>
            </div>

            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={conditionRows.slice(0, 10)}
                  layout="vertical"
                  margin={{ top: 4, right: 28, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE9FA" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#4D3F68' }} />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={165}
                    tick={{ fontSize: 11, fill: '#23084E', fontWeight: 600 }}
                  />
                  <Tooltip
                    formatter={(value: unknown, _name: unknown, item: { payload?: { sharePct?: number; avgPain?: number; avgAge?: number } }) => {
                      const p = item?.payload;
                      return [
                        `${String(value)} patients (${p?.sharePct ?? 0}%) · Avg Pain ${p?.avgPain ?? 0}/10 · Avg Age ${p?.avgAge ?? 0}`,
                        'Prevalence',
                      ];
                    }}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.condition || ''
                    }
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5DDF5',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={22}>
                    {conditionRows.slice(0, 10).map((entry, idx) => (
                      <Cell key={entry.condition} fill={BAR_PALETTE[idx % BAR_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ROW 3: Pain Score Histogram & Monthly Registration Trend */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Pain Severity Distribution (VAS 1–10)
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  Intake pain levels: green (mild 1–3), amber (moderate 4–6), rose (severe 7–10).
                </p>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={painHistogramData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE9FA" vertical={false} />
                    <XAxis dataKey="score" tick={{ fontSize: 12, fill: '#4D3F68' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4D3F68' }} />
                    <Tooltip
                      formatter={(val: unknown) => [`${String(val)} patients`, 'Count']}
                      labelFormatter={(lbl) => `Pain Score: ${lbl} / 10`}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5DDF5',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="patients" radius={[5, 5, 0, 0]}>
                      {painHistogramData.map((d) => (
                        <Cell key={d.score} fill={d.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Monthly Patient Inflow Trend
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  New clinic registrations vs. online website appointment requests.
                </p>
              </div>
              {monthlyTrendData.length === 0 ? (
                <div className="h-[260px] flex items-center justify-center text-xs text-[#4D3F68]">
                  No dated registration records available for this filter.
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={monthlyTrendData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                      <defs>
                        <linearGradient id="gradReg" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#5B21B6" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#5B21B6" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="gradOnline" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0D9488" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFE9FA" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4D3F68' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4D3F68' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E5DDF5',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Area
                        type="monotone"
                        dataKey="registered"
                        name="Clinic Registrations"
                        stroke="#5B21B6"
                        strokeWidth={2}
                        fill="url(#gradReg)"
                      />
                      <Area
                        type="monotone"
                        dataKey="onlineBookings"
                        name="Online Bookings"
                        stroke="#0D9488"
                        strokeWidth={2}
                        fill="url(#gradOnline)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Detailed Prevalence Table */}
          <div className="rounded-2xl bg-white border border-[#E5DDF5] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5DDF5] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Condition Prevalence Breakdown ({conditionRows.length})
              </h3>
              <span className="text-[11px] font-semibold text-[#4D3F68]">
                Sorted by patient count
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8FF] text-[#4D3F68] uppercase text-[10px] tracking-wider border-b border-[#E5DDF5]">
                  <tr>
                    <th className="px-5 py-3 font-bold">Condition</th>
                    <th className="px-4 py-3 font-bold text-right">Patients</th>
                    <th className="px-4 py-3 font-bold text-right">Share</th>
                    <th className="px-4 py-3 font-bold text-right">Post-Fracture</th>
                    <th className="px-4 py-3 font-bold text-right">Avg Age</th>
                    <th className="px-4 py-3 font-bold text-right">Avg Pain</th>
                    <th className="px-5 py-3 font-bold text-right">Avg Sessions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAF9]">
                  {conditionRows.map((row) => (
                    <tr key={row.condition} className="hover:bg-[#FAF8FF]/70">
                      <td className="px-5 py-3 font-semibold text-[#23084E]">
                        {row.condition}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#23084E]">
                        {row.count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[#5B21B6] font-semibold">
                        {row.sharePct}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-amber-700">
                        {row.fractureCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[#4D3F68]">
                        {row.avgAge} yrs
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold" style={{ color: getPainColor(Math.round(row.avgPain)) }}>
                        {row.avgPain} / 10
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-[#4D3F68]">
                        {row.avgSessions}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
