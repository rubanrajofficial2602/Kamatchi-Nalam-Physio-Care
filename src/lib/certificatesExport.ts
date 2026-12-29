import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';
import { normalizeIndianWhatsAppDigits } from './clinicalNoteExport';
import {
  analyzePatientForFinalSummary,
  DoctorSealSignConfig,
  FinalSummaryClinicMeta,
} from './finalSummaryExport';

export type CertificateDocType = 'medical' | 'fitness' | 'attendance' | 'patient_id';
export type CertificateTemplateStyle = 'navy_gold' | 'royal_violet' | 'clinical_emerald';
export type CertificateExportFormat = 'pdf' | 'doc' | 'html' | 'txt' | 'json';

export interface ClinicCertificateDraft {
  id: string;
  docType: CertificateDocType;
  certificateNumber: string;
  issueDate: string;
  templateStyle: CertificateTemplateStyle;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  patientPhone: string;
  patientAddress: string;
  guardianOrRelation: string;
  idProofRef: string;
  addressedTo: string;
  diagnosis: string;
  clinicalFindings: string;
  purposeOrCategory: string;
  fromDate: string;
  toDate: string;
  restDays: number;
  resumeDate: string;
  sessionsCompleted: number;
  totalSessions: number;
  modalitiesUsed: string;
  restrictionsOrAdvice: string;
  // Patient Clinic ID Card fields
  bloodGroup: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  medicalAlerts: string;
  validUntil: string;
  patientPhotoDataUrl: string;
  showWatermark: boolean;
  status: 'issued' | 'void';
  createdAt: string;
  updatedAt: string;
}

const CERTS_STORAGE_KEY = 'kn_clinic_certificates_v1';

export const CERTIFICATE_TYPE_META: Record<
  CertificateDocType,
  { label: string; shortLabel: string; prefix: string; title: string; subtitle: string }
> = {
  medical: {
    label: 'Medical Certificate',
    shortLabel: 'Medical Cert',
    prefix: 'KN-MC',
    title: 'MEDICAL CERTIFICATE',
    subtitle: 'Sick Leave • Rest Recommended • Active Physiotherapy Treatment',
  },
  fitness: {
    label: 'Fitness Certificate',
    shortLabel: 'Fitness Cert',
    prefix: 'KN-FC',
    title: 'MEDICAL & PHYSICAL FITNESS CERTIFICATE',
    subtitle: 'Fit to Resume Duty • Sports / College / Travel Clearance',
  },
  attendance: {
    label: 'Attendance Certificate',
    shortLabel: 'Attendance',
    prefix: 'KN-AC',
    title: 'TREATMENT ATTENDANCE CERTIFICATE',
    subtitle: 'Official Session-Wise Proof for Employer / Institution / Claim',
  },
  patient_id: {
    label: 'Patient Clinic ID Card',
    shortLabel: 'Patient ID',
    prefix: 'KN-ID',
    title: 'OFFICIAL PATIENT CLINIC ID CARD',
    subtitle: 'CR80 Wallet Card (Front & Back) with Verification QR',
  },
};

export const TEMPLATE_PALETTES: Record<
  CertificateTemplateStyle,
  {
    label: string;
    primaryHex: string;
    accentHex: string;
    softHex: string;
    primaryRgb: [number, number, number];
    accentRgb: [number, number, number];
  }
> = {
  navy_gold: {
    label: 'Classic Navy & Gold',
    primaryHex: '#132146',
    accentHex: '#B4832C',
    softHex: '#F7F4EB',
    primaryRgb: [19, 33, 70],
    accentRgb: [180, 131, 44],
  },
  royal_violet: {
    label: 'Modern Royal Violet',
    primaryHex: '#23084E',
    accentHex: '#6D28D9',
    softHex: '#F5F2FC',
    primaryRgb: [35, 8, 78],
    accentRgb: [109, 40, 217],
  },
  clinical_emerald: {
    label: 'Clinical Emerald',
    primaryHex: '#064E3B',
    accentHex: '#059669',
    softHex: '#ECFDF5',
    primaryRgb: [6, 78, 59],
    accentRgb: [5, 150, 105],
  },
};

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(
    base.getDate()
  ).padStart(2, '0')}`;
}

export function calcInclusiveDays(fromDate: string, toDate: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) return 1;
  const a = new Date(`${fromDate}T00:00:00`).getTime();
  const b = new Date(`${toDate}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 1;
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

export function buildCertificateNumber(
  docType: CertificateDocType,
  patientCode?: string
): string {
  const meta = CERTIFICATE_TYPE_META[docType];
  const yr = new Date().getFullYear();
  const tail = (patientCode || 'PT').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  const seq = String(Math.floor(100 + Math.random() * 899));
  return `${meta.prefix}-${yr}-${tail}-${seq}`;
}

export function buildCertificateDraftFromPatient(
  patient: RegisteredPatient,
  docType: CertificateDocType,
  snapshot: DeskStoreSnapshot,
  cms: ClinicCmsConfig
): ClinicCertificateDraft {
  const analysis = analyzePatientForFinalSummary(patient, snapshot, cms);
  const today = todayIso();
  const start = analysis.treatmentStartDate || today;
  const end = analysis.treatmentEndDate || today;
  const restDays = calcInclusiveDays(start, end);
  const nextYear = addDaysIso(today, 365);
  const nowIso = new Date().toISOString();

  const defaultPurpose =
    docType === 'medical'
      ? 'Under Active Physiotherapy Care & Rest Recommended'
      : docType === 'fitness'
        ? 'Fit to Resume Full Duty / Normal Activities'
        : docType === 'attendance'
          ? 'Proof of Physiotherapy Treatment Attendance'
          : 'Registered Clinic Patient ID';

  const defaultFindings =
    docType === 'medical'
      ? `Evaluated with ${analysis.primaryDiagnosis}. Pain score documented at ${analysis.initialPain}/10 initially and ${analysis.finalPain}/10 at latest review.`
      : docType === 'fitness'
        ? `Following completion of ${analysis.completedSessions}/${analysis.totalSessions} physiotherapy session(s) for ${analysis.primaryDiagnosis}, pain reduced to ${analysis.finalPain}/10 with satisfactory functional mobility.`
        : `Attended ${analysis.completedSessions} of ${analysis.totalSessions} prescribed physiotherapy session(s) between ${start} and ${end}.`;

  const defaultAdvice =
    docType === 'medical'
      ? 'Avoid heavy lifting, prolonged static posture, and strenuous exertion during the recovery period. Follow prescribed home exercise protocol.'
      : docType === 'fitness'
        ? 'Maintain ergonomics, regular warm-up stretching, and scheduled posture breaks. Return for review if pain or stiffness recurs.'
        : 'Issued strictly on patient request for employer, academic, or insurance documentation purposes.';

  return {
    id: `cert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    docType,
    certificateNumber: buildCertificateNumber(docType, patient.patientCode),
    issueDate: today,
    templateStyle:
      docType === 'patient_id'
        ? 'royal_violet'
        : docType === 'fitness'
          ? 'clinical_emerald'
          : 'navy_gold',
    patientId: patient.id,
    patientCode: patient.patientCode || 'OPD',
    patientName: patient.fullName,
    patientAge: Number(patient.age) || 30,
    patientGender: patient.gender || 'Female',
    patientPhone: patient.phone || '',
    patientAddress: patient.address || '',
    guardianOrRelation: '',
    idProofRef: '',
    addressedTo: 'To Whom It May Concern',
    diagnosis: analysis.primaryDiagnosis,
    clinicalFindings: defaultFindings,
    purposeOrCategory: defaultPurpose,
    fromDate: start,
    toDate: end,
    restDays,
    resumeDate: addDaysIso(end, 1),
    sessionsCompleted: analysis.completedSessions,
    totalSessions: analysis.totalSessions,
    modalitiesUsed:
      analysis.latestAssessment?.physiotherapyManagement?.slice(0, 140) ||
      'Manual Therapy, Therapeutic Exercise, Electrotherapy & Ergonomic Training',
    restrictionsOrAdvice: defaultAdvice,
    bloodGroup: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    medicalAlerts: [
      patient.isPostFracture ? 'Post-Fracture Care' : '',
      patient.medicalFlags || '',
    ]
      .filter(Boolean)
      .join(' • '),
    validUntil: nextYear,
    patientPhotoDataUrl: '',
    showWatermark: true,
    status: 'issued',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function loadSavedCertificates(): ClinicCertificateDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ClinicCertificateDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveCertificatesList(list: ClinicCertificateDraft[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CERTS_STORAGE_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function generateCertificateQrDataUrl(
  draft: ClinicCertificateDraft,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig
): Promise<string> {
  const payload = [
    `VERIFIED: ${clinic.brandName}`,
    `DOC: ${CERTIFICATE_TYPE_META[draft.docType].title}`,
    `REF: ${draft.certificateNumber}`,
    `PATIENT: ${draft.patientName} (${draft.patientCode})`,
    `ISSUE: ${draft.issueDate}`,
    `STATUS: ${draft.status.toUpperCase()}`,
    `DOCTOR: ${seal.doctorName} (${seal.regNumber})`,
  ].join('\n');
  try {
    return await QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1E1B4B', light: '#FFFFFF' },
    });
  } catch {
    return '';
  }
}

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeSlug(str: string): string {
  return (str || 'Patient')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1400);
}

function buildSealHtml(seal: DoctorSealSignConfig, colorHex: string): string {
  if (seal.sealImageDataUrl) {
    return `<img src="${seal.sealImageDataUrl}" alt="Official Seal" style="width:108px;height:108px;object-fit:contain;" />`;
  }
  if (seal.sealStyle === 'rectangular') {
    return `<div style="border:2.5px double ${colorHex};border-radius:6px;padding:7px 12px;text-align:center;color:${colorHex};min-width:170px;font-family:Arial,sans-serif;">
      <div style="font-size:9px;font-weight:800;">${escapeHtml(seal.sealTitle)}</div>
      <div style="font-size:7.5px;margin-top:2px;">${escapeHtml(seal.sealSubtitle)}</div>
      <div style="border-top:1px solid ${colorHex};margin:4px 0;"></div>
      <div style="font-size:9px;font-weight:800;">${escapeHtml(seal.doctorName)}</div>
      <div style="font-size:7.5px;">REG: ${escapeHtml(seal.regNumber)}</div>
    </div>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 112 112">
    <circle cx="56" cy="56" r="52" fill="none" stroke="${colorHex}" stroke-width="2.2" />
    <circle cx="56" cy="56" r="46" fill="none" stroke="${colorHex}" stroke-width="0.9" stroke-dasharray="3,2" />
    <circle cx="56" cy="56" r="29" fill="none" stroke="${colorHex}" stroke-width="1" />
    <text x="56" y="47" text-anchor="middle" font-size="6" font-weight="800" fill="${colorHex}" font-family="Arial,sans-serif">OFFICIAL</text>
    <text x="56" y="57" text-anchor="middle" font-size="8.2" font-weight="900" fill="${colorHex}" font-family="Arial,sans-serif">VERIFIED</text>
    <text x="56" y="67" text-anchor="middle" font-size="5.5" font-weight="700" fill="${colorHex}" font-family="Arial,sans-serif">REG: ${escapeHtml(seal.regNumber)}</text>
    <text x="56" y="96" text-anchor="middle" font-size="5.2" font-weight="700" fill="${colorHex}" font-family="Arial,sans-serif">${escapeHtml(seal.sealCity.slice(0, 18))}</text>
  </svg>`;
}

export function buildCertificateWhatsAppUrl(
  draft: ClinicCertificateDraft,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig
): string {
  const digits = normalizeIndianWhatsAppDigits(draft.patientPhone);
  const meta = CERTIFICATE_TYPE_META[draft.docType];
  const lines: string[] = [
    `*${clinic.brandName.toUpperCase()}*`,
    `*${meta.title}*`,
    `Ref No: ${draft.certificateNumber} | Issued: ${draft.issueDate}`,
    ``,
    `Patient: *${draft.patientName}* (${draft.patientAge}y/${draft.patientGender}, ID: ${draft.patientCode})`,
  ];
  if (draft.docType === 'patient_id') {
    lines.push(
      `Blood Group: ${draft.bloodGroup || '—'} | Valid Until: ${draft.validUntil}`,
      `Emergency Contact: ${draft.emergencyContactName || '—'} ${draft.emergencyContactPhone || ''}`,
      draft.medicalAlerts ? `Medical Alert: ${draft.medicalAlerts}` : ''
    );
  } else {
    lines.push(
      `Diagnosis / Care: ${draft.diagnosis}`,
      `Category: ${draft.purposeOrCategory}`,
      `Period: ${draft.fromDate} to ${draft.toDate}${
        draft.docType === 'medical' ? ` (${draft.restDays} day(s))` : ''
      }`
    );
    if (draft.docType === 'attendance') {
      lines.push(`Sessions Attended: ${draft.sessionsCompleted} / ${draft.totalSessions}`);
    }
    if (draft.docType === 'medical' && draft.resumeDate) {
      lines.push(`Expected Resume Date: ${draft.resumeDate}`);
    }
    lines.push(``, draft.clinicalFindings, ``, `Advice: ${draft.restrictionsOrAdvice}`);
  }
  lines.push(
    ``,
    `Issued By: *${seal.doctorName}* (${seal.credentials})`,
    `Reg. No: ${seal.regNumber}`,
    `Clinic Helpline: ${clinic.phone}`
  );
  const text = encodeURIComponent(lines.filter(Boolean).join('\n'));
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function buildCertificatePlainText(
  draft: ClinicCertificateDraft,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig
): string {
  const meta = CERTIFICATE_TYPE_META[draft.docType];
  const lines: string[] = [
    `================================================================`,
    `${clinic.brandName.toUpperCase()}`,
    `${clinic.address} | Helpline: ${clinic.phone}`,
    `${meta.title}`,
    `================================================================`,
    `Certificate / ID No : ${draft.certificateNumber}`,
    `Issue Date          : ${draft.issueDate}`,
    `Status              : ${draft.status.toUpperCase()}`,
    `Patient Name        : ${draft.patientName} (${draft.patientAge}y / ${draft.patientGender})`,
    `Patient Code        : ${draft.patientCode}`,
    `Phone               : ${draft.patientPhone}`,
  ];
  if (draft.idProofRef) lines.push(`ID Proof Ref        : ${draft.idProofRef}`);
  if (draft.docType === 'patient_id') {
    lines.push(
      `Blood Group         : ${draft.bloodGroup || '—'}`,
      `Emergency Contact   : ${draft.emergencyContactName || '—'} (${draft.emergencyContactPhone || '—'})`,
      `Medical Alerts      : ${draft.medicalAlerts || 'None'}`,
      `Valid Until         : ${draft.validUntil}`
    );
  } else {
    lines.push(
      `Addressed To        : ${draft.addressedTo}`,
      `Category / Purpose  : ${draft.purposeOrCategory}`,
      `Condition/Diagnosis : ${draft.diagnosis}`,
      `Period              : ${draft.fromDate} to ${draft.toDate} (${draft.restDays} day(s))`,
      draft.docType === 'medical' ? `Expected Resume     : ${draft.resumeDate}` : '',
      draft.docType === 'attendance'
        ? `Sessions Attended   : ${draft.sessionsCompleted} / ${draft.totalSessions}`
        : '',
      ``,
      `CLINICAL STATEMENT`,
      draft.clinicalFindings,
      ``,
      `RESTRICTIONS / ADVICE`,
      draft.restrictionsOrAdvice
    );
  }
  lines.push(
    ``,
    `----------------------------------------------------------------`,
    `Certified By        : ${seal.doctorName} (${seal.credentials})`,
    `Designation         : ${seal.designation}`,
    `Doctor Reg. No      : ${seal.regNumber}`,
    seal.clinicRegNumber ? `Clinic Reg. No      : ${seal.clinicRegNumber}` : '',
    `----------------------------------------------------------------`
  );
  return lines.filter(Boolean).join('\n');
}

function buildCertificateHtml(
  draft: ClinicCertificateDraft,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  qrDataUrl: string,
  forWord = false
): string {
  const meta = CERTIFICATE_TYPE_META[draft.docType];
  const pal = TEMPLATE_PALETTES[draft.templateStyle];
  const wordNs = forWord ? ' xmlns:w="urn:schemas-microsoft-com:office:word"' : '';

  if (draft.docType === 'patient_id') {
    return `<!DOCTYPE html><html${wordNs}><head><meta charset="utf-8"/>
      <title>Patient Clinic ID — ${escapeHtml(draft.patientName)}</title>
      <style>
        body{font-family:Segoe UI,Arial,sans-serif;background:#f3f4f6;padding:24px;color:#1e1b4b;}
        .wrap{display:flex;flex-wrap:wrap;gap:20px;justify-content:center;}
        .card{width:342px;height:216px;border-radius:14px;overflow:hidden;background:#fff;border:2px solid ${pal.primaryHex};box-shadow:0 8px 20px rgba(0,0,0,0.08);display:flex;flex-direction:column;justify-content:space-between;}
        .card-hdr{background:${pal.primaryHex};color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;}
        .card-body{padding:12px 14px;display:flex;gap:12px;align-items:center;flex:1;}
        .photo{width:70px;height:86px;border-radius:8px;border:1.5px solid ${pal.accentHex};object-fit:cover;background:${pal.softHex};display:flex;align-items:center;justify-content:center;font-weight:800;color:${pal.primaryHex};font-size:22px;}
        .ftr{background:${pal.softHex};border-top:1px solid #e5e7eb;padding:6px 14px;font-size:9px;display:flex;justify-content:space-between;color:${pal.primaryHex};font-weight:700;}
      </style></head><body><div class="wrap">
        <div class="card">
          <div class="card-hdr">
            <div><div style="font-size:12px;font-weight:800;">${escapeHtml(clinic.brandName)}</div><div style="font-size:8px;opacity:0.85;">OFFICIAL PATIENT CLINIC ID</div></div>
            <div style="font-size:9px;font-weight:800;background:${pal.accentHex};padding:2px 6px;border-radius:4px;">${escapeHtml(draft.patientCode)}</div>
          </div>
          <div class="card-body">
            ${
              draft.patientPhotoDataUrl
                ? `<img class="photo" src="${draft.patientPhotoDataUrl}" alt="Patient" />`
                : `<div class="photo">${escapeHtml((draft.patientName || 'P').slice(0, 1).toUpperCase())}</div>`
            }
            <div style="font-size:10px;line-height:1.45;flex:1;">
              <div style="font-size:13px;font-weight:800;color:${pal.primaryHex};">${escapeHtml(draft.patientName)}</div>
              <div><strong>Age / Gender:</strong> ${draft.patientAge}y / ${escapeHtml(draft.patientGender)}</div>
              <div><strong>Phone:</strong> ${escapeHtml(draft.patientPhone)}</div>
              <div><strong>Blood Group:</strong> ${escapeHtml(draft.bloodGroup || '—')}</div>
              <div><strong>ID Ref:</strong> ${escapeHtml(draft.certificateNumber)}</div>
            </div>
            ${qrDataUrl ? `<img src="${qrDataUrl}" style="width:58px;height:58px;" alt="QR" />` : ''}
          </div>
          <div class="ftr"><span>Issued: ${escapeHtml(draft.issueDate)}</span><span>Valid Until: ${escapeHtml(draft.validUntil)}</span></div>
        </div>
        <div class="card">
          <div class="card-hdr" style="background:${pal.accentHex};"><div style="font-size:10px;font-weight:800;">EMERGENCY &amp; CLINIC INFORMATION</div><div style="font-size:9px;">BACK</div></div>
          <div style="padding:12px 14px;font-size:10px;line-height:1.5;flex:1;">
            <div><strong>Emergency Contact:</strong> ${escapeHtml(draft.emergencyContactName || '—')} ${escapeHtml(draft.emergencyContactPhone || '')}</div>
            <div><strong>Medical Alerts:</strong> ${escapeHtml(draft.medicalAlerts || 'None reported')}</div>
            <div><strong>Address:</strong> ${escapeHtml(draft.patientAddress || '—')}</div>
            <div style="margin-top:8px;padding-top:6px;border-top:1px dashed #cbd5e1;font-size:9px;">
              <strong>Clinic:</strong> ${escapeHtml(clinic.address)}<br/>
              <strong>Helpline:</strong> ${escapeHtml(clinic.phone)} • <strong>Doctor:</strong> ${escapeHtml(seal.doctorName)}
            </div>
          </div>
          <div class="ftr"><span>Carry on every clinic visit</span><span>${escapeHtml(seal.regNumber)}</span></div>
        </div>
      </div></body></html>`;
  }

  return `<!DOCTYPE html><html${wordNs}><head><meta charset="utf-8"/>
    <title>${escapeHtml(meta.title)} — ${escapeHtml(draft.patientName)}</title>
    <style>
      body{font-family:Georgia,Segoe UI,serif;background:#f4f4f8;padding:20px;color:#1e1b4b;margin:0;}
      .frame{max-width:790px;margin:0 auto;background:#fff;border:6px double ${pal.primaryHex};padding:28px 34px;position:relative;}
      .hdr{border-bottom:3px solid ${pal.accentHex};padding-bottom:14px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-start;}
      .brand{font-family:Arial,sans-serif;font-size:21px;font-weight:900;color:${pal.primaryHex};}
      .sub{font-family:Arial,sans-serif;font-size:10.5px;color:#475569;margin-top:2px;}
      .doc-title{text-align:center;font-family:Arial,sans-serif;font-size:17px;font-weight:900;letter-spacing:1.2px;color:${pal.primaryHex};background:${pal.softHex};border:1px solid ${pal.accentHex};padding:8px 14px;margin:14px 0 18px;}
      .meta{font-family:Arial,sans-serif;font-size:11px;display:flex;justify-content:space-between;margin-bottom:14px;}
      .body-txt{font-size:13.5px;line-height:1.78;text-align:justify;margin:12px 0;}
      .tbl{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:11.5px;margin:14px 0;}
      .tbl th,.tbl td{border:1px solid #cbd5e1;padding:7px 10px;text-align:left;}
      .tbl th{background:${pal.softHex};color:${pal.primaryHex};width:28%;}
      .foot{display:flex;justify-content:space-between;align-items:flex-end;margin-top:28px;padding-top:14px;border-top:1px solid #cbd5e1;font-family:Arial,sans-serif;}
      .sign{text-align:right;}
      @media print{body{background:#fff;padding:0;}.frame{border-width:5px;max-width:none;}}
    </style></head><body><div class="frame">
      <div class="hdr">
        <div>
          <div class="brand">${escapeHtml(clinic.brandName)}</div>
          <div class="sub">${escapeHtml(clinic.tagline)}</div>
          <div class="sub">${escapeHtml(clinic.address)} • Helpline: ${escapeHtml(clinic.phone)}</div>
        </div>
        <div style="text-align:right;font-family:Arial,sans-serif;font-size:10.5px;">
          <div><strong>${escapeHtml(seal.doctorName)}</strong></div>
          <div>${escapeHtml(seal.credentials)}</div>
          <div style="color:${pal.primaryHex};font-weight:700;">Reg: ${escapeHtml(seal.regNumber)}</div>
        </div>
      </div>
      <div class="meta">
        <span><strong>Ref No:</strong> ${escapeHtml(draft.certificateNumber)}</span>
        <span><strong>Date of Issue:</strong> ${escapeHtml(draft.issueDate)}</span>
      </div>
      <div class="doc-title">${escapeHtml(meta.title)}</div>
      <div style="font-family:Arial,sans-serif;font-size:11.5px;margin-bottom:10px;"><strong>To:</strong> ${escapeHtml(draft.addressedTo)}</div>
      <p class="body-txt">
        This is to certify that <strong>${escapeHtml(draft.patientName)}</strong>, aged <strong>${draft.patientAge} years</strong> (${escapeHtml(draft.patientGender)}), Patient ID <strong>${escapeHtml(draft.patientCode)}</strong>${
          draft.guardianOrRelation ? `, ${escapeHtml(draft.guardianOrRelation)}` : ''
        }${draft.idProofRef ? ` (ID Proof: ${escapeHtml(draft.idProofRef)})` : ''}, residing at ${escapeHtml(
          draft.patientAddress || 'address on clinic record'
        )}, was clinically examined and managed at <strong>${escapeHtml(clinic.brandName)}</strong> for <strong>${escapeHtml(
          draft.diagnosis
        )}</strong>.
      </p>
      <table class="tbl">
        <tr><th>Category / Purpose</th><td>${escapeHtml(draft.purposeOrCategory)}</td></tr>
        <tr><th>Period Covered</th><td>${escapeHtml(draft.fromDate)} to ${escapeHtml(draft.toDate)} (${draft.restDays} day(s))</td></tr>
        ${
          draft.docType === 'medical'
            ? `<tr><th>Expected Resume Date</th><td>${escapeHtml(draft.resumeDate)}</td></tr>`
            : ''
        }
        ${
          draft.docType === 'attendance'
            ? `<tr><th>Sessions Attended</th><td>${draft.sessionsCompleted} / ${draft.totalSessions} • ${escapeHtml(draft.modalitiesUsed)}</td></tr>`
            : ''
        }
        <tr><th>Clinical Assessment</th><td>${escapeHtml(draft.clinicalFindings)}</td></tr>
        <tr><th>Medical Advice / Notes</th><td>${escapeHtml(draft.restrictionsOrAdvice)}</td></tr>
      </table>
      <div class="foot">
        <div style="text-align:center;">
          ${qrDataUrl ? `<img src="${qrDataUrl}" style="width:74px;height:74px;" alt="Verify QR" /><div style="font-size:8px;color:#475569;font-weight:700;">SCAN TO VERIFY</div>` : ''}
        </div>
        <div style="text-align:center;">
          ${buildSealHtml(seal, pal.primaryHex)}
          <div style="font-size:8.5px;font-weight:700;color:${pal.primaryHex};margin-top:3px;">OFFICIAL SEAL</div>
        </div>
        <div class="sign">
          ${
            seal.signatureImageDataUrl
              ? `<img src="${seal.signatureImageDataUrl}" alt="Signature" style="max-height:50px;max-width:170px;object-fit:contain;" />`
              : `<div style="height:36px;font-family:Georgia,serif;font-style:italic;font-size:16px;color:${pal.primaryHex};display:flex;align-items:flex-end;justify-content:flex-end;">${escapeHtml(seal.doctorName)}</div>`
          }
          <div style="border-top:1.5px solid ${pal.primaryHex};padding-top:4px;min-width:175px;font-size:10px;">
            <div style="font-weight:800;color:${pal.primaryHex};">${escapeHtml(seal.doctorName)}</div>
            <div>${escapeHtml(seal.credentials)}</div>
            <div style="font-weight:700;">Reg: ${escapeHtml(seal.regNumber)}</div>
          </div>
        </div>
      </div>
    </div></body></html>`;
}

export async function exportCertificateDocument(
  format: CertificateExportFormat,
  draft: ClinicCertificateDraft,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  qrDataUrl: string
): Promise<string> {
  const safeQr = qrDataUrl || (await generateCertificateQrDataUrl(draft, clinic, seal));
  const baseName = `${CERTIFICATE_TYPE_META[draft.docType].shortLabel.replace(/\s+/g, '-')}-${safeSlug(
    draft.patientName
  )}-${draft.issueDate}`;

  if (format === 'pdf') {
    const pal = TEMPLATE_PALETTES[draft.templateStyle];
    const meta = CERTIFICATE_TYPE_META[draft.docType];
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();

    if (draft.docType === 'patient_id') {
      // Wallet-size CR80 cards (85.6mm x 54mm) centered cleanly on A4
      const cw = 85.6;
      const ch = 54;
      const cx = (pw - cw) / 2;

      // FRONT CARD
      doc.setDrawColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.setLineWidth(0.7);
      doc.roundedRect(cx, 32, cw, ch, 3, 3, 'S');
      doc.setFillColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.rect(cx, 32, cw, 12, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(8.2);
      doc.setFont('helvetica', 'bold');
      doc.text(clinic.brandName.toUpperCase().slice(0, 34), cx + 4, 37.5);
      doc.setFontSize(5.5);
      doc.setFont('helvetica', 'normal');
      doc.text('OFFICIAL PATIENT CLINIC ID CARD', cx + 4, 41.5);
      doc.setFont('helvetica', 'bold');
      doc.text(draft.patientCode, cx + cw - 4, 39, { align: 'right' });

      if (draft.patientPhotoDataUrl) {
        try {
          doc.addImage(draft.patientPhotoDataUrl, 'PNG', cx + 4, 47, 17, 21);
        } catch {
          doc.rect(cx + 4, 47, 17, 21);
        }
      } else {
        doc.setFillColor(243, 238, 252);
        doc.rect(cx + 4, 47, 17, 21, 'F');
        doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
        doc.setFontSize(14);
        doc.text((draft.patientName || 'P').slice(0, 1).toUpperCase(), cx + 12.5, 60, {
          align: 'center',
        });
      }

      doc.setTextColor(30, 27, 75);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text(draft.patientName.slice(0, 26), cx + 24, 51.5);
      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.text(`${draft.patientAge}y / ${draft.patientGender}  |  Blood: ${draft.bloodGroup || '—'}`, cx + 24, 56);
      doc.text(`Phone: ${draft.patientPhone}`, cx + 24, 60);
      doc.text(`ID No: ${draft.certificateNumber}`, cx + 24, 64);
      doc.text(`Valid Until: ${draft.validUntil}`, cx + 24, 68);

      if (safeQr) {
        try {
          doc.addImage(safeQr, 'PNG', cx + cw - 19, 53, 15, 15);
        } catch {
          // skip
        }
      }

      doc.setFillColor(245, 243, 255);
      doc.rect(cx, 78, cw, 8, 'F');
      doc.setFontSize(5.5);
      doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.text(`Issued: ${draft.issueDate}`, cx + 4, 83);
      doc.text(`Helpline: ${clinic.phone}`, cx + cw - 4, 83, { align: 'right' });

      // BACK CARD
      const by = 104;
      doc.setDrawColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.roundedRect(cx, by, cw, ch, 3, 3, 'S');
      doc.setFillColor(pal.accentRgb[0], pal.accentRgb[1], pal.accentRgb[2]);
      doc.rect(cx, by, cw, 9, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(6.8);
      doc.setFont('helvetica', 'bold');
      doc.text('EMERGENCY & CLINIC CONTACT INFORMATION', cx + 4, by + 6);
      doc.setTextColor(30, 27, 75);
      doc.setFontSize(6.4);
      doc.setFont('helvetica', 'normal');
      doc.text(
        `Emergency: ${draft.emergencyContactName || '—'} (${draft.emergencyContactPhone || '—'})`,
        cx + 4,
        by + 16
      );
      doc.text(`Alerts: ${(draft.medicalAlerts || 'None reported').slice(0, 46)}`, cx + 4, by + 22);
      doc.text(
        doc.splitTextToSize(`Address: ${draft.patientAddress || '—'}`, cw - 8),
        cx + 4,
        by + 28
      );
      doc.line(cx + 4, by + 39, cx + cw - 4, by + 39);
      doc.setFontSize(5.8);
      doc.text(`Clinic: ${clinic.address.slice(0, 56)}`, cx + 4, by + 44);
      doc.text(`Doctor: ${seal.doctorName} | Reg: ${seal.regNumber}`, cx + 4, by + 49);

      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('Cut along border and laminate as CR80 wallet ID card (Front & Back).', pw / 2, 170, {
        align: 'center',
      });

      const fileName = `${baseName}.pdf`;
      doc.save(fileName);
      return fileName;
    }

    // Standard Official A4 Certificate PDF
    doc.setDrawColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.setLineWidth(1.6);
    doc.rect(10, 10, pw - 20, 277);
    doc.setLineWidth(0.5);
    doc.rect(13, 13, pw - 26, 271);

    // Optional subtle watermark
    if (draft.showWatermark) {
      doc.setTextColor(238, 236, 245);
      doc.setFontSize(34);
      doc.setFont('helvetica', 'bold');
      doc.text(clinic.brandName.toUpperCase().slice(0, 20), pw / 2, 155, {
        align: 'center',
        angle: 35,
      });
    }

    // Header
    doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(clinic.brandName.toUpperCase(), 20, 28);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(clinic.tagline, 20, 34);
    doc.text(`${clinic.address} | Helpline: ${clinic.phone}`, 20, 39.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.text(seal.doctorName, pw - 20, 28, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text(seal.credentials, pw - 20, 33.5, { align: 'right' });
    doc.text(`Reg: ${seal.regNumber}`, pw - 20, 39, { align: 'right' });

    doc.setDrawColor(pal.accentRgb[0], pal.accentRgb[1], pal.accentRgb[2]);
    doc.setLineWidth(1.1);
    doc.line(20, 44, pw - 20, 44);

    doc.setFontSize(9);
    doc.setTextColor(30, 27, 75);
    doc.text(`Ref No: ${draft.certificateNumber}`, 20, 52);
    doc.text(`Date of Issue: ${draft.issueDate}`, pw - 20, 52, { align: 'right' });

    // Title Banner
    doc.setFillColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.rect(20, 60, pw - 40, 12, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(meta.title, pw / 2, 68, { align: 'center' });

    doc.setTextColor(30, 27, 75);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`To: ${draft.addressedTo}`, 20, 84);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const intro = `This is to certify that ${draft.patientName}, aged ${draft.patientAge} years (${draft.patientGender}), Patient ID ${draft.patientCode}${
      draft.guardianOrRelation ? `, ${draft.guardianOrRelation}` : ''
    }${draft.idProofRef ? ` (ID Proof: ${draft.idProofRef})` : ''}, residing at ${
      draft.patientAddress || 'address on clinic record'
    }, was clinically examined and treated at ${clinic.brandName} for ${draft.diagnosis}.`;
    const wrappedIntro = doc.splitTextToSize(intro, pw - 40);
    doc.text(wrappedIntro, 20, 94);

    let y = 94 + wrappedIntro.length * 5.6 + 8;

    const addField = (label: string, val: string) => {
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.text(`${label}:`, 20, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 27, 75);
      const lines = doc.splitTextToSize(val || '—', pw - 86);
      doc.text(lines, 66, y);
      y += Math.max(6.5, lines.length * 4.8 + 2.5);
    };

    addField('Category / Purpose', draft.purposeOrCategory);
    addField('Period Covered', `${draft.fromDate} to ${draft.toDate} (${draft.restDays} day(s))`);
    if (draft.docType === 'medical' && draft.resumeDate) {
      addField('Expected Resume', draft.resumeDate);
    }
    if (draft.docType === 'attendance') {
      addField('Sessions Attended', `${draft.sessionsCompleted} / ${draft.totalSessions}`);
      addField('Modalities Used', draft.modalitiesUsed);
    }
    addField('Clinical Findings', draft.clinicalFindings);
    addField('Medical Advice', draft.restrictionsOrAdvice);

    // Bottom Seal + QR + Signature Row
    const footY = 228;
    doc.setDrawColor(203, 213, 225);
    doc.line(20, footY, pw - 20, footY);

    if (safeQr) {
      try {
        doc.addImage(safeQr, 'PNG', 22, footY + 8, 26, 26);
        doc.setFontSize(6.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('SCAN TO VERIFY', 35, footY + 38, { align: 'center' });
      } catch {
        // skip
      }
    }

    // Seal center
    const sealX = pw / 2;
    const sealY = footY + 21;
    if (seal.sealImageDataUrl) {
      try {
        doc.addImage(seal.sealImageDataUrl, 'PNG', sealX - 16, footY + 5, 32, 32);
      } catch {
        doc.circle(sealX, sealY, 14);
      }
    } else {
      doc.setDrawColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.setLineWidth(0.8);
      doc.circle(sealX, sealY, 14.5);
      doc.setLineWidth(0.3);
      doc.circle(sealX, sealY, 12.2);
      doc.setFontSize(5.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.text('OFFICIAL', sealX, sealY - 5, { align: 'center' });
      doc.setFontSize(6.8);
      doc.text('VERIFIED', sealX, sealY + 1, { align: 'center' });
      doc.setFontSize(5);
      doc.text(`REG: ${seal.regNumber}`, sealX, sealY + 6, { align: 'center' });
    }
    doc.setFontSize(6.5);
    doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.text('OFFICIAL CLINIC SEAL', sealX, footY + 40, { align: 'center' });

    // Signature right
    if (seal.signatureImageDataUrl) {
      try {
        doc.addImage(seal.signatureImageDataUrl, 'PNG', pw - 70, footY + 6, 48, 16);
      } catch {
        doc.setFont('helvetica', 'italic');
        doc.text(seal.doctorName, pw - 20, footY + 20, { align: 'right' });
      }
    } else {
      doc.setFontSize(11);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
      doc.text(seal.doctorName, pw - 20, footY + 20, { align: 'right' });
    }
    doc.setDrawColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.line(pw - 70, footY + 23, pw - 20, footY + 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(pal.primaryRgb[0], pal.primaryRgb[1], pal.primaryRgb[2]);
    doc.text(seal.doctorName, pw - 20, footY + 28, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(seal.credentials, pw - 20, footY + 32.5, { align: 'right' });
    doc.text(`Reg. No: ${seal.regNumber}`, pw - 20, footY + 37, { align: 'right' });

    const fileName = `${baseName}.pdf`;
    doc.save(fileName);
    return fileName;
  }

  if (format === 'html' || format === 'doc') {
    const html = buildCertificateHtml(draft, clinic, seal, safeQr, format === 'doc');
    const mime = format === 'doc' ? 'application/msword;charset=utf-8' : 'text/html;charset=utf-8';
    const fileName = `${baseName}.${format}`;
    triggerBlobDownload(new Blob([html], { type: mime }), fileName);
    return fileName;
  }

  if (format === 'txt') {
    const text = buildCertificatePlainText(draft, clinic, seal);
    const fileName = `${baseName}.txt`;
    triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), fileName);
    return fileName;
  }

  const fileName = `${baseName}.json`;
  triggerBlobDownload(
    new Blob(
      [
        JSON.stringify(
          { generatedAt: new Date().toISOString(), clinic, doctorSeal: seal, certificate: draft },
          null,
          2
        ),
      ],
      { type: 'application/json;charset=utf-8' }
    ),
    fileName
  );
  return fileName;
}
