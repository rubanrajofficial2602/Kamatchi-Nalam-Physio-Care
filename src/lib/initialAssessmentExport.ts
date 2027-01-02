import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { InitialAssessmentRecord } from '../types/clinicDesk';
import {
  formatLocalInspectionDetailsSummary,
  formatStructuredExamLines,
} from '../components/AssessmentPalpationAndExam';

export type InitialAssessmentExportFormat =
  | 'pdf'
  | 'doc'
  | 'xls'
  | 'csv'
  | 'html'
  | 'txt'
  | 'json';

export type AssessmentSectionKey =
  | 'identification'
  | 'vitals'
  | 'clinicalHistory'
  | 'painHistory'
  | 'painDiagram'
  | 'observation'
  | 'postureAnalysis'
  | 'palpationDiagrams'
  | 'examination'
  | 'myotomeAndStructured'
  | 'management'
  | 'signOff';

export const ASSESSMENT_SECTION_META: {
  key: AssessmentSectionKey;
  label: string;
}[] = [
  { key: 'identification', label: 'Patient Identification' },
  { key: 'vitals', label: 'Vital Signs' },
  { key: 'clinicalHistory', label: 'Clinical History' },
  { key: 'painHistory', label: 'Pain History (1–9)' },
  { key: 'painDiagram', label: 'Pain Diagram & VAS' },
  { key: 'observation', label: 'Observation & Palpation' },
  { key: 'postureAnalysis', label: 'Posture Analysis Sheet' },
  { key: 'palpationDiagrams', label: 'Trigger Point Diagrams' },
  { key: 'examination', label: '9-Point Physical Exam' },
  { key: 'myotomeAndStructured', label: 'Myotome & Special Exam' },
  { key: 'management', label: 'Investigation & Plan' },
  { key: 'signOff', label: 'Clinician Sign-Off' },
];

export const ALL_ASSESSMENT_SECTIONS: AssessmentSectionKey[] =
  ASSESSMENT_SECTION_META.map((s) => s.key);

export function resolveSelectedSections(
  selected?: AssessmentSectionKey[]
): Set<AssessmentSectionKey> {
  if (!selected || selected.length === 0) {
    return new Set(ALL_ASSESSMENT_SECTIONS);
  }
  return new Set(selected);
}

export interface ClinicHeaderMeta {
  brandName: string;
  address: string;
  phone: string;
}

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeCsvCell(raw: string | number | undefined | null): string {
  return `"${String(raw ?? '').replace(/"/g, '""')}"`;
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function formatPostureForExport(rec: InitialAssessmentRecord): string {
  const pa = rec.examination?.postureAnalysis;
  if (!pa) return '';
  const items = (pa.findings || []).map((f) => {
    const side = pa.findingSides?.[f];
    return side ? `${f} (${side})` : f;
  });
  const extras: string[] = [];
  if (pa.assessmentDate) extras.push(`Date: ${pa.assessmentDate}`);
  if (pa.notes?.trim()) extras.push(`Notes: ${pa.notes.trim()}`);
  if ((pa.marks?.length || 0) > 0) extras.push(`Marks: ${pa.marks.length}`);
  if ((pa.lines?.length || 0) > 0) extras.push(`Alignment lines: ${pa.lines.length}`);
  if ((pa.freehand?.length || 0) > 0) extras.push(`Pencil strokes: ${pa.freehand!.length}`);
  return [...items, ...extras].join('; ');
}

function formatPainDiagramForExport(rec: InitialAssessmentRecord): string {
  const pd = rec.painHistory?.painDiagram;
  if (!pd) return '';
  const counts = (pd.marks || []).reduce<Record<string, number>>((acc, m) => {
    acc[m.symbol] = (acc[m.symbol] || 0) + 1;
    return acc;
  }, {});
  const parts = Object.entries(counts).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`);
  if ((pd.arrows?.length || 0) > 0) parts.push(`radiation arrows: ${pd.arrows.length}`);
  if ((pd.pins?.length || 0) > 0) parts.push(`complaint pins: ${pd.pins.length}`);
  if ((pd.freehand?.length || 0) > 0) parts.push(`pencil strokes: ${pd.freehand!.length}`);
  return parts.join(', ');
}

function formatVasForExport(rec: InitialAssessmentRecord): string {
  const pd = rec.painHistory?.painDiagram;
  if (!pd) return '';
  return (pd.vasLines || [])
    .filter((v) => v.value !== null || v.label)
    .map(
      (v) =>
        `#${v.num} ${v.label || 'Complaint'}: ${
          v.value === null ? 'Not rated' : `${v.value} mm (${(v.value / 10).toFixed(1)}/10)`
        }`
    )
    .join(' | ');
}

function formatPalpationDiagramsForExport(rec: InitialAssessmentRecord): string {
  const d = rec.palpationDiagrams;
  if (!d) return '';
  const parts: string[] = [];
  if ((d.torsoStrokes?.length || 0) > 0 || d.torsoNotes?.trim()) {
    parts.push(
      `Torso (${d.torsoStrokes?.length || 0} marks)${d.torsoNotes?.trim() ? `: ${d.torsoNotes.trim()}` : ''}`
    );
  }
  if ((d.extremitiesStrokes?.length || 0) > 0 || d.extremitiesNotes?.trim()) {
    parts.push(
      `Extremities (${d.extremitiesStrokes?.length || 0} marks)${d.extremitiesNotes?.trim() ? `: ${d.extremitiesNotes.trim()}` : ''}`
    );
  }
  return parts.join(' | ');
}

function formatMyotomeForExport(rec: InitialAssessmentRecord): string {
  const s = rec.examination?.structuredExam;
  if (!s) return '';
  const parts: string[] = [];
  if ((s.myotomeStrokes?.length || 0) > 0) {
    parts.push(`${s.myotomeStrokes!.length} pencil mark(s)`);
  }
  if (s.myotomeNotes?.trim()) parts.push(s.myotomeNotes.trim());
  return parts.join(' — ');
}

function formatDermatomeForExport(rec: InitialAssessmentRecord): string {
  const s = rec.examination?.structuredExam;
  if (!s) return '';
  const parts: string[] = [];
  if ((s.dermatomeStrokes?.length || 0) > 0) {
    parts.push(`${s.dermatomeStrokes!.length} pencil mark(s)`);
  }
  if (s.dermatomeNotes?.trim()) parts.push(s.dermatomeNotes.trim());
  return parts.join(' — ');
}

export function buildAssessmentPlainText(
  rec: InitialAssessmentRecord,
  clinic: ClinicHeaderMeta,
  selectedSections?: AssessmentSectionKey[]
): string {
  const has = (k: AssessmentSectionKey) => resolveSelectedSections(selectedSections).has(k);
  const postureAnalysisText = formatPostureForExport(rec);
  const localDetailsText = formatLocalInspectionDetailsSummary(rec.localInspectionDetails);
  const palpDiagText = formatPalpationDiagramsForExport(rec);
  const structuredRows = formatStructuredExamLines(rec.examination?.structuredExam);
  const myotomeText = formatMyotomeForExport(rec);
  const dermatomeText = formatDermatomeForExport(rec);

  const lines: string[] = [
    `================================================================`,
    `${clinic.brandName.toUpperCase()} — DEPARTMENT OF PHYSIOTHERAPY`,
    `${rec.assessmentType.toUpperCase()}`,
    `${clinic.address} | Helpline: ${clinic.phone}`,
    `================================================================`,
    `Assessment Code : ${rec.assessmentCode}`,
    `Date of Ref     : ${rec.dateOfReference}`,
  ];

  if (has('identification')) {
    lines.push(
      `Patient Name    : ${rec.patientName} (${rec.patientAge} yrs / ${rec.patientGender})`,
      `UHID / Pt Code  : ${rec.patientCode || 'OPD'}`,
      `IP / OP Number  : ${rec.ipOpNumber || 'OPD'}`,
      `Ward / Bed No   : ${rec.wardBedNo || 'Outpatient'}`,
      `Phone           : ${rec.patientPhone || '—'}`,
      `Referred By     : ${rec.referredBy || 'Self'}`,
      `Provisional Diag: ${rec.provisionalDiagnosis || '—'}`
    );
  }

  if (has('vitals')) {
    lines.push(
      ``,
      `--- VITALS ---`,
      `BP: ${rec.vitals.bp || '—'} mmHg | Pulse Rate: ${rec.vitals.pulseRate || '—'} bpm | RR: ${rec.vitals.respiratoryRate || '—'} /min | SpO2: ${rec.vitals.spo2 || '—'} % | Temp: ${rec.vitals.temp || '—'} °F | Wt: ${rec.vitals.weightKg || '—'} kg | Ht: ${rec.vitals.heightCm || '—'} cm | BMI: ${rec.vitals.bmi || '—'}`
    );
  }

  if (has('clinicalHistory')) {
    lines.push(
      ``,
      `--- CLINICAL HISTORY ---`,
      `Chief Complaints     : ${rec.chiefComplaints || '—'}`,
      `Consciousness Level  : ${rec.consciousnessLevel}`,
      `Etiology / Trauma    : ${rec.traumaType}`,
      `Past Med / Surg Hx   : ${rec.pastMedicalSurgicalHistory || '—'}`,
      `Personal History     : ${rec.personalHistory || '—'}`,
      `Mode of Ambulation   : ${rec.modeOfAmbulation || '—'}`
    );
  }

  if (has('painHistory')) {
    lines.push(
      ``,
      `--- PAIN HISTORY (0-10 NRS: ${rec.painHistory.score}/10 | Sleep Disturbance: ${rec.sleepDisturbance}) ---`,
      `1. Site              : ${rec.painHistory.site || '—'}`,
      `2. Side              : ${rec.painHistory.side || '—'}`,
      `3. Onset             : ${rec.painHistory.onset || '—'}`,
      `4. Duration          : ${rec.painHistory.duration || '—'}`,
      `5. Type              : ${rec.painHistory.type || '—'}`,
      `6. Aggravating (AF)  : ${rec.painHistory.aggravatingFactors || '—'}`,
      `7. Relieving (RF)    : ${rec.painHistory.relievingFactors || '—'}`,
      `8. Pattern           : ${rec.painHistory.pattern || '—'}`,
      `9. Intensity Desc    : ${rec.painHistory.intensity || '—'}`
    );
  }

  if (has('painDiagram')) {
    const pm = formatPainDiagramForExport(rec);
    const vas = formatVasForExport(rec);
    if (pm || vas) {
      lines.push(``, `--- PAIN DIAGRAM & VAS ---`);
      if (pm) lines.push(`Diagram Marks        : ${pm}`);
      if (vas) lines.push(`VAS (#1-#3)          : ${vas}`);
    }
  }

  if (has('observation')) {
    lines.push(
      ``,
      `--- OBSERVATION, INSPECTION & PALPATION ---`,
      `Observation          : ${rec.observation || '—'}`,
      `General Inspection   : ${rec.generalInspection || '—'}`,
      `Posture              : ${rec.posture || '—'}`,
      `Attitude of Limb     : ${rec.attitudeOfLimb || '—'}`,
      `Breathing Pattern    : ${rec.breathingPattern || '—'}`,
      `Local Inspection     : ${rec.localInspectionFlags.join(', ') || 'None'} ${rec.localInspectionNotes ? `(${rec.localInspectionNotes})` : ''}`,
      ...(localDetailsText ? [`Local Details        : ${localDetailsText}`] : []),
      `Palpation            : ${rec.palpationFlags.join(', ') || 'None'} ${rec.palpationNotes ? `(${rec.palpationNotes})` : ''}`
    );
  }

  if (has('postureAnalysis') && postureAnalysisText) {
    lines.push(``, `--- POSTURE ANALYSIS SHEET ---`, postureAnalysisText);
  }

  if (has('palpationDiagrams') && palpDiagText) {
    lines.push(``, `--- TRIGGER POINT PALPATION DIAGRAMS ---`, palpDiagText);
  }

  if (has('examination')) {
    lines.push(
      ``,
      `--- 9-POINT PHYSICAL EXAMINATION ---`,
      `1. Movement Exam     : ${rec.examination.movementExam || '—'}`,
      `2. Chest Expansion   : ${rec.examination.chestExpansion || '—'}`,
      `3. Muscle Power      : ${rec.examination.musclePower || '—'}`,
      `4. Muscle Tone       : ${rec.examination.muscleTone || '—'}`,
      `5. Reflex            : ${rec.examination.reflex || '—'}`,
      `6. Limb Length       : ${rec.examination.limbLength || '—'}`,
      `7. Girth Measurement : ${rec.examination.girthMeasurement || '—'}`,
      `8. Lung Auscultation : ${rec.examination.lungAuscultation || '—'}`,
      `9. Functional Eval   : ${rec.examination.functionalEvaluation || '—'}`
    );
  }

  if (has('myotomeAndStructured') && (myotomeText || dermatomeText || structuredRows.length > 0)) {
    lines.push(``, `--- MYOTOME, DERMATOME & DETAILED EXAM FINDINGS ---`);
    if (myotomeText) lines.push(`Myotome Chart        : ${myotomeText}`);
    if (dermatomeText) lines.push(`Dermatome Chart      : ${dermatomeText}`);
    structuredRows.forEach((r) => lines.push(`${r.label.padEnd(21)}: ${r.value}`));
  }

  if (has('management')) {
    lines.push(
      ``,
      `--- INVESTIGATION, MANAGEMENT & PROGNOSIS ---`,
      `Investigation        : ${rec.investigation || '—'}`,
      `Post-Op Complications: ${rec.postOpComplications || 'None'}`,
      `Physio Management    : [${rec.managementType}] ${rec.physiotherapyManagement || '—'}`,
      `Treatment Plan       : ${rec.treatmentPlan || '—'}`,
      `Course of Treatment  : ${rec.courseOfTreatment || '—'}`,
      `Prognosis            : ${rec.prognosis || '—'}`,
      `Attached PDF         : ${rec.pdfDocument ? rec.pdfDocument.fileName : 'None'}`
    );
  }

  if (has('signOff')) {
    lines.push(
      ``,
      `Assessed By          : ${rec.assessedBy || '—'} (${rec.assessedDateTime || '—'})`,
      `Consultant Physio    : ${rec.consultantPhysiotherapist || '—'} (${rec.consultantDateTime || '—'})`
    );
  }

  return lines.join('\n');
}

function buildStyledDocumentHtml(
  rec: InitialAssessmentRecord,
  clinic: ClinicHeaderMeta,
  forWord = false,
  selectedSections?: AssessmentSectionKey[]
): string {
  const has = (k: AssessmentSectionKey) => resolveSelectedSections(selectedSections).has(k);
  const xmlHeader = forWord
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">`
    : `<html lang="en">`;
  const painMarks = formatPainDiagramForExport(rec);
  const vasSummary = formatVasForExport(rec);
  const postureSummary = formatPostureForExport(rec);
  const localDetailsText = formatLocalInspectionDetailsSummary(rec.localInspectionDetails);
  const palpDiagText = formatPalpationDiagramsForExport(rec);
  const structuredRows = formatStructuredExamLines(rec.examination?.structuredExam);
  const myotomeText = formatMyotomeForExport(rec);
  const dermatomeText = formatDermatomeForExport(rec);

  return `<!DOCTYPE html>
${xmlHeader}
<head>
<meta charset="utf-8" />
<title>${escapeHtml(rec.assessmentCode)} - ${escapeHtml(rec.patientName)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #170F26; font-size: 9.5pt; margin: 0; padding: 14px; line-height: 1.38; background: #FFFFFF; }
  .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #D5C7F2; }
  .letterhead { width: 100%; border-collapse: collapse; background: #23084E; color: #FFFFFF; border-bottom: 4px solid #5B21B6; }
  .letterhead td { border: none; padding: 12px 16px; vertical-align: middle; }
  .dept { font-size: 7.5pt; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; color: #DDD6FE; margin-bottom: 2px; }
  .brand { font-size: 14pt; font-weight: bold; margin: 0 0 3px 0; color: #FFFFFF; }
  .contact { font-size: 8.5pt; color: #EDE9FE; margin: 0; }
  .refbox { border: 1px solid rgba(255,255,255,0.35); background: #311268; padding: 7px 11px; text-align: right; border-radius: 4px; }
  .refbox .type { font-size: 7.5pt; text-transform: uppercase; color: #DDD6FE; font-weight: bold; }
  .refbox .code { font-size: 10.5pt; font-weight: bold; font-family: "Courier New", monospace; color: #FFFFFF; margin: 2px 0; }
  .refbox .date { font-size: 8pt; color: #EDE9FE; font-family: "Courier New", monospace; }
  .body-wrap { padding: 12px 14px; }
  .section { margin-bottom: 10px; page-break-inside: avoid; break-inside: avoid; }
  .sec-title { background: #F3EEFC; border: 1px solid #D5C7F2; border-bottom: none; padding: 4px 8px; font-size: 8pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.6px; color: #23084E; }
  .sec-title.accent { background: #5B21B6; border-color: #5B21B6; color: #FFFFFF; }
  table.grid { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9pt; }
  table.grid th, table.grid td { border: 1px solid #D5C7F2; padding: 4.5px 7px; text-align: left; vertical-align: top; word-wrap: break-word; }
  table.grid th { background: #FAF8FF; color: #23084E; font-weight: bold; }
  table.vitals th, table.vitals td { text-align: center; font-size: 8pt; padding: 4px 3px; }
  table.signoff td { width: 50%; padding: 10px 12px; height: 78px; vertical-align: bottom; border: 1px solid #D5C7F2; }
  .sig-label { font-size: 7.5pt; text-transform: uppercase; color: #4D3F68; font-weight: bold; margin-bottom: 28px; display: block; }
  .sig-line { border-top: 1px solid #8B7AA8; padding-top: 4px; }
  .footer { margin-top: 10px; padding-top: 6px; border-top: 1px solid #E5DDF5; font-size: 7.5pt; color: #6B5B87; width: 100%; border-collapse: collapse; }
  .footer td { border: none; padding: 0; }
  @media print { body { padding: 0; } .sheet { border: none; max-width: none; } }
</style>
</head>
<body>
<div class="sheet">
  <table class="letterhead">
    <tr>
      <td style="width:66%;">
        <div class="dept">Department of Physiotherapy · Clinical Record</div>
        <div class="brand">${escapeHtml(clinic.brandName)}</div>
        <div class="contact">${escapeHtml(clinic.address)} &nbsp;|&nbsp; Tel: ${escapeHtml(clinic.phone)}</div>
      </td>
      <td style="width:34%;">
        <div class="refbox">
          <div class="type">${escapeHtml(rec.assessmentType)}</div>
          <div class="code">${escapeHtml(rec.assessmentCode)}</div>
          <div class="date">Date: ${escapeHtml(rec.dateOfReference || '—')}</div>
        </div>
      </td>
    </tr>
  </table>

  <div class="body-wrap">
    ${has('identification') ? `<div class="section">
      <div class="sec-title">1. Patient Identification</div>
      <table class="grid">
        <tr>
          <th style="width:18%;">Patient Name</th><td style="width:32%;"><strong>${escapeHtml(rec.patientName || '—')}</strong></td>
          <th style="width:18%;">UHID / Code</th><td style="width:32%;">${escapeHtml(rec.patientCode || 'OPD')}</td>
        </tr>
        <tr>
          <th>Age / Gender</th><td>${escapeHtml(rec.patientAge)} yrs / ${escapeHtml(rec.patientGender)}</td>
          <th>IP / OP No.</th><td>${escapeHtml(rec.ipOpNumber || 'OPD')}</td>
        </tr>
        <tr>
          <th>Ward / Bed No.</th><td>${escapeHtml(rec.wardBedNo || 'Outpatient')}</td>
          <th>Phone</th><td>${escapeHtml(rec.patientPhone || '—')}</td>
        </tr>
        <tr>
          <th>Referred By</th><td>${escapeHtml(rec.referredBy || 'Self')}</td>
          <th>Ref. Date</th><td>${escapeHtml(rec.dateOfReference || '—')}</td>
        </tr>
        <tr>
          <th>Provisional Diagnosis</th><td colspan="3"><strong>${escapeHtml(rec.provisionalDiagnosis || '—')}</strong></td>
        </tr>
      </table>
    </div>` : ''}

    ${has('vitals') ? `<div class="section">
      <div class="sec-title accent">2. Vital Signs</div>
      <table class="grid vitals">
        <tr>
          <th>BP (mmHg)</th><th>Pulse (bpm)</th><th>RR (/min)</th><th>SpO2 (%)</th><th>Temp (°F)</th><th>Wt (kg)</th><th>Ht (cm)</th><th>BMI</th>
        </tr>
        <tr>
          <td>${escapeHtml(rec.vitals.bp || '—')}</td>
          <td>${escapeHtml(rec.vitals.pulseRate || '—')}</td>
          <td>${escapeHtml(rec.vitals.respiratoryRate || '—')}</td>
          <td>${escapeHtml(rec.vitals.spo2 || '—')}</td>
          <td>${escapeHtml(rec.vitals.temp || '—')}</td>
          <td>${escapeHtml(rec.vitals.weightKg || '—')}</td>
          <td>${escapeHtml(rec.vitals.heightCm || '—')}</td>
          <td><strong>${escapeHtml(rec.vitals.bmi || '—')}</strong></td>
        </tr>
      </table>
    </div>` : ''}

    ${has('clinicalHistory') ? `<div class="section">
      <div class="sec-title">3. Clinical History &amp; Functional Status</div>
      <table class="grid">
        <tr><th style="width:24%;">Chief Complaints</th><td colspan="3">${escapeHtml(rec.chiefComplaints || '—')}</td></tr>
        <tr>
          <th>Consciousness Level</th><td style="width:26%;">${escapeHtml(rec.consciousnessLevel || '—')}</td>
          <th style="width:20%;">Etiology / Trauma</th><td style="width:30%;">${escapeHtml(rec.traumaType || '—')}</td>
        </tr>
        <tr><th>Mode of Ambulation</th><td colspan="3">${escapeHtml(rec.modeOfAmbulation || '—')}</td></tr>
        <tr><th>Past Medical / Surgical Hx</th><td colspan="3">${escapeHtml(rec.pastMedicalSurgicalHistory || '—')}</td></tr>
        <tr><th>Personal History</th><td colspan="3">${escapeHtml(rec.personalHistory || '—')}</td></tr>
      </table>
    </div>` : ''}

    ${has('painHistory') || (has('painDiagram') && (painMarks || vasSummary)) ? `<div class="section">
      <div class="sec-title">4. Pain History (0–10 NRS: ${escapeHtml(rec.painHistory.score)}/10 · Sleep Disturbance: ${escapeHtml(rec.sleepDisturbance)})</div>
      <table class="grid">
        ${has('painHistory') ? `<tr>
          <th style="width:18%;">1. Site</th><td style="width:32%;">${escapeHtml(rec.painHistory.site || '—')}</td>
          <th style="width:18%;">2. Side</th><td style="width:32%;">${escapeHtml(rec.painHistory.side || '—')}</td>
        </tr>
        <tr>
          <th>3. Onset</th><td>${escapeHtml(rec.painHistory.onset || '—')}</td>
          <th>4. Duration</th><td>${escapeHtml(rec.painHistory.duration || '—')}</td>
        </tr>
        <tr>
          <th>5. Type</th><td>${escapeHtml(rec.painHistory.type || '—')}</td>
          <th>8. Pattern</th><td>${escapeHtml(rec.painHistory.pattern || '—')}</td>
        </tr>
        <tr>
          <th>6. Aggravating (AF)</th><td>${escapeHtml(rec.painHistory.aggravatingFactors || '—')}</td>
          <th>7. Relieving (RF)</th><td>${escapeHtml(rec.painHistory.relievingFactors || '—')}</td>
        </tr>
        <tr><th>9. Intensity Desc.</th><td colspan="3">${escapeHtml(rec.painHistory.intensity || '—')}</td></tr>` : ''}
        ${has('painDiagram') && painMarks ? `<tr><th style="width:24%;">Pain Diagram Marks</th><td colspan="3">${escapeHtml(painMarks)}</td></tr>` : ''}
        ${has('painDiagram') && vasSummary ? `<tr><th style="width:24%;">VAS Complaints (#1–#3)</th><td colspan="3">${escapeHtml(vasSummary)}</td></tr>` : ''}
      </table>
    </div>` : ''}

    ${has('observation') || (has('postureAnalysis') && postureSummary) || (has('palpationDiagrams') && palpDiagText) ? `<div class="section">
      <div class="sec-title">5. Observation, Inspection &amp; Palpation</div>
      <table class="grid">
        ${has('observation') ? `<tr>
          <th style="width:18%;">Observation</th><td style="width:32%;">${escapeHtml(rec.observation || '—')}</td>
          <th style="width:18%;">General Inspection</th><td style="width:32%;">${escapeHtml(rec.generalInspection || '—')}</td>
        </tr>
        <tr>
          <th>Posture</th><td>${escapeHtml(rec.posture || '—')}</td>
          <th>Attitude of Limb</th><td>${escapeHtml(rec.attitudeOfLimb || '—')}</td>
        </tr>
        <tr><th>Breathing Pattern</th><td colspan="3">${escapeHtml(rec.breathingPattern || '—')}</td></tr>
        <tr><th>Local Inspection</th><td colspan="3">${escapeHtml(rec.localInspectionFlags.join(', ') || 'None noted')} ${rec.localInspectionNotes ? `— ${escapeHtml(rec.localInspectionNotes)}` : ''}${localDetailsText ? `<br/><strong>Details:</strong> ${escapeHtml(localDetailsText)}` : ''}</td></tr>
        <tr><th>Palpation</th><td colspan="3">${escapeHtml(rec.palpationFlags.join(', ') || 'None noted')} ${rec.palpationNotes ? `— ${escapeHtml(rec.palpationNotes)}` : ''}</td></tr>` : ''}
        ${has('postureAnalysis') && postureSummary ? `<tr><th style="width:22%;">Posture Analysis Sheet</th><td colspan="3">${escapeHtml(postureSummary)}</td></tr>` : ''}
        ${has('palpationDiagrams') && palpDiagText ? `<tr><th style="width:22%;">Trigger Point Diagrams</th><td colspan="3">${escapeHtml(palpDiagText)}</td></tr>` : ''}
      </table>
    </div>` : ''}

    ${has('examination') || (has('myotomeAndStructured') && (myotomeText || structuredRows.length > 0)) ? `<div class="section">
      <div class="sec-title">6. Detailed Physical Examination</div>
      <table class="grid">
        ${has('examination') ? `<tr>
          <th style="width:24%;">1. Movement Exam</th><td style="width:26%;">${escapeHtml(rec.examination.movementExam || '—')}</td>
          <th style="width:22%;">2. Chest Expansion</th><td style="width:28%;">${escapeHtml(rec.examination.chestExpansion || '—')}</td>
        </tr>
        <tr>
          <th>3. Muscle Power (MMT)</th><td>${escapeHtml(rec.examination.musclePower || '—')}</td>
          <th>4. Muscle Tone</th><td>${escapeHtml(rec.examination.muscleTone || '—')}</td>
        </tr>
        <tr>
          <th>5. Reflex</th><td>${escapeHtml(rec.examination.reflex || '—')}</td>
          <th>6. Limb Length</th><td>${escapeHtml(rec.examination.limbLength || '—')}</td>
        </tr>
        <tr>
          <th>7. Girth Measurement</th><td>${escapeHtml(rec.examination.girthMeasurement || '—')}</td>
          <th>8. Lung Auscultation</th><td>${escapeHtml(rec.examination.lungAuscultation || '—')}</td>
        </tr>
        <tr><th>9. Functional Evaluation</th><td colspan="3">${escapeHtml(rec.examination.functionalEvaluation || '—')}</td></tr>` : ''}
        ${has('myotomeAndStructured') && myotomeText ? `<tr><th style="width:24%;">Myotome Chart</th><td colspan="3">${escapeHtml(myotomeText)}</td></tr>` : ''}
        ${has('myotomeAndStructured') && dermatomeText ? `<tr><th style="width:24%;">Dermatome Chart</th><td colspan="3">${escapeHtml(dermatomeText)}</td></tr>` : ''}
        ${has('myotomeAndStructured') ? structuredRows.map((r) => `<tr><th style="width:24%;">${escapeHtml(r.label)}</th><td colspan="3">${escapeHtml(r.value)}</td></tr>`).join('') : ''}
      </table>
    </div>` : ''}

    ${has('management') ? `<div class="section">
      <div class="sec-title accent">7. Investigation, Physiotherapy Management &amp; Prognosis</div>
      <table class="grid">
        <tr><th style="width:26%;">Investigation</th><td>${escapeHtml(rec.investigation || '—')}</td></tr>
        <tr><th>Post-Op / Immob. Complications</th><td>${escapeHtml(rec.postOpComplications || 'None')}</td></tr>
        <tr><th>Management (${escapeHtml(rec.managementType)})</th><td>${escapeHtml(rec.physiotherapyManagement || '—')}</td></tr>
        <tr><th>Treatment Plan</th><td>${escapeHtml(rec.treatmentPlan || '—')}</td></tr>
        <tr><th>Course of Treatment</th><td>${escapeHtml(rec.courseOfTreatment || '—')}</td></tr>
        <tr><th>Prognosis</th><td>${escapeHtml(rec.prognosis || '—')}</td></tr>
      </table>
    </div>` : ''}

    ${has('signOff') ? `<div class="section">
      <div class="sec-title">8. Clinician Authorization &amp; Sign-Off</div>
      <table class="grid signoff">
        <tr>
          <td>
            <span class="sig-label">Assessed By (Physiotherapist)</span>
            <div class="sig-line"><strong>${escapeHtml(rec.assessedBy || '—')}</strong><br/>Date &amp; Time: ${escapeHtml(rec.assessedDateTime || '—')}</div>
          </td>
          <td>
            <span class="sig-label">Consultant Physiotherapist / Seal</span>
            <div class="sig-line"><strong>${escapeHtml(rec.consultantPhysiotherapist || '—')}</strong><br/>Date &amp; Time: ${escapeHtml(rec.consultantDateTime || '—')}</div>
          </td>
        </tr>
      </table>
    </div>` : ''}

    <table class="footer">
      <tr>
        <td>${escapeHtml(rec.assessmentCode)} · ${escapeHtml(rec.patientName)} · Confidential Clinical Record</td>
        <td style="text-align:right;">${escapeHtml(clinic.brandName)} · Department of Physiotherapy</td>
      </tr>
    </table>
  </div>
</div>
</body>
</html>`;
}

export function downloadInitialAssessmentPdf(
  rec: InitialAssessmentRecord,
  clinic: ClinicHeaderMeta,
  selectedSections?: AssessmentSectionKey[]
) {
  const has = (k: AssessmentSectionKey) => resolveSelectedSections(selectedSections).has(k);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const contentWidth = pageWidth - marginX * 2;
  const borderColor: [number, number, number] = [213, 199, 242];
  const primaryDark: [number, number, number] = [35, 8, 78];
  const accentViolet: [number, number, number] = [91, 33, 182];
  const softTint: [number, number, number] = [250, 248, 255];
  const headTint: [number, number, number] = [243, 238, 252];

  // Official Letterhead Banner
  doc.setFillColor(...primaryDark);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFillColor(...accentViolet);
  doc.rect(0, 82, pageWidth, 4, 'F');

  doc.setTextColor(221, 214, 254);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('DEPARTMENT OF PHYSIOTHERAPY  ·  CLINICAL RECORD', marginX, 24);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(clinic.brandName.toUpperCase(), marginX, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(237, 233, 254);
  doc.text(`${clinic.address}  ·  Tel: ${clinic.phone}`, marginX, 58, {
    maxWidth: contentWidth - 185,
  });

  const badgeW = 172;
  const badgeX = pageWidth - marginX - badgeW;
  doc.setFillColor(49, 18, 104);
  doc.setDrawColor(196, 181, 253);
  doc.setLineWidth(0.6);
  doc.roundedRect(badgeX, 16, badgeW, 50, 4, 4, 'FD');

  doc.setTextColor(221, 214, 254);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text(rec.assessmentType.toUpperCase(), badgeX + badgeW - 8, 29, {
    align: 'right',
    maxWidth: badgeW - 16,
  });
  doc.setTextColor(255, 255, 255);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(rec.assessmentCode, badgeX + badgeW - 8, 44, { align: 'right' });
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(237, 233, 254);
  doc.text(`Date: ${rec.dateOfReference || '—'}`, badgeX + badgeW - 8, 57, { align: 'right' });

  const tableBase = {
    margin: { left: marginX, right: marginX, top: 26, bottom: 34 },
    theme: 'grid' as const,
    styles: {
      fontSize: 8.2,
      cellPadding: 4.5,
      lineColor: borderColor,
      lineWidth: 0.5,
      textColor: [23, 15, 38] as [number, number, number],
      overflow: 'linebreak' as const,
      valign: 'top' as const,
    },
    headStyles: {
      fillColor: headTint,
      textColor: primaryDark,
      fontStyle: 'bold' as const,
      fontSize: 8,
      cellPadding: 4,
    },
  };

  let cursorY = 98;
  const lastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY;
  const nextStartY = () => (lastY() === cursorY ? cursorY : lastY() + 8);

  if (has('identification')) {
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      head: [[{ content: '1. PATIENT IDENTIFICATION', colSpan: 4 }]],
      body: [
        ['Patient Name', rec.patientName || '—', 'UHID / Code', rec.patientCode || 'OPD'],
        ['Age & Gender', `${rec.patientAge} yrs / ${rec.patientGender}`, 'IP / OP No.', rec.ipOpNumber || 'OPD'],
        ['Ward / Bed No.', rec.wardBedNo || 'Outpatient', 'Phone', rec.patientPhone || '—'],
        ['Referred By', rec.referredBy || 'Self', 'Ref. Date', rec.dateOfReference || '—'],
        ['Provisional Diagnosis', { content: rec.provisionalDiagnosis || '—', colSpan: 3 }],
      ],
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 98 },
        1: { cellWidth: (contentWidth - 196) / 2 },
        2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 98 },
        3: { cellWidth: (contentWidth - 196) / 2 },
      },
    });
  }

  if (has('vitals')) {
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      headStyles: { ...tableBase.headStyles, fillColor: accentViolet, textColor: [255, 255, 255] },
      head: [
        [{ content: '2. VITAL SIGNS', colSpan: 8, styles: { halign: 'left' } }],
        ['BP', 'Pulse', 'RR', 'SpO2', 'Temp', 'Wt', 'Ht', 'BMI'],
      ],
      body: [
        [
          rec.vitals.bp || '—',
          rec.vitals.pulseRate || '—',
          rec.vitals.respiratoryRate || '—',
          rec.vitals.spo2 ? `${rec.vitals.spo2}%` : '—',
          rec.vitals.temp || '—',
          rec.vitals.weightKg || '—',
          rec.vitals.heightCm || '—',
          rec.vitals.bmi || '—',
        ],
      ],
      styles: { ...tableBase.styles, halign: 'center', fontSize: 7.4, cellPadding: 3.5 },
    });
  }

  if (has('clinicalHistory')) {
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      head: [[{ content: '3. CLINICAL HISTORY & FUNCTIONAL STATUS', colSpan: 4 }]],
      body: [
        ['Chief Complaints', { content: rec.chiefComplaints || '—', colSpan: 3 }],
        ['Consciousness Level', rec.consciousnessLevel || '—', 'Etiology / Trauma', rec.traumaType || '—'],
        ['Mode of Ambulation', { content: rec.modeOfAmbulation || '—', colSpan: 3 }],
        ['Past Medical / Surgical Hx', { content: rec.pastMedicalSurgicalHistory || '—', colSpan: 3 }],
        ['Personal History', { content: rec.personalHistory || '—', colSpan: 3 }],
      ],
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 118 },
        1: { cellWidth: contentWidth / 2 - 118 },
        2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 96 },
        3: { cellWidth: contentWidth / 2 - 96 },
      },
    });
  }

  const painMarks = formatPainDiagramForExport(rec);
  const vasSummary = formatVasForExport(rec);
  if (has('painHistory') || (has('painDiagram') && (painMarks || vasSummary))) {
    const painBody: (string | { content: string; colSpan: number })[][] = [];
    if (has('painHistory')) {
      painBody.push(
        ['1. Site', rec.painHistory.site || '—', '2. Side', rec.painHistory.side || '—'],
        ['3. Onset', rec.painHistory.onset || '—', '4. Duration', rec.painHistory.duration || '—'],
        ['5. Type', rec.painHistory.type || '—', '8. Pattern', rec.painHistory.pattern || '—'],
        ['6. Aggravating (AF)', rec.painHistory.aggravatingFactors || '—', '7. Relieving (RF)', rec.painHistory.relievingFactors || '—'],
        ['9. Intensity Desc.', { content: rec.painHistory.intensity || '—', colSpan: 3 }]
      );
    }
    if (has('painDiagram') && painMarks) {
      painBody.push(['Pain Diagram Marks', { content: painMarks, colSpan: 3 }]);
    }
    if (has('painDiagram') && vasSummary) {
      painBody.push(['VAS Complaints (#1–#3)', { content: vasSummary, colSpan: 3 }]);
    }
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      head: [
        [
          {
            content: `4. PAIN HISTORY  ·  0–10 NRS: ${rec.painHistory.score}/10  ·  SLEEP DISTURBANCE: ${rec.sleepDisturbance}`,
            colSpan: 4,
          },
        ],
      ],
      body: painBody,
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 105 },
        1: { cellWidth: contentWidth / 2 - 105 },
        2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 96 },
        3: { cellWidth: contentWidth / 2 - 96 },
      },
    });
  }

  const postureSummary = formatPostureForExport(rec);
  const localDetailsText = formatLocalInspectionDetailsSummary(rec.localInspectionDetails);
  const palpDiagText = formatPalpationDiagramsForExport(rec);
  if (
    has('observation') ||
    (has('postureAnalysis') && postureSummary) ||
    (has('palpationDiagrams') && palpDiagText)
  ) {
    const obsBody: (string | { content: string; colSpan: number })[][] = [];
    if (has('observation')) {
      obsBody.push(
        ['Observation', rec.observation || '—', 'General Inspection', rec.generalInspection || '—'],
        ['Posture', rec.posture || '—', 'Attitude of Limb', rec.attitudeOfLimb || '—'],
        ['Breathing Pattern', { content: rec.breathingPattern || '—', colSpan: 3 }],
        [
          'Local Inspection',
          {
            content: [
              rec.localInspectionFlags.join(', ') || 'None noted',
              rec.localInspectionNotes,
              localDetailsText ? `Details: ${localDetailsText}` : '',
            ]
              .filter(Boolean)
              .join(' — '),
            colSpan: 3,
          },
        ],
        [
          'Palpation',
          {
            content: `${rec.palpationFlags.join(', ') || 'None noted'}${
              rec.palpationNotes ? ` — ${rec.palpationNotes}` : ''
            }`,
            colSpan: 3,
          },
        ]
      );
    }
    if (has('postureAnalysis') && postureSummary) {
      obsBody.push(['Posture Analysis Sheet', { content: postureSummary, colSpan: 3 }]);
    }
    if (has('palpationDiagrams') && palpDiagText) {
      obsBody.push(['Trigger Point Diagrams', { content: palpDiagText, colSpan: 3 }]);
    }
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      head: [[{ content: '5. OBSERVATION, INSPECTION & PALPATION', colSpan: 4 }]],
      body: obsBody,
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 105 },
        1: { cellWidth: contentWidth / 2 - 105 },
        2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 96 },
        3: { cellWidth: contentWidth / 2 - 96 },
      },
    });
  }

  const structuredRows = formatStructuredExamLines(rec.examination?.structuredExam);
  const myotomeText = formatMyotomeForExport(rec);
  const dermatomeText = formatDermatomeForExport(rec);
  if (
    has('examination') ||
    (has('myotomeAndStructured') && (myotomeText || dermatomeText || structuredRows.length > 0))
  ) {
    const examBody: (string | { content: string; colSpan: number })[][] = [];
    if (has('examination')) {
      examBody.push(
        ['1. Movement Exam', rec.examination.movementExam || '—', '2. Chest Expansion', rec.examination.chestExpansion || '—'],
        ['3. Muscle Power (MMT)', rec.examination.musclePower || '—', '4. Muscle Tone', rec.examination.muscleTone || '—'],
        ['5. Reflex', rec.examination.reflex || '—', '6. Limb Length', rec.examination.limbLength || '—'],
        ['7. Girth Measurement', rec.examination.girthMeasurement || '—', '8. Lung Auscultation', rec.examination.lungAuscultation || '—'],
        ['9. Functional Evaluation', { content: rec.examination.functionalEvaluation || '—', colSpan: 3 }]
      );
    }
    if (has('myotomeAndStructured') && myotomeText) {
      examBody.push(['Myotome Chart', { content: myotomeText, colSpan: 3 }]);
    }
    if (has('myotomeAndStructured') && dermatomeText) {
      examBody.push(['Dermatome Chart', { content: dermatomeText, colSpan: 3 }]);
    }
    if (has('myotomeAndStructured')) {
      structuredRows.forEach((r) => {
        examBody.push([r.label, { content: r.value, colSpan: 3 }]);
      });
    }
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      head: [[{ content: '6. DETAILED PHYSICAL EXAMINATION', colSpan: 4 }]],
      body: examBody,
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 118 },
        1: { cellWidth: contentWidth / 2 - 118 },
        2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 98 },
        3: { cellWidth: contentWidth / 2 - 98 },
      },
    });
  }

  if (has('management')) {
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY(),
      headStyles: { ...tableBase.headStyles, fillColor: accentViolet, textColor: [255, 255, 255] },
      head: [[{ content: '7. INVESTIGATION, PHYSIOTHERAPY MANAGEMENT & PROGNOSIS', colSpan: 2 }]],
      body: [
        ['Investigation', rec.investigation || '—'],
        ['Post-Op / Immob. Complications', rec.postOpComplications || 'None'],
        [`Management (${rec.managementType})`, rec.physiotherapyManagement || '—'],
        ['Treatment Plan', rec.treatmentPlan || '—'],
        ['Course of Treatment', rec.courseOfTreatment || '—'],
        ['Prognosis', rec.prognosis || '—'],
      ],
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 145 },
      },
    });
  }

  if (has('signOff')) {
    autoTable(doc, {
      ...tableBase,
      startY: nextStartY() + 2,
      head: [[{ content: '8. CLINICIAN AUTHORIZATION & SIGN-OFF', colSpan: 2 }]],
      body: [
        [
          `ASSESSED BY (PHYSIOTHERAPIST)\n\n\n_______________________________\n${rec.assessedBy || '—'}\nDate & Time: ${rec.assessedDateTime || '—'}`,
          `CONSULTANT PHYSIOTHERAPIST / SEAL\n\n\n_______________________________\n${rec.consultantPhysiotherapist || '—'}\nDate & Time: ${rec.consultantDateTime || '—'}`,
        ],
      ],
      styles: {
        ...tableBase.styles,
        minCellHeight: 68,
        cellPadding: 8,
        fontSize: 8.2,
        valign: 'bottom',
      },
      columnStyles: {
        0: { cellWidth: contentWidth / 2 },
        1: { cellWidth: contentWidth / 2 },
      },
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 26, pageWidth - marginX, pageHeight - 26);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 91, 135);
    doc.text(
      `${rec.assessmentCode}  ·  ${rec.patientName}  ·  Confidential Clinical Record`,
      marginX,
      pageHeight - 15
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 15, {
      align: 'right',
    });
  }

  doc.save(`${rec.assessmentCode}-${safeSlug(rec.patientName)}.pdf`);
}

function filterRecordForJson(
  rec: InitialAssessmentRecord,
  selectedSections?: AssessmentSectionKey[]
): Partial<InitialAssessmentRecord> {
  const has = (k: AssessmentSectionKey) => resolveSelectedSections(selectedSections).has(k);
  const out: Partial<InitialAssessmentRecord> = {
    id: rec.id,
    assessmentCode: rec.assessmentCode,
    assessmentType: rec.assessmentType,
    dateOfReference: rec.dateOfReference,
  };
  if (has('identification')) {
    Object.assign(out, {
      patientId: rec.patientId,
      patientCode: rec.patientCode,
      patientName: rec.patientName,
      patientAge: rec.patientAge,
      patientGender: rec.patientGender,
      patientPhone: rec.patientPhone,
      ipOpNumber: rec.ipOpNumber,
      wardBedNo: rec.wardBedNo,
      referredBy: rec.referredBy,
      provisionalDiagnosis: rec.provisionalDiagnosis,
    });
  }
  if (has('vitals')) out.vitals = rec.vitals;
  if (has('clinicalHistory')) {
    Object.assign(out, {
      chiefComplaints: rec.chiefComplaints,
      consciousnessLevel: rec.consciousnessLevel,
      traumaType: rec.traumaType,
      pastMedicalSurgicalHistory: rec.pastMedicalSurgicalHistory,
      personalHistory: rec.personalHistory,
      modeOfAmbulation: rec.modeOfAmbulation,
    });
  }
  if (has('painHistory') || has('painDiagram')) {
    out.sleepDisturbance = rec.sleepDisturbance;
    out.painHistory = {
      ...(has('painHistory')
        ? rec.painHistory
        : {
            site: '',
            side: '',
            onset: '',
            duration: '',
            type: '',
            aggravatingFactors: '',
            relievingFactors: '',
            pattern: '',
            intensity: '',
            score: rec.painHistory.score,
          }),
      painDiagram: has('painDiagram') ? rec.painHistory.painDiagram : undefined,
    };
  }
  if (has('observation')) {
    Object.assign(out, {
      observation: rec.observation,
      generalInspection: rec.generalInspection,
      posture: rec.posture,
      attitudeOfLimb: rec.attitudeOfLimb,
      breathingPattern: rec.breathingPattern,
      localInspectionFlags: rec.localInspectionFlags,
      localInspectionDetails: rec.localInspectionDetails,
      localInspectionNotes: rec.localInspectionNotes,
      palpationFlags: rec.palpationFlags,
      palpationNotes: rec.palpationNotes,
    });
  }
  if (has('palpationDiagrams')) out.palpationDiagrams = rec.palpationDiagrams;
  if (has('examination') || has('postureAnalysis') || has('myotomeAndStructured')) {
    out.examination = {
      ...(has('examination')
        ? rec.examination
        : {
            movementExam: '',
            chestExpansion: '',
            musclePower: '',
            muscleTone: '',
            reflex: '',
            limbLength: '',
            girthMeasurement: '',
            lungAuscultation: '',
            functionalEvaluation: '',
          }),
      postureAnalysis: has('postureAnalysis') ? rec.examination.postureAnalysis : undefined,
      structuredExam: has('myotomeAndStructured') ? rec.examination.structuredExam : undefined,
    };
  }
  if (has('management')) {
    Object.assign(out, {
      investigation: rec.investigation,
      postOpComplications: rec.postOpComplications,
      managementType: rec.managementType,
      physiotherapyManagement: rec.physiotherapyManagement,
      treatmentPlan: rec.treatmentPlan,
      courseOfTreatment: rec.courseOfTreatment,
      prognosis: rec.prognosis,
      pdfDocument: rec.pdfDocument,
    });
  }
  if (has('signOff')) {
    Object.assign(out, {
      assessedBy: rec.assessedBy,
      assessedDateTime: rec.assessedDateTime,
      consultantPhysiotherapist: rec.consultantPhysiotherapist,
      consultantDateTime: rec.consultantDateTime,
    });
  }
  return out;
}

export function exportInitialAssessment(
  rec: InitialAssessmentRecord,
  format: InitialAssessmentExportFormat,
  clinic: ClinicHeaderMeta,
  selectedSections?: AssessmentSectionKey[]
) {
  const has = (k: AssessmentSectionKey) => resolveSelectedSections(selectedSections).has(k);
  const baseName = `${rec.assessmentCode}-${safeSlug(rec.patientName)}`;

  if (format === 'pdf') {
    downloadInitialAssessmentPdf(rec, clinic, selectedSections);
    return;
  }

  if (format === 'doc') {
    const html = buildStyledDocumentHtml(rec, clinic, true, selectedSections);
    triggerBlobDownload(new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' }), `${baseName}.doc`);
    return;
  }

  if (format === 'html') {
    const html = buildStyledDocumentHtml(rec, clinic, false, selectedSections);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${baseName}.html`);
    return;
  }

  if (format === 'xls') {
    const html = buildStyledDocumentHtml(rec, clinic, false, selectedSections);
    triggerBlobDownload(
      new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' }),
      `${baseName}.xls`
    );
    return;
  }

  if (format === 'csv') {
    const pairs: [string, string | number][] = [
      ['Assessment Code', rec.assessmentCode],
      ['Assessment Type', rec.assessmentType],
      ['Date of Reference', rec.dateOfReference],
    ];
    if (has('identification')) {
      pairs.push(
        ['Patient Name', rec.patientName],
        ['UHID / Patient Code', rec.patientCode],
        ['Age', rec.patientAge],
        ['Gender', rec.patientGender],
        ['Phone', rec.patientPhone],
        ['IP / OP Number', rec.ipOpNumber],
        ['Ward / Bed No', rec.wardBedNo],
        ['Referred By', rec.referredBy],
        ['Provisional Diagnosis', rec.provisionalDiagnosis]
      );
    }
    if (has('vitals')) {
      pairs.push(
        ['BP (mmHg)', rec.vitals.bp],
        ['Pulse Rate (bpm)', rec.vitals.pulseRate || ''],
        ['Respiratory Rate (/min)', rec.vitals.respiratoryRate || ''],
        ['SpO2 (%)', rec.vitals.spo2 || ''],
        ['TEMP (F)', rec.vitals.temp],
        ['Weight (KG)', rec.vitals.weightKg],
        ['Height (cm)', rec.vitals.heightCm],
        ['BMI', rec.vitals.bmi]
      );
    }
    if (has('clinicalHistory')) {
      pairs.push(
        ['Chief Complaints', rec.chiefComplaints],
        ['Level of Consciousness', rec.consciousnessLevel],
        ['Trauma Classification', rec.traumaType],
        ['Past Medical / Surgical History', rec.pastMedicalSurgicalHistory],
        ['Personal History', rec.personalHistory],
        ['Mode of Ambulation', rec.modeOfAmbulation]
      );
    }
    if (has('painHistory')) {
      pairs.push(
        ['Pain Site', rec.painHistory.site],
        ['Pain Side', rec.painHistory.side],
        ['Pain Onset', rec.painHistory.onset],
        ['Pain Duration', rec.painHistory.duration],
        ['Pain Type', rec.painHistory.type],
        ['Pain Aggravating Factors', rec.painHistory.aggravatingFactors],
        ['Pain Relieving Factors', rec.painHistory.relievingFactors],
        ['Pain Pattern', rec.painHistory.pattern],
        ['Pain Intensity', rec.painHistory.intensity],
        ['Pain Score (0-10 NRS)', rec.painHistory.score],
        ['Sleep Disturbance', rec.sleepDisturbance]
      );
    }
    if (has('painDiagram')) {
      pairs.push(
        ['Pain Diagram Marks', formatPainDiagramForExport(rec) || 'None'],
        ['VAS Complaints (#1-#3)', formatVasForExport(rec) || 'None']
      );
    }
    if (has('observation')) {
      pairs.push(
        ['Observation', rec.observation],
        ['General Inspection', rec.generalInspection],
        ['Posture', rec.posture],
        ['Attitude of Limb', rec.attitudeOfLimb],
        ['Breathing Pattern', rec.breathingPattern],
        ['Local Inspection', `${rec.localInspectionFlags.join('; ')} ${rec.localInspectionNotes}`.trim()],
        ['Local Inspection Details', formatLocalInspectionDetailsSummary(rec.localInspectionDetails) || 'None'],
        ['Palpation', `${rec.palpationFlags.join('; ')} ${rec.palpationNotes}`.trim()]
      );
    }
    if (has('postureAnalysis')) {
      pairs.push(['Posture Analysis Sheet', formatPostureForExport(rec) || 'None']);
    }
    if (has('palpationDiagrams')) {
      pairs.push(['Trigger Point Diagrams', formatPalpationDiagramsForExport(rec) || 'None']);
    }
    if (has('examination')) {
      pairs.push(
        ['Movement Examination', rec.examination.movementExam],
        ['Chest Expansion', rec.examination.chestExpansion],
        ['Muscle Power', rec.examination.musclePower],
        ['Muscle Tone', rec.examination.muscleTone],
        ['Reflex', rec.examination.reflex],
        ['Limb Length', rec.examination.limbLength],
        ['Girth Measurement', rec.examination.girthMeasurement],
        ['Lung Auscultation', rec.examination.lungAuscultation],
        ['Functional Evaluation', rec.examination.functionalEvaluation]
      );
    }
    if (has('myotomeAndStructured')) {
      pairs.push(['Myotome Chart', formatMyotomeForExport(rec) || 'None']);
      pairs.push(['Dermatome Chart', formatDermatomeForExport(rec) || 'None']);
      formatStructuredExamLines(rec.examination?.structuredExam).forEach((r) => {
        pairs.push([r.label, r.value]);
      });
    }
    if (has('management')) {
      pairs.push(
        ['Investigation', rec.investigation],
        ['Post-Op Complications', rec.postOpComplications],
        ['Management Type', rec.managementType],
        ['Physiotherapy Management', rec.physiotherapyManagement],
        ['Treatment Plan', rec.treatmentPlan],
        ['Course of Treatment', rec.courseOfTreatment],
        ['Prognosis', rec.prognosis]
      );
    }
    if (has('signOff')) {
      pairs.push(
        ['Assessed By', `${rec.assessedBy} (${rec.assessedDateTime})`],
        ['Consultant Physiotherapist', `${rec.consultantPhysiotherapist} (${rec.consultantDateTime})`]
      );
    }
    const csv = ['Field,Value', ...pairs.map(([k, v]) => `${escapeCsvCell(k)},${escapeCsvCell(v)}`)].join('\n');
    triggerBlobDownload(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), `${baseName}.csv`);
    return;
  }

  if (format === 'txt') {
    const txt = buildAssessmentPlainText(rec, clinic, selectedSections);
    triggerBlobDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${baseName}.txt`);
    return;
  }

  if (format === 'json') {
    const payload = filterRecordForJson(rec, selectedSections);
    triggerBlobDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
      `${baseName}.json`
    );
  }
}

export function exportAllInitialAssessments(
  records: InitialAssessmentRecord[],
  format: 'csv' | 'xls' | 'json' | 'pdf',
  clinic: ClinicHeaderMeta
) {
  const dateTag = new Date().toISOString().slice(0, 10);
  if (format === 'json') {
    triggerBlobDownload(
      new Blob([JSON.stringify(records, null, 2)], { type: 'application/json;charset=utf-8' }),
      `Initial-Assessments-${dateTag}.json`
    );
    return;
  }

  if (format === 'pdf') {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFillColor(35, 8, 78);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 54, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`${clinic.brandName} — Initial Assessments Register (${records.length})`, 28, 33);
    autoTable(doc, {
      startY: 66,
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [91, 33, 182], textColor: [255, 255, 255] },
      head: [
        [
          'Code',
          'Date',
          'Patient',
          'Type',
          'Provisional Diagnosis',
          'Pain',
          'Management',
          'Prognosis',
          'Assessed By',
        ],
      ],
      body: records.map((r) => [
        r.assessmentCode,
        r.dateOfReference,
        `${r.patientName} (${r.patientCode || 'OPD'})`,
        r.assessmentType,
        r.provisionalDiagnosis || '—',
        `${r.painHistory?.score ?? 0}/10`,
        r.managementType,
        r.prognosis || '—',
        r.assessedBy || '—',
      ]),
    });
    doc.save(`Initial-Assessments-Register-${dateTag}.pdf`);
    return;
  }

  const headers = [
    'Assessment Code',
    'Date',
    'Patient Code',
    'Patient Name',
    'Age',
    'Gender',
    'Phone',
    'Assessment Type',
    'Provisional Diagnosis',
    'Pain NRS',
    'BP',
    'Pulse',
    'RR',
    'SpO2',
    'BMI',
    'Management Type',
    'Treatment Plan',
    'Prognosis',
    'Assessed By',
    'Consultant',
  ];
  if (format === 'xls') {
    const rowsHtml = records
      .map(
        (r) => `<tr>${[
          r.assessmentCode,
          r.dateOfReference,
          r.patientCode,
          r.patientName,
          r.patientAge,
          r.patientGender,
          r.patientPhone,
          r.assessmentType,
          r.provisionalDiagnosis,
          `${r.painHistory?.score ?? 0}/10`,
          r.vitals.bp,
          r.vitals.pulseRate || '',
          r.vitals.respiratoryRate || '',
          r.vitals.spo2 || '',
          r.vitals.bmi,
          r.managementType,
          r.treatmentPlan,
          r.prognosis,
          r.assessedBy,
          r.consultantPhysiotherapist,
        ]
          .map((c) => `<td>${escapeHtml(c)}</td>`)
          .join('')}</tr>`
      )
      .join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/></head><body><table border="1"><tr>${headers
      .map((h) => `<th>${escapeHtml(h)}</th>`)
      .join('')}</tr>${rowsHtml}</table></body></html>`;
    triggerBlobDownload(
      new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' }),
      `Initial-Assessments-Register-${dateTag}.xls`
    );
    return;
  }

  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...records.map((r) =>
      [
        r.assessmentCode,
        r.dateOfReference,
        r.patientCode,
        r.patientName,
        r.patientAge,
        r.patientGender,
        r.patientPhone,
        r.assessmentType,
        r.provisionalDiagnosis,
        `${r.painHistory?.score ?? 0}/10`,
        r.vitals.bp,
        r.vitals.pulseRate || '',
        r.vitals.respiratoryRate || '',
        r.vitals.spo2 || '',
        r.vitals.bmi,
        r.managementType,
        r.treatmentPlan,
        r.prognosis,
        r.assessedBy,
        r.consultantPhysiotherapist,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ].join('\n');
  triggerBlobDownload(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
    `Initial-Assessments-Register-${dateTag}.csv`
  );
}
