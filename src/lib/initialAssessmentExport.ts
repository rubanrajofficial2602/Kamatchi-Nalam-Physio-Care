import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { InitialAssessmentRecord } from '../types/clinicDesk';

export type InitialAssessmentExportFormat =
  | 'pdf'
  | 'doc'
  | 'xls'
  | 'csv'
  | 'html'
  | 'txt'
  | 'json';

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

export function buildAssessmentPlainText(
  rec: InitialAssessmentRecord,
  clinic: ClinicHeaderMeta
): string {
  const postureAnalysisText = formatPostureForExport(rec);
  const lines = [
    `================================================================`,
    `${clinic.brandName.toUpperCase()} — DEPARTMENT OF PHYSIOTHERAPY`,
    `${rec.assessmentType.toUpperCase()}`,
    `${clinic.address} | Helpline: ${clinic.phone}`,
    `================================================================`,
    `Assessment Code : ${rec.assessmentCode}`,
    `Date of Ref     : ${rec.dateOfReference}`,
    `Patient Name    : ${rec.patientName} (${rec.patientAge} yrs / ${rec.patientGender})`,
    `UHID / Pt Code  : ${rec.patientCode || 'OPD'}`,
    `IP / OP Number  : ${rec.ipOpNumber || 'OPD'}`,
    `Ward / Bed No   : ${rec.wardBedNo || 'Outpatient'}`,
    `Phone           : ${rec.patientPhone || '—'}`,
    `Referred By     : ${rec.referredBy || 'Self'}`,
    `Provisional Diag: ${rec.provisionalDiagnosis || '—'}`,
    ``,
    `--- VITALS ---`,
    `BP: ${rec.vitals.bp || '—'} mmHg | HR: ${rec.vitals.hr || '—'} /m | Temp: ${rec.vitals.temp || '—'} °F | Wt: ${rec.vitals.weightKg || '—'} kg | Ht: ${rec.vitals.heightCm || '—'} cm | BMI: ${rec.vitals.bmi || '—'}`,
    ``,
    `--- CLINICAL HISTORY ---`,
    `Chief Complaints     : ${rec.chiefComplaints || '—'}`,
    `Consciousness Level  : ${rec.consciousnessLevel}`,
    `Etiology / Trauma    : ${rec.traumaType}`,
    `Past Med / Surg Hx   : ${rec.pastMedicalSurgicalHistory || '—'}`,
    `Personal History     : ${rec.personalHistory || '—'}`,
    `Mode of Ambulation   : ${rec.modeOfAmbulation || '—'}`,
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
    `9. Intensity Desc    : ${rec.painHistory.intensity || '—'}`,
    ``,
    `--- OBSERVATION, INSPECTION & PALPATION ---`,
    `Observation          : ${rec.observation || '—'}`,
    `General Inspection   : ${rec.generalInspection || '—'}`,
    `Posture              : ${rec.posture || '—'}`,
    ...(postureAnalysisText ? [`Posture Analysis     : ${postureAnalysisText}`] : []),
    `Attitude of Limb     : ${rec.attitudeOfLimb || '—'}`,
    `Breathing Pattern    : ${rec.breathingPattern || '—'}`,
    `Local Inspection     : ${rec.localInspectionFlags.join(', ') || 'None'} ${rec.localInspectionNotes ? `(${rec.localInspectionNotes})` : ''}`,
    `Palpation            : ${rec.palpationFlags.join(', ') || 'None'} ${rec.palpationNotes ? `(${rec.palpationNotes})` : ''}`,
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
    `9. Functional Eval   : ${rec.examination.functionalEvaluation || '—'}`,
    ``,
    `--- INVESTIGATION, MANAGEMENT & SIGN-OFF ---`,
    `Investigation        : ${rec.investigation || '—'}`,
    `Post-Op Complications: ${rec.postOpComplications || 'None'}`,
    `Physio Management    : [${rec.managementType}] ${rec.physiotherapyManagement || '—'}`,
    `Treatment Plan       : ${rec.treatmentPlan || '—'}`,
    `Course of Treatment  : ${rec.courseOfTreatment || '—'}`,
    `Prognosis            : ${rec.prognosis || '—'}`,
    `Attached PDF         : ${rec.pdfDocument ? rec.pdfDocument.fileName : 'None'}`,
    ``,
    `Assessed By          : ${rec.assessedBy || '—'} (${rec.assessedDateTime || '—'})`,
    `Consultant Physio    : ${rec.consultantPhysiotherapist || '—'} (${rec.consultantDateTime || '—'})`,
  ];
  return lines.join('\n');
}

function buildStyledDocumentHtml(
  rec: InitialAssessmentRecord,
  clinic: ClinicHeaderMeta,
  forWord = false
): string {
  const xmlHeader = forWord
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">`
    : `<html lang="en">`;
  const painMarks = formatPainDiagramForExport(rec);
  const vasSummary = formatVasForExport(rec);
  const postureSummary = formatPostureForExport(rec);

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
  table.vitals th, table.vitals td { text-align: center; }
  table.signoff td { width: 50%; padding: 10px 12px; height: 78px; vertical-align: bottom; border: 1px solid #D5C7F2; }
  .sig-label { font-size: 7.5pt; text-transform: uppercase; color: #4D3F68; font-weight: bold; margin-bottom: 28px; display: block; }
  .sig-line { border-top: 1px solid #8B7AA8; padding-top: 4px; }
  .footer { margin-top: 10px; padding-top: 6px; border-top: 1px solid #E5DDF5; font-size: 7.5pt; color: #6B5B87; width: 100%; border-collapse: collapse; }
  .footer td { border: none; padding: 0; }
  @media print { body { padding: 0; } .sheet { border: none; max-width: none; } .no-print { display: none; } }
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
    <div class="section">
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
    </div>

    <div class="section">
      <div class="sec-title accent">2. Vital Signs</div>
      <table class="grid vitals">
        <tr>
          <th>BP (mmHg)</th><th>HR (/min)</th><th>Temp (°F)</th><th>Weight (kg)</th><th>Height (cm)</th><th>BMI</th>
        </tr>
        <tr>
          <td>${escapeHtml(rec.vitals.bp || '—')}</td>
          <td>${escapeHtml(rec.vitals.hr || '—')}</td>
          <td>${escapeHtml(rec.vitals.temp || '—')}</td>
          <td>${escapeHtml(rec.vitals.weightKg || '—')}</td>
          <td>${escapeHtml(rec.vitals.heightCm || '—')}</td>
          <td><strong>${escapeHtml(rec.vitals.bmi || '—')}</strong></td>
        </tr>
      </table>
    </div>

    <div class="section">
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
    </div>

    <div class="section">
      <div class="sec-title">4. Pain History (0–10 NRS: ${escapeHtml(rec.painHistory.score)}/10 · Sleep Disturbance: ${escapeHtml(rec.sleepDisturbance)})</div>
      <table class="grid">
        <tr>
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
        <tr><th>9. Intensity Desc.</th><td colspan="3">${escapeHtml(rec.painHistory.intensity || '—')}</td></tr>
        ${painMarks ? `<tr><th>Pain Diagram Marks</th><td colspan="3">${escapeHtml(painMarks)}</td></tr>` : ''}
        ${vasSummary ? `<tr><th>VAS Complaints (#1–#3)</th><td colspan="3">${escapeHtml(vasSummary)}</td></tr>` : ''}
      </table>
    </div>

    <div class="section">
      <div class="sec-title">5. Observation, Inspection &amp; Palpation</div>
      <table class="grid">
        <tr>
          <th style="width:18%;">Observation</th><td style="width:32%;">${escapeHtml(rec.observation || '—')}</td>
          <th style="width:18%;">General Inspection</th><td style="width:32%;">${escapeHtml(rec.generalInspection || '—')}</td>
        </tr>
        <tr>
          <th>Posture</th><td>${escapeHtml(rec.posture || '—')}</td>
          <th>Attitude of Limb</th><td>${escapeHtml(rec.attitudeOfLimb || '—')}</td>
        </tr>
        ${postureSummary ? `<tr><th>Posture Analysis Sheet</th><td colspan="3">${escapeHtml(postureSummary)}</td></tr>` : ''}
        <tr><th>Breathing Pattern</th><td colspan="3">${escapeHtml(rec.breathingPattern || '—')}</td></tr>
        <tr><th>Local Inspection</th><td colspan="3">${escapeHtml(rec.localInspectionFlags.join(', ') || 'None noted')} ${rec.localInspectionNotes ? `— ${escapeHtml(rec.localInspectionNotes)}` : ''}</td></tr>
        <tr><th>Palpation</th><td colspan="3">${escapeHtml(rec.palpationFlags.join(', ') || 'None noted')} ${rec.palpationNotes ? `— ${escapeHtml(rec.palpationNotes)}` : ''}</td></tr>
      </table>
    </div>

    <div class="section">
      <div class="sec-title">6. Detailed Physical Examination</div>
      <table class="grid">
        <tr>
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
        <tr><th>9. Functional Evaluation</th><td colspan="3">${escapeHtml(rec.examination.functionalEvaluation || '—')}</td></tr>
      </table>
    </div>

    <div class="section">
      <div class="sec-title accent">7. Investigation, Physiotherapy Management &amp; Prognosis</div>
      <table class="grid">
        <tr><th style="width:26%;">Investigation</th><td>${escapeHtml(rec.investigation || '—')}</td></tr>
        <tr><th>Post-Op / Immob. Complications</th><td>${escapeHtml(rec.postOpComplications || 'None')}</td></tr>
        <tr><th>Management (${escapeHtml(rec.managementType)})</th><td>${escapeHtml(rec.physiotherapyManagement || '—')}</td></tr>
        <tr><th>Treatment Plan</th><td>${escapeHtml(rec.treatmentPlan || '—')}</td></tr>
        <tr><th>Course of Treatment</th><td>${escapeHtml(rec.courseOfTreatment || '—')}</td></tr>
        <tr><th>Prognosis</th><td>${escapeHtml(rec.prognosis || '—')}</td></tr>
      </table>
    </div>

    <div class="section">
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
    </div>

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
  clinic: ClinicHeaderMeta
) {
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

  // Right-aligned Reference Badge Box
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

  let startY = 98;
  const lastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY;

  // 1. Patient Identification
  autoTable(doc, {
    ...tableBase,
    startY,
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

  // 2. Vital Signs
  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
    headStyles: { ...tableBase.headStyles, fillColor: accentViolet, textColor: [255, 255, 255] },
    head: [
      [{ content: '2. VITAL SIGNS', colSpan: 6, styles: { halign: 'left' } }],
      ['BP (mmHg)', 'HR (/min)', 'Temp (°F)', 'Weight (kg)', 'Height (cm)', 'BMI'],
    ],
    body: [
      [
        rec.vitals.bp || '—',
        rec.vitals.hr || '—',
        rec.vitals.temp || '—',
        rec.vitals.weightKg || '—',
        rec.vitals.heightCm || '—',
        rec.vitals.bmi || '—',
      ],
    ],
    styles: { ...tableBase.styles, halign: 'center' },
  });

  // 3. Clinical History
  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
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

  // 4. Pain History
  const painMarks = formatPainDiagramForExport(rec);
  const vasSummary = formatVasForExport(rec);
  const painBody: (string | { content: string; colSpan: number })[][] = [
    ['1. Site', rec.painHistory.site || '—', '2. Side', rec.painHistory.side || '—'],
    ['3. Onset', rec.painHistory.onset || '—', '4. Duration', rec.painHistory.duration || '—'],
    ['5. Type', rec.painHistory.type || '—', '8. Pattern', rec.painHistory.pattern || '—'],
    ['6. Aggravating (AF)', rec.painHistory.aggravatingFactors || '—', '7. Relieving (RF)', rec.painHistory.relievingFactors || '—'],
    ['9. Intensity Desc.', { content: rec.painHistory.intensity || '—', colSpan: 3 }],
  ];
  if (painMarks) painBody.push(['Pain Diagram Marks', { content: painMarks, colSpan: 3 }]);
  if (vasSummary) painBody.push(['VAS Complaints (#1–#3)', { content: vasSummary, colSpan: 3 }]);

  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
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

  // 5. Observation, Inspection & Palpation
  const postureSummary = formatPostureForExport(rec);
  const obsBody: (string | { content: string; colSpan: number })[][] = [
    ['Observation', rec.observation || '—', 'General Inspection', rec.generalInspection || '—'],
    ['Posture', rec.posture || '—', 'Attitude of Limb', rec.attitudeOfLimb || '—'],
  ];
  if (postureSummary) {
    obsBody.push(['Posture Analysis Sheet', { content: postureSummary, colSpan: 3 }]);
  }
  obsBody.push(
    ['Breathing Pattern', { content: rec.breathingPattern || '—', colSpan: 3 }],
    [
      'Local Inspection',
      {
        content: `${rec.localInspectionFlags.join(', ') || 'None noted'}${
          rec.localInspectionNotes ? ` — ${rec.localInspectionNotes}` : ''
        }`,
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

  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
    head: [[{ content: '5. OBSERVATION, INSPECTION & PALPATION', colSpan: 4 }]],
    body: obsBody,
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 105 },
      1: { cellWidth: contentWidth / 2 - 105 },
      2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 96 },
      3: { cellWidth: contentWidth / 2 - 96 },
    },
  });

  // 6. Detailed Physical Examination
  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
    head: [[{ content: '6. DETAILED PHYSICAL EXAMINATION', colSpan: 4 }]],
    body: [
      ['1. Movement Exam', rec.examination.movementExam || '—', '2. Chest Expansion', rec.examination.chestExpansion || '—'],
      ['3. Muscle Power (MMT)', rec.examination.musclePower || '—', '4. Muscle Tone', rec.examination.muscleTone || '—'],
      ['5. Reflex', rec.examination.reflex || '—', '6. Limb Length', rec.examination.limbLength || '—'],
      ['7. Girth Measurement', rec.examination.girthMeasurement || '—', '8. Lung Auscultation', rec.examination.lungAuscultation || '—'],
      ['9. Functional Evaluation', { content: rec.examination.functionalEvaluation || '—', colSpan: 3 }],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: softTint, cellWidth: 108 },
      1: { cellWidth: contentWidth / 2 - 108 },
      2: { fontStyle: 'bold', fillColor: softTint, cellWidth: 98 },
      3: { cellWidth: contentWidth / 2 - 98 },
    },
  });

  // 7. Investigation, Management & Prognosis
  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 8,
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

  // 8. Clinician Sign-Off Boxes
  autoTable(doc, {
    ...tableBase,
    startY: lastY() + 10,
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

  // Running Confidential Footer & Page Numbers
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

export function exportInitialAssessment(
  rec: InitialAssessmentRecord,
  format: InitialAssessmentExportFormat,
  clinic: ClinicHeaderMeta
) {
  const baseName = `${rec.assessmentCode}-${safeSlug(rec.patientName)}`;

  if (format === 'pdf') {
    downloadInitialAssessmentPdf(rec, clinic);
    return;
  }

  if (format === 'doc') {
    const html = buildStyledDocumentHtml(rec, clinic, true);
    triggerBlobDownload(new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' }), `${baseName}.doc`);
    return;
  }

  if (format === 'html') {
    const html = buildStyledDocumentHtml(rec, clinic, false);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${baseName}.html`);
    return;
  }

  if (format === 'xls') {
    const html = buildStyledDocumentHtml(rec, clinic, false);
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
      ['Patient Name', rec.patientName],
      ['UHID / Patient Code', rec.patientCode],
      ['Age', rec.patientAge],
      ['Gender', rec.patientGender],
      ['Phone', rec.patientPhone],
      ['IP / OP Number', rec.ipOpNumber],
      ['Ward / Bed No', rec.wardBedNo],
      ['Referred By', rec.referredBy],
      ['Provisional Diagnosis', rec.provisionalDiagnosis],
      ['BP (mmHg)', rec.vitals.bp],
      ['HR (/M)', rec.vitals.hr],
      ['TEMP (F)', rec.vitals.temp],
      ['Weight (KG)', rec.vitals.weightKg],
      ['Height (cm)', rec.vitals.heightCm],
      ['BMI', rec.vitals.bmi],
      ['Chief Complaints', rec.chiefComplaints],
      ['Level of Consciousness', rec.consciousnessLevel],
      ['Trauma Classification', rec.traumaType],
      ['Past Medical / Surgical History', rec.pastMedicalSurgicalHistory],
      ['Personal History', rec.personalHistory],
      ['Mode of Ambulation', rec.modeOfAmbulation],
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
      [
        'Pain Diagram Marks',
        rec.painHistory.painDiagram
          ? [
              ...Object.entries(
                (rec.painHistory.painDiagram.marks || []).reduce<Record<string, number>>((acc, m) => {
                  acc[m.symbol] = (acc[m.symbol] || 0) + 1;
                  return acc;
                }, {})
              ).map(([k, v]) => `${k}: ${v}`),
              (rec.painHistory.painDiagram.arrows?.length || 0) > 0
                ? `radiation arrows: ${rec.painHistory.painDiagram.arrows.length}`
                : '',
            ]
              .filter(Boolean)
              .join(', ') || 'None'
          : 'None',
      ],
      [
        'VAS Complaints (#1-#3)',
        rec.painHistory.painDiagram
          ? (rec.painHistory.painDiagram.vasLines || [])
              .filter((v) => v.value !== null || v.label)
              .map(
                (v) =>
                  `#${v.num} ${v.label || 'Complaint'}: ${
                    v.value === null ? 'Not rated' : `${v.value} mm (${(v.value / 10).toFixed(1)}/10)`
                  }`
              )
              .join(' | ') || 'None'
          : 'None',
      ],
      ['Sleep Disturbance', rec.sleepDisturbance],
      ['Observation', rec.observation],
      ['General Inspection', rec.generalInspection],
      ['Posture', rec.posture],
      ['Posture Analysis Sheet', formatPostureForExport(rec) || 'None'],
      ['Attitude of Limb', rec.attitudeOfLimb],
      ['Breathing Pattern', rec.breathingPattern],
      ['Local Inspection', `${rec.localInspectionFlags.join('; ')} ${rec.localInspectionNotes}`.trim()],
      ['Palpation', `${rec.palpationFlags.join('; ')} ${rec.palpationNotes}`.trim()],
      ['Movement Examination', rec.examination.movementExam],
      ['Chest Expansion', rec.examination.chestExpansion],
      ['Muscle Power', rec.examination.musclePower],
      ['Muscle Tone', rec.examination.muscleTone],
      ['Reflex', rec.examination.reflex],
      ['Limb Length', rec.examination.limbLength],
      ['Girth Measurement', rec.examination.girthMeasurement],
      ['Lung Auscultation', rec.examination.lungAuscultation],
      ['Functional Evaluation', rec.examination.functionalEvaluation],
      ['Investigation', rec.investigation],
      ['Post-Op Complications', rec.postOpComplications],
      ['Management Type', rec.managementType],
      ['Physiotherapy Management', rec.physiotherapyManagement],
      ['Treatment Plan', rec.treatmentPlan],
      ['Course of Treatment', rec.courseOfTreatment],
      ['Prognosis', rec.prognosis],
      ['Assessed By', `${rec.assessedBy} (${rec.assessedDateTime})`],
      ['Consultant Physiotherapist', `${rec.consultantPhysiotherapist} (${rec.consultantDateTime})`],
    ];
    const csv = ['Field,Value', ...pairs.map(([k, v]) => `${escapeCsvCell(k)},${escapeCsvCell(v)}`)].join('\n');
    triggerBlobDownload(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), `${baseName}.csv`);
    return;
  }

  if (format === 'txt') {
    const txt = buildAssessmentPlainText(rec, clinic);
    triggerBlobDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${baseName}.txt`);
    return;
  }

  if (format === 'json') {
    triggerBlobDownload(
      new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json;charset=utf-8' }),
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
