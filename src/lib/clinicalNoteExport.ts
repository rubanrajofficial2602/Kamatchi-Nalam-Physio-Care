import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ClinicalNoteRecord } from '../types/clinicDesk';
import { PATIENT_EDUCATION_PILLARS } from './clinicalScales';

export type ClinicalNoteExportFormat =
  | 'pdf'
  | 'doc'
  | 'xls'
  | 'csv'
  | 'html'
  | 'txt'
  | 'json';

export interface ClinicalExportClinicMeta {
  brandName: string;
  address: string;
  phone: string;
}

export const CLINICAL_NOTE_EXPORT_FORMATS: Array<{
  id: ClinicalNoteExportFormat;
  label: string;
  ext: string;
}> = [
  { id: 'pdf', label: 'PDF', ext: '.pdf' },
  { id: 'doc', label: 'Word', ext: '.doc' },
  { id: 'xls', label: 'Excel', ext: '.xls' },
  { id: 'csv', label: 'CSV', ext: '.csv' },
  { id: 'html', label: 'HTML', ext: '.html' },
  { id: 'txt', label: 'TXT', ext: '.txt' },
  { id: 'json', label: 'JSON', ext: '.json' },
];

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

export function normalizeIndianWhatsAppDigits(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildClinicalNotePlainText(
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta
): string {
  const lines: string[] = [
    `================================================================`,
    `${clinic.brandName.toUpperCase()} — PHYSIOTHERAPY CLINICAL NOTE`,
    `${clinic.address} | Helpline: ${clinic.phone}`,
    `================================================================`,
    `Patient Name    : ${note.patientName} (${note.patientCode || 'OPD'})`,
    `Visit Date      : ${note.visitDate}`,
    `Therapist       : ${note.therapistName}`,
    `Pain Score (NRS): ${note.painScore} / 10`,
    `Next Follow-Up  : ${note.nextFollowUpDate || 'As advised'}`,
    ``,
    `--- SOAP ASSESSMENT ---`,
    `S (Subjective)  : ${note.subjective || '—'}`,
    `O (Objective)   : ${note.objective || '—'}`,
    `A (Assessment)  : ${note.assessment || '—'}`,
    `P (Plan)        : ${note.plan || '—'}`,
    ``,
    `--- ROM GONIOMETER MEASUREMENTS (${note.romMeasurements.length}) ---`,
  ];

  if (note.romMeasurements.length === 0) {
    lines.push('No ROM measurements recorded.');
  } else {
    note.romMeasurements.forEach((r, idx) => {
      const pct = r.targetDeg > 0 ? Math.min(100, Math.round((r.measuredDeg / r.targetDeg) * 100)) : 0;
      lines.push(`${idx + 1}. ${r.joint} — ${r.motion}: ${r.measuredDeg}° / ${r.targetDeg}° (${pct}%)`);
    });
  }

  lines.push('');
  lines.push(`--- HOME EXERCISE PROGRAM (${note.homeExercises.length}) ---`);
  if (note.homeExercises.length === 0) {
    lines.push('No home exercises assigned.');
  } else {
    note.homeExercises.forEach((ex, idx) => {
      const meta = [ex.bodyPart, ex.category, ex.chainType && ex.chainType !== 'N/A' ? ex.chainType : '']
        .filter(Boolean)
        .join(' • ');
      const metaStr = meta ? ` [${meta}]` : '';
      lines.push(
        `${idx + 1}. ${ex.name}${metaStr} — ${ex.sets} sets × ${ex.reps} reps${ex.holdSec > 0 ? ` (Hold ${ex.holdSec}s)` : ''} • ${ex.frequency}`
      );
      if (ex.precaution) {
        lines.push(`   Precaution: ${ex.precaution}`);
      }
    });
  }

  const funcList = note.functionalStatus || [];
  if (funcList.length > 0) {
    lines.push('');
    lines.push(`--- FUNCTIONAL STATUS & OUTCOME SCALES (${funcList.length}) ---`);
    funcList.forEach((fs, idx) => {
      lines.push(
        `${idx + 1}. ${fs.scaleName} [${fs.bodyRegion}]: ${fs.displayText} — ${fs.interpretationLabel}`
      );
      lines.push(`   Interpretation: ${fs.interpretationText}`);
      if (fs.notes) lines.push(`   Notes: ${fs.notes}`);
    });
  }

  if (note.patientEducation) {
    const pe = note.patientEducation;
    lines.push('');
    lines.push(`--- PATIENT EDUCATION & GENERAL EXERCISE GUIDELINES ---`);
    if (pe.rehabStage) lines.push(`Rehabilitation Stage: ${pe.rehabStage}`);
    if (pe.patientGoals) lines.push(`Patient Goals: ${pe.patientGoals}`);
    if (pe.impairmentBaseline) lines.push(`Baseline Impairments & Restrictions: ${pe.impairmentBaseline}`);
    if (pe.homeErgonomicsNote) lines.push(`Prevention / Work & Home Modification: ${pe.homeErgonomicsNote}`);
    const pillars = PATIENT_EDUCATION_PILLARS.filter((p) => (pe.selectedPillars || []).includes(p.key));
    pillars.forEach((p) => {
      lines.push(`• ${p.title}: ${p.body}`);
    });
    if (pe.customEducationText) {
      lines.push('', pe.customEducationText);
    }
  }

  lines.push('');
  lines.push(`Generated by ${clinic.brandName}`);
  return lines.join('\n');
}

export function buildClinicalNoteWhatsAppUrl(
  rawPhone: string,
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta
): string {
  const digits = normalizeIndianWhatsAppDigits(rawPhone);
  const lines: string[] = [
    `*${clinic.brandName}*`,
    `Physiotherapy SOAP, ROM & Home Exercise Summary`,
    ``,
    `Patient: *${note.patientName}* (${note.patientCode || 'OPD'})`,
    `Visit Date: ${note.visitDate}`,
    `Therapist: ${note.therapistName}`,
    `Pain Score: ${note.painScore}/10`,
  ];

  if (note.nextFollowUpDate) {
    lines.push(`Next Follow-Up: ${note.nextFollowUpDate}`);
  }

  if (note.subjective || note.objective || note.assessment || note.plan) {
    lines.push('', '*SOAP Assessment*');
    if (note.subjective) lines.push(`• S: ${note.subjective.slice(0, 220)}`);
    if (note.objective) lines.push(`• O: ${note.objective.slice(0, 220)}`);
    if (note.assessment) lines.push(`• A: ${note.assessment.slice(0, 220)}`);
    if (note.plan) lines.push(`• P: ${note.plan.slice(0, 220)}`);
  }

  if (note.romMeasurements.length > 0) {
    lines.push('', '*ROM Measurements*');
    note.romMeasurements.slice(0, 12).forEach((r) => {
      lines.push(`• ${r.joint} (${r.motion}): ${r.measuredDeg}° / ${r.targetDeg}°`);
    });
  }

  if (note.homeExercises.length > 0) {
    lines.push('', '*Home Exercise Program*');
    note.homeExercises.slice(0, 18).forEach((ex, idx) => {
      const tag = ex.category ? ` (${ex.category})` : '';
      lines.push(
        `${idx + 1}. ${ex.name}${tag} — ${ex.sets}×${ex.reps}${ex.holdSec > 0 ? `, Hold ${ex.holdSec}s` : ''}, ${ex.frequency}`
      );
      if (ex.precaution) {
        lines.push(`   _Tip: ${ex.precaution.slice(0, 90)}_`);
      }
    });
    if (note.homeExercises.length > 18) {
      lines.push(`...and ${note.homeExercises.length - 18} more exercises (see downloaded sheet).`);
    }
  }

  const funcList = note.functionalStatus || [];
  if (funcList.length > 0) {
    lines.push('', '*Functional Status Scores*');
    funcList.slice(0, 6).forEach((fs) => {
      lines.push(`• ${fs.scaleName}: ${fs.displayText} (${fs.interpretationLabel})`);
    });
  }

  if (note.patientEducation) {
    const pe = note.patientEducation;
    lines.push('', '*Patient Education & Guidelines*');
    if (pe.rehabStage) lines.push(`• Stage: ${pe.rehabStage}`);
    if (pe.patientGoals) lines.push(`• Goals: ${pe.patientGoals.slice(0, 140)}`);
    if (pe.homeErgonomicsNote) lines.push(`• Ergonomics/Prevention: ${pe.homeErgonomicsNote.slice(0, 140)}`);
  }

  lines.push('', `Clinic Helpline: ${clinic.phone}`, `Please stop any exercise that causes sharp pain and contact us.`);

  const message = encodeURIComponent(lines.join('\n'));
  return digits ? `https://wa.me/${digits}?text=${message}` : `https://wa.me/?text=${message}`;
}

function buildClinicalNoteHtml(
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta
): string {
  const romRows =
    note.romMeasurements.length === 0
      ? `<tr><td colspan="4" style="color:#666;padding:8px;">No ROM measurements recorded.</td></tr>`
      : note.romMeasurements
          .map((r) => {
            const pct = r.targetDeg > 0 ? Math.min(100, Math.round((r.measuredDeg / r.targetDeg) * 100)) : 0;
            return `<tr>
              <td>${escapeHtml(r.joint)}</td>
              <td>${escapeHtml(r.motion)}</td>
              <td>${escapeHtml(r.measuredDeg)}° / ${escapeHtml(r.targetDeg)}°</td>
              <td>${pct}%</td>
            </tr>`;
          })
          .join('');

  const hepRows =
    note.homeExercises.length === 0
      ? `<tr><td colspan="6" style="color:#666;padding:8px;">No home exercises assigned.</td></tr>`
      : note.homeExercises
          .map(
            (ex, i) => `<tr>
              <td>${i + 1}</td>
              <td><strong>${escapeHtml(ex.name)}</strong>${ex.bodyPart ? `<br/><span style="color:#666;font-size:11px;">${escapeHtml(ex.bodyPart)}</span>` : ''}</td>
              <td>${escapeHtml(ex.category || 'General')}${ex.chainType && ex.chainType !== 'N/A' ? ` (${escapeHtml(ex.chainType)})` : ''}</td>
              <td>${escapeHtml(ex.sets)} × ${escapeHtml(ex.reps)}${ex.holdSec > 0 ? ` (Hold ${escapeHtml(ex.holdSec)}s)` : ''}</td>
              <td>${escapeHtml(ex.frequency)}</td>
              <td>${escapeHtml(ex.precaution || '—')}</td>
            </tr>`
          )
          .join('');

  const funcList = note.functionalStatus || [];
  const funcHtml =
    funcList.length === 0
      ? ''
      : `<h2>Functional Status &amp; Patient-Rated Outcome Scales (${funcList.length})</h2>
  <table>
    <thead><tr><th>Scale</th><th>Body Region</th><th>Score</th><th>Severity</th><th>Clinical Interpretation</th></tr></thead>
    <tbody>
      ${funcList
        .map(
          (fs) => `<tr>
            <td><strong>${escapeHtml(fs.scaleName)}</strong></td>
            <td>${escapeHtml(fs.bodyRegion)}</td>
            <td><strong>${escapeHtml(fs.displayText)}</strong></td>
            <td>${escapeHtml(fs.interpretationLabel)}</td>
            <td>${escapeHtml(fs.interpretationText)}${fs.notes ? `<br/><em>${escapeHtml(fs.notes)}</em>` : ''}</td>
          </tr>`
        )
        .join('')}
    </tbody>
  </table>`;

  const pe = note.patientEducation;
  const pePillars = pe
    ? PATIENT_EDUCATION_PILLARS.filter((p) => (pe.selectedPillars || []).includes(p.key))
    : [];
  const peHtml =
    !pe ||
    (pePillars.length === 0 &&
      !pe.patientGoals &&
      !pe.impairmentBaseline &&
      !pe.homeErgonomicsNote &&
      !pe.customEducationText)
      ? ''
      : `<h2>Patient Education &amp; General Exercise Guidelines</h2>
  <table>
    <tbody>
      ${pe.rehabStage ? `<tr><th style="width:28%">Rehabilitation Stage</th><td>${escapeHtml(pe.rehabStage)}</td></tr>` : ''}
      ${pe.patientGoals ? `<tr><th>Patient Goals &amp; Outcomes</th><td>${escapeHtml(pe.patientGoals)}</td></tr>` : ''}
      ${pe.impairmentBaseline ? `<tr><th>Baseline Impairments &amp; Restrictions</th><td>${escapeHtml(pe.impairmentBaseline)}</td></tr>` : ''}
      ${pe.homeErgonomicsNote ? `<tr><th>Prevention / Ergonomics</th><td>${escapeHtml(pe.homeErgonomicsNote)}</td></tr>` : ''}
      ${pePillars.map((p) => `<tr><th>${escapeHtml(p.title)}</th><td>${escapeHtml(p.body)}</td></tr>`).join('')}
      ${pe.customEducationText ? `<tr><th>Additional Instructions</th><td style="white-space:pre-line;">${escapeHtml(pe.customEducationText)}</td></tr>` : ''}
    </tbody>
  </table>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Clinical Note — ${escapeHtml(note.patientName)} (${escapeHtml(note.visitDate)})</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #170F26; margin: 28px; line-height: 1.45; }
  .header { border-bottom: 3px solid #5B21B6; padding-bottom: 12px; margin-bottom: 18px; }
  .header h1 { margin: 0 0 4px; color: #23084E; font-size: 20px; }
  .header p { margin: 2px 0; font-size: 12px; color: #555; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #5B21B6; border-bottom: 1px solid #E5DDF5; padding-bottom: 4px; margin: 20px 0 10px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 12px; }
  th, td { border: 1px solid #D5C7F2; padding: 7px 9px; text-align: left; vertical-align: top; }
  th { background: #FAF8FF; color: #23084E; font-weight: bold; }
  .grid { width: 100%; border-collapse: collapse; }
  .grid td { width: 50%; padding: 8px 10px; }
  .label { font-size: 10px; text-transform: uppercase; color: #66587F; font-weight: bold; display: block; margin-bottom: 2px; }
  .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #E5DDF5; font-size: 11px; color: #666; }
</style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(clinic.brandName)} — Physiotherapy Clinical Note</h1>
    <p>${escapeHtml(clinic.address)} | Helpline: ${escapeHtml(clinic.phone)}</p>
  </div>

  <table>
    <tr>
      <th>Patient Name</th><td>${escapeHtml(note.patientName)}</td>
      <th>Patient ID</th><td>${escapeHtml(note.patientCode || 'OPD')}</td>
    </tr>
    <tr>
      <th>Visit Date</th><td>${escapeHtml(note.visitDate)}</td>
      <th>Therapist</th><td>${escapeHtml(note.therapistName)}</td>
    </tr>
    <tr>
      <th>Pain Score (NRS)</th><td><strong>${escapeHtml(note.painScore)} / 10</strong></td>
      <th>Next Follow-Up</th><td>${escapeHtml(note.nextFollowUpDate || 'As advised')}</td>
    </tr>
  </table>

  <h2>SOAP Assessment</h2>
  <table class="grid">
    <tr>
      <td><span class="label">S — Subjective</span>${escapeHtml(note.subjective || '—')}</td>
      <td><span class="label">O — Objective</span>${escapeHtml(note.objective || '—')}</td>
    </tr>
    <tr>
      <td><span class="label">A — Assessment</span>${escapeHtml(note.assessment || '—')}</td>
      <td><span class="label">P — Plan</span>${escapeHtml(note.plan || '—')}</td>
    </tr>
  </table>

  <h2>ROM Goniometer Measurements (${note.romMeasurements.length})</h2>
  <table>
    <thead><tr><th>Joint</th><th>Motion</th><th>Measured / Target</th><th>Progress</th></tr></thead>
    <tbody>${romRows}</tbody>
  </table>

  <h2>Home Exercise Program (${note.homeExercises.length})</h2>
  <table>
    <thead><tr><th>#</th><th>Exercise</th><th>Domain / Chain</th><th>Dosage</th><th>Frequency</th><th>Precautions</th></tr></thead>
    <tbody>${hepRows}</tbody>
  </table>

  ${funcHtml}
  ${peHtml}
  <div class="footer">
    Printed by ${escapeHtml(clinic.brandName)}. Stop any exercise causing sharp pain and contact the clinic at ${escapeHtml(clinic.phone)}.
  </div>
</body>
</html>`;
}

function buildClinicalNoteCsv(
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta
): string {
  const rows: Array<Array<string | number>> = [
    ['Section', 'Field / Item', 'Value / Details', 'Extra / Dosage', 'Frequency / Target', 'Notes / Precaution'],
    ['Clinic', 'Clinic Name', clinic.brandName, clinic.phone, clinic.address, ''],
    ['Patient', 'Patient Name', note.patientName, note.patientCode, note.visitDate, `Therapist: ${note.therapistName}`],
    ['Patient', 'Pain Score', `${note.painScore}/10`, `Follow-up: ${note.nextFollowUpDate || 'As advised'}`, '', ''],
    ['SOAP', 'Subjective (S)', note.subjective, '', '', ''],
    ['SOAP', 'Objective (O)', note.objective, '', '', ''],
    ['SOAP', 'Assessment (A)', note.assessment, '', '', ''],
    ['SOAP', 'Plan (P)', note.plan, '', '', ''],
  ];

  note.romMeasurements.forEach((r) => {
    const pct = r.targetDeg > 0 ? Math.min(100, Math.round((r.measuredDeg / r.targetDeg) * 100)) : 0;
    rows.push(['ROM', r.joint, r.motion, `${r.measuredDeg} deg`, `${r.targetDeg} deg`, `${pct}% achieved`]);
  });

  note.homeExercises.forEach((ex) => {
    rows.push([
      'Home Exercise',
      ex.name,
      [ex.bodyPart, ex.category, ex.chainType && ex.chainType !== 'N/A' ? ex.chainType : ''].filter(Boolean).join(' / ') || 'General',
      `${ex.sets} sets x ${ex.reps} reps${ex.holdSec > 0 ? ` (Hold ${ex.holdSec}s)` : ''}`,
      ex.frequency,
      ex.precaution || '',
    ]);
  });

  (note.functionalStatus || []).forEach((fs) => {
    rows.push([
      'Functional Status',
      fs.scaleName,
      fs.bodyRegion,
      fs.displayText,
      fs.interpretationLabel,
      `${fs.interpretationText}${fs.notes ? ` | ${fs.notes}` : ''}`,
    ]);
  });

  if (note.patientEducation) {
    const pe = note.patientEducation;
    if (pe.rehabStage) rows.push(['Patient Education', 'Rehabilitation Stage', pe.rehabStage, '', '', '']);
    if (pe.patientGoals) rows.push(['Patient Education', 'Patient Goals', pe.patientGoals, '', '', '']);
    if (pe.impairmentBaseline) {
      rows.push(['Patient Education', 'Baseline Impairments', pe.impairmentBaseline, '', '', '']);
    }
    if (pe.homeErgonomicsNote) {
      rows.push(['Patient Education', 'Prevention & Ergonomics', pe.homeErgonomicsNote, '', '', '']);
    }
    PATIENT_EDUCATION_PILLARS.filter((p) => (pe.selectedPillars || []).includes(p.key)).forEach((p) => {
      rows.push(['Patient Education', p.title, p.body, '', '', '']);
    });
    if (pe.customEducationText) {
      rows.push(['Patient Education', 'Custom Instructions', pe.customEducationText, '', '', '']);
    }
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

function exportClinicalNotePdf(
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta,
  fileBase: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(35, 8, 78);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(`${clinic.brandName} — Clinical Note`, 14, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${clinic.address} | Helpline: ${clinic.phone}`, 14, 18);

  doc.setTextColor(23, 15, 38);
  autoTable(doc, {
    startY: 30,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [91, 33, 182] },
    body: [
      ['Patient Name', note.patientName, 'Patient Code', note.patientCode || 'OPD'],
      ['Visit Date', note.visitDate, 'Therapist', note.therapistName],
      ['Pain Score (NRS)', `${note.painScore} / 10`, 'Next Follow-Up', note.nextFollowUpDate || 'As advised'],
    ],
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 56;

  autoTable(doc, {
    startY: afterMetaY + 5,
    theme: 'grid',
    head: [['SOAP Assessment', 'Clinical Details']],
    headStyles: { fillColor: [35, 8, 78], fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.8, valign: 'top' },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' } },
    body: [
      ['S — Subjective', note.subjective || '—'],
      ['O — Objective', note.objective || '—'],
      ['A — Assessment', note.assessment || '—'],
      ['P — Plan', note.plan || '—'],
    ],
  });

  const afterSoapY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 110;

  if (note.romMeasurements.length > 0) {
    autoTable(doc, {
      startY: afterSoapY + 5,
      theme: 'striped',
      head: [['Joint', 'Motion', 'Measured / Target', 'Progress']],
      headStyles: { fillColor: [91, 33, 182], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2.4 },
      body: note.romMeasurements.map((r) => {
        const pct = r.targetDeg > 0 ? Math.min(100, Math.round((r.measuredDeg / r.targetDeg) * 100)) : 0;
        return [r.joint, r.motion, `${r.measuredDeg}° / ${r.targetDeg}°`, `${pct}%`];
      }),
    });
  }

  const afterRomY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? afterSoapY + 8;

  if (note.homeExercises.length > 0) {
    autoTable(doc, {
      startY: afterRomY + 6,
      theme: 'grid',
      head: [['#', 'Exercise (Body Part)', 'Domain / Chain', 'Dosage', 'Freq', 'Precaution']],
      headStyles: { fillColor: [16, 185, 129], fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 2.2, valign: 'top' },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 46 },
        2: { cellWidth: 30 },
        3: { cellWidth: 28 },
        4: { cellWidth: 22 },
      },
      body: note.homeExercises.map((ex, i) => [
        String(i + 1),
        ex.bodyPart ? `${ex.name}\n(${ex.bodyPart})` : ex.name,
        `${ex.category || 'General'}${ex.chainType && ex.chainType !== 'N/A' ? ` • ${ex.chainType}` : ''}`,
        `${ex.sets}×${ex.reps}${ex.holdSec > 0 ? ` (${ex.holdSec}s)` : ''}`,
        ex.frequency,
        ex.precaution || '—',
      ]),
    });
  }

  let cursorY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? afterRomY + 8;

  const funcList = note.functionalStatus || [];
  if (funcList.length > 0) {
    autoTable(doc, {
      startY: cursorY + 6,
      theme: 'grid',
      head: [['Scale', 'Region', 'Score', 'Severity', 'Clinical Interpretation']],
      headStyles: { fillColor: [35, 8, 78], fontSize: 8 },
      styles: { fontSize: 7.5, cellPadding: 2.2, valign: 'top' },
      body: funcList.map((fs) => [
        fs.scaleName,
        fs.bodyRegion,
        fs.displayText,
        fs.interpretationLabel,
        `${fs.interpretationText}${fs.notes ? `\n${fs.notes}` : ''}`,
      ]),
    });
    cursorY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 12;
  }

  if (note.patientEducation) {
    const pe = note.patientEducation;
    const peRows: string[][] = [];
    if (pe.rehabStage) peRows.push(['Rehabilitation Stage', pe.rehabStage]);
    if (pe.patientGoals) peRows.push(['Patient Goals', pe.patientGoals]);
    if (pe.impairmentBaseline) peRows.push(['Baseline Impairments & Restrictions', pe.impairmentBaseline]);
    if (pe.homeErgonomicsNote) peRows.push(['Prevention & Ergonomics', pe.homeErgonomicsNote]);
    PATIENT_EDUCATION_PILLARS.filter((p) => (pe.selectedPillars || []).includes(p.key)).forEach((p) => {
      peRows.push([p.title, p.body]);
    });
    if (pe.customEducationText) peRows.push(['Additional Instructions', pe.customEducationText]);
    if (peRows.length > 0) {
      autoTable(doc, {
        startY: cursorY + 6,
        theme: 'grid',
        head: [['Patient Education & General Exercise Guidelines', 'Details']],
        headStyles: { fillColor: [91, 33, 182], fontSize: 8 },
        styles: { fontSize: 7.4, cellPadding: 2.1, valign: 'top' },
        columnStyles: { 0: { cellWidth: 48, fontStyle: 'bold' } },
        body: peRows,
      });
    }
  }

  doc.save(`${fileBase}.pdf`);
}

export function exportClinicalNote(
  format: ClinicalNoteExportFormat,
  note: ClinicalNoteRecord,
  clinic: ClinicalExportClinicMeta
): void {
  const fileBase = `SOAP-HEP-${safeSlug(note.patientName)}-${note.visitDate || 'note'}`;

  if (format === 'pdf') {
    exportClinicalNotePdf(note, clinic, fileBase);
    return;
  }

  if (format === 'html') {
    const html = buildClinicalNoteHtml(note, clinic);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${fileBase}.html`);
    return;
  }

  if (format === 'doc') {
    const html = buildClinicalNoteHtml(note, clinic);
    triggerBlobDownload(
      new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' }),
      `${fileBase}.doc`
    );
    return;
  }

  if (format === 'xls') {
    const html = buildClinicalNoteHtml(note, clinic);
    triggerBlobDownload(
      new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' }),
      `${fileBase}.xls`
    );
    return;
  }

  if (format === 'csv') {
    const csv = buildClinicalNoteCsv(note, clinic);
    triggerBlobDownload(
      new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
      `${fileBase}.csv`
    );
    return;
  }

  if (format === 'txt') {
    const text = buildClinicalNotePlainText(note, clinic);
    triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${fileBase}.txt`);
    return;
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    clinic,
    clinicalNote: note,
  };
  triggerBlobDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
    `${fileBase}.json`
  );
}
