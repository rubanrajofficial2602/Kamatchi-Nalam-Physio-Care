import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { ClaimBillFormat, ClaimBillRecord } from '../types/clinicDesk';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n] || '';
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u ? `${TENS[t]} ${ONES[u]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rest > 0) parts.push(twoDigitWords(rest));
  return parts.join(' ');
}

export function integerToIndianWords(numInput: number): string {
  const num = Math.floor(Math.max(0, numInput));
  if (num === 0) return 'Zero';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const remainder = num % 1000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitWords(remainder));
  return parts.join(' ').trim();
}

export function amountInWords(amount: number, currencySymbol = '₹'): string {
  const rounded = Math.round((Number(amount) || 0) * 100) / 100;
  const whole = Math.floor(rounded);
  const paise = Math.round((rounded - whole) * 100);
  const unitName = currencySymbol === '₹' || currencySymbol.toUpperCase() === 'INR' ? 'Rupees' : 'Units';
  const subName = currencySymbol === '₹' || currencySymbol.toUpperCase() === 'INR' ? 'Paise' : 'Cents';
  const wholeStr = `${unitName} ${integerToIndianWords(whole)}`;
  if (paise > 0) {
    return `${wholeStr} and ${twoDigitWords(paise)} ${subName} Only`;
  }
  return `${wholeStr} Only`;
}

function pdfCurrency(currency: string, val: number): string {
  const num = Number(val) || 0;
  const label = currency === '₹' ? 'INR ' : `${currency} `;
  return `${label}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function moneyStr(currency: string, val: number): string {
  const num = Number(val) || 0;
  return `${currency}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildClaimBillWhatsAppText(
  claim: ClaimBillRecord,
  cms: ClinicCmsConfig,
  currency = '₹'
): string {
  const clinicName = cms.clinicProfile.brandName.en;
  const specialist = cms.clinicProfile.specialistName.en;
  const phone = cms.clinicProfile.phoneValue;
  const itemLines = claim.items
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.description}${it.dateLabel ? ` (${it.dateLabel})` : ''} — ${it.sessionsQty} x ${moneyStr(currency, it.unitRate)} = ${moneyStr(currency, it.amount)}`
    )
    .join('\n');

  const lines = [
    `*OFFICIAL TREATMENT CLAIM BILL*`,
    `*${clinicName}*`,
    specialist,
    `${cms.clinicProfile.locationValue.en} | Ph: ${phone}`,
    claim.clinicRegNumber ? `Clinic Reg. No.: ${claim.clinicRegNumber}` : '',
    `--------------------------------`,
    `*Claim Bill No.:* ${claim.claimNumber}`,
    `*Issue Date:* ${claim.issueDate}`,
    `*Claim Category:* ${claim.claimType}`,
    claim.sourceInvoiceNumbers ? `*Ref. Invoice(s):* ${claim.sourceInvoiceNumbers}` : '',
    `--------------------------------`,
    `*Patient Name:* ${claim.patientName} (${claim.patientCode})`,
    claim.patientPhone ? `*Phone:* ${claim.patientPhone}` : '',
    claim.referringDoctor ? `*Referred By:* ${claim.referringDoctor}` : '',
    claim.diagnosis ? `*Clinical Diagnosis:* ${claim.diagnosis}` : '',
    `*Treatment Period:* ${claim.treatmentFromDate} to ${claim.treatmentToDate} (${claim.totalSessions} Sessions)`,
    claim.insurerName ? `*Insurer / TPA:* ${claim.insurerName}` : '',
    claim.policyNumber ? `*Policy / Emp ID:* ${claim.policyNumber}${claim.employeeOrClaimId ? ` / ${claim.employeeOrClaimId}` : ''}` : '',
    `--------------------------------`,
    `*Treatment Breakdown:*`,
    itemLines || '1. Orthopedic Physiotherapy Treatment',
    `--------------------------------`,
    `*Gross Total:* ${moneyStr(currency, claim.grossTotal)}`,
    claim.discountAmount > 0 ? `*Discount:* -${moneyStr(currency, claim.discountAmount)}` : '',
    claim.taxAmount > 0 ? `*Tax:* ${moneyStr(currency, claim.taxAmount)}` : '',
    `*Net Claimable Total:* ${moneyStr(currency, claim.netClaimAmount)}`,
    `*Amount in Words:* ${amountInWords(claim.netClaimAmount, currency)}`,
    `*Amount Paid:* ${moneyStr(currency, claim.amountPaid)} (${claim.paymentMode}${claim.paymentReference ? ` · Ref: ${claim.paymentReference}` : ''})`,
    claim.balanceDue > 0 ? `*Balance Due:* ${moneyStr(currency, claim.balanceDue)}` : `*Payment Status:* Settled / Paid`,
    claim.preferredFormat === 'consolidated_clinical' && claim.clinicalSummaryNote
      ? `\n*Clinical Summary:* ${claim.clinicalSummaryNote}`
      : '',
    `--------------------------------`,
    claim.declarationNote,
    `Authorized Signatory: ${specialist}${claim.doctorRegNumber ? ` (${claim.doctorRegNumber})` : ''}`,
  ];

  return lines.filter(Boolean).join('\n');
}

export function buildClaimBillWhatsAppUrl(phone: string, text: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildClaimBillPdfDoc(
  claim: ClaimBillRecord,
  cms: ClinicCmsConfig,
  currency = '₹',
  formatOverride?: ClaimBillFormat
): jsPDF {
  const fmt = formatOverride || claim.preferredFormat || 'a4_official';
  const isA5 = fmt === 'a5_compact';
  const docPdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: isA5 ? 'a5' : 'a4',
  });

  const pageW = docPdf.internal.pageSize.getWidth();
  const margin = isA5 ? 24 : 34;
  const contentW = pageW - margin * 2;
  const headerH = isA5 ? 74 : 88;

  // Royal Violet Official Clinic Letterhead
  docPdf.setFillColor(35, 8, 78);
  docPdf.rect(0, 0, pageW, headerH, 'F');
  docPdf.setFillColor(91, 33, 182);
  docPdf.rect(0, headerH - 4, pageW, 4, 'F');

  docPdf.setTextColor(216, 180, 254);
  docPdf.setFontSize(isA5 ? 7 : 8.5);
  docPdf.text('OFFICIAL MEDICAL & INSURANCE REIMBURSEMENT CLAIM BILL', margin, isA5 ? 18 : 22);

  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(isA5 ? 13 : 17);
  docPdf.text(cms.clinicProfile.brandName.en, margin, isA5 ? 36 : 42);

  docPdf.setFontSize(isA5 ? 8 : 9.5);
  docPdf.setTextColor(237, 233, 254);
  docPdf.text(
    `${cms.clinicProfile.specialistName.en}${claim.doctorRegNumber ? ` · Reg: ${claim.doctorRegNumber}` : ''}`,
    margin,
    isA5 ? 50 : 58
  );
  docPdf.setFontSize(isA5 ? 7.5 : 8.5);
  docPdf.text(
    `${cms.clinicProfile.locationValue.en} · Ph: ${cms.clinicProfile.phoneValue}${
      claim.clinicRegNumber ? ` · Clinic Reg: ${claim.clinicRegNumber}` : ''
    }`,
    margin,
    isA5 ? 62 : 72
  );

  // Right badge
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(isA5 ? 8 : 9);
  docPdf.text(`Claim #: ${claim.claimNumber}`, pageW - margin, isA5 ? 28 : 34, { align: 'right' });
  docPdf.setFontSize(isA5 ? 7.5 : 8.5);
  docPdf.setTextColor(216, 180, 254);
  docPdf.text(`Issued: ${claim.issueDate}`, pageW - margin, isA5 ? 42 : 50, { align: 'right' });
  docPdf.text(claim.claimType, pageW - margin, isA5 ? 55 : 64, { align: 'right' });

  let y = headerH + (isA5 ? 12 : 16);

  // Patient & Claim Info Dual Box
  const boxH = isA5 ? 82 : 96;
  docPdf.setFillColor(250, 248, 255);
  docPdf.setDrawColor(213, 199, 242);
  docPdf.roundedRect(margin, y, contentW, boxH, 6, 6, 'FD');

  const midX = margin + contentW * 0.52;
  docPdf.line(midX, y + 8, midX, y + boxH - 8);

  docPdf.setTextColor(91, 33, 182);
  docPdf.setFontSize(isA5 ? 7 : 8);
  docPdf.text('PATIENT & CLINICAL DETAILS', margin + 10, y + 14);
  docPdf.text('INSURANCE / TREATMENT PERIOD', midX + 10, y + 14);

  docPdf.setTextColor(23, 15, 38);
  docPdf.setFontSize(isA5 ? 8 : 9.5);
  const ageGender = [
    claim.patientAge ? `${claim.patientAge} Yrs` : '',
    claim.patientGender || '',
  ]
    .filter(Boolean)
    .join(' / ');
  docPdf.text(
    `${claim.patientName} (${claim.patientCode})${ageGender ? ` · ${ageGender}` : ''}`,
    margin + 10,
    y + (isA5 ? 27 : 30)
  );
  docPdf.setFontSize(isA5 ? 7.5 : 8.5);
  docPdf.setTextColor(77, 63, 104);
  docPdf.text(
    `Phone: ${claim.patientPhone || '—'}${claim.referringDoctor ? ` · Ref: ${claim.referringDoctor}` : ''}`,
    margin + 10,
    y + (isA5 ? 40 : 45)
  );
  const diagLines = docPdf.splitTextToSize(
    `Diagnosis: ${claim.diagnosis || 'Orthopedic Physiotherapy Rehabilitation'}`,
    contentW * 0.48
  );
  docPdf.text(diagLines.slice(0, 2), margin + 10, y + (isA5 ? 52 : 60));
  if (claim.patientAddress) {
    const addrLines = docPdf.splitTextToSize(`Addr: ${claim.patientAddress}`, contentW * 0.48);
    docPdf.text(addrLines.slice(0, 1), margin + 10, y + (isA5 ? 72 : 84));
  }

  // Right Box
  docPdf.setTextColor(23, 15, 38);
  docPdf.setFontSize(isA5 ? 8 : 9);
  docPdf.text(
    `Insurer / TPA: ${claim.insurerName || 'Self / Direct Reimbursement'}`,
    midX + 10,
    y + (isA5 ? 27 : 30)
  );
  docPdf.setFontSize(isA5 ? 7.5 : 8.5);
  docPdf.setTextColor(77, 63, 104);
  docPdf.text(
    `Policy / Emp ID: ${claim.policyNumber || '—'}${claim.employeeOrClaimId ? ` / ${claim.employeeOrClaimId}` : ''}`,
    midX + 10,
    y + (isA5 ? 40 : 45)
  );
  docPdf.text(
    `Period: ${claim.treatmentFromDate} to ${claim.treatmentToDate} (${claim.totalSessions} Sessions)`,
    midX + 10,
    y + (isA5 ? 53 : 60)
  );
  if (claim.sourceInvoiceNumbers) {
    docPdf.text(
      `Ref Invoice(s): ${claim.sourceInvoiceNumbers}`,
      midX + 10,
      y + (isA5 ? 66 : 75)
    );
  }

  y += boxH + (isA5 ? 10 : 14);

  autoTable(docPdf, {
    startY: y,
    head: [['#', 'Date / Period', 'Treatment / Modality Description', 'Sessions', 'Rate', 'Amount']],
    body: claim.items.map((it, idx) => [
      String(idx + 1),
      it.dateLabel || claim.issueDate,
      it.description,
      String(it.sessionsQty),
      pdfCurrency(currency, it.unitRate),
      pdfCurrency(currency, it.amount),
    ]),
    styles: {
      fontSize: isA5 ? 7.5 : 8.5,
      cellPadding: isA5 ? 4 : 5,
      textColor: [23, 15, 38],
    },
    headStyles: { fillColor: [91, 33, 182], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 248, 255] },
    columnStyles: {
      0: { cellWidth: isA5 ? 20 : 26, halign: 'center' },
      1: { cellWidth: isA5 ? 60 : 80 },
      3: { cellWidth: isA5 ? 42 : 52, halign: 'center' },
      4: { cellWidth: isA5 ? 56 : 72, halign: 'right' },
      5: { cellWidth: isA5 ? 60 : 78, halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: margin, right: margin },
  });

  const tableEndY =
    ((docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 90) +
    (isA5 ? 10 : 14);
  y = tableEndY;

  // Totals & Payment Box
  const summaryH = isA5 ? 66 : 78;
  docPdf.setFillColor(250, 248, 255);
  docPdf.setDrawColor(213, 199, 242);
  docPdf.roundedRect(margin, y, contentW, summaryH, 6, 6, 'FD');

  docPdf.setTextColor(77, 63, 104);
  docPdf.setFontSize(isA5 ? 7.5 : 8.5);
  const wordsText = docPdf.splitTextToSize(
    `Amount in Words: ${amountInWords(claim.netClaimAmount, currency)}`,
    contentW * 0.56
  );
  docPdf.text(wordsText.slice(0, 2), margin + 10, y + 16);
  docPdf.text(
    `Payment Mode: ${claim.paymentMode}${claim.paymentReference ? ` (Ref: ${claim.paymentReference})` : ''}`,
    margin + 10,
    y + (isA5 ? 42 : 48)
  );
  docPdf.setTextColor(claim.balanceDue > 0 ? 185 : 4, claim.balanceDue > 0 ? 28 : 120, claim.balanceDue > 0 ? 28 : 87);
  docPdf.text(
    claim.balanceDue > 0
      ? `Status: Partial Payment (Due: ${pdfCurrency(currency, claim.balanceDue)})`
      : 'Status: Full Payment Received / Claim Ready',
    margin + 10,
    y + (isA5 ? 55 : 64)
  );

  const rx = pageW - margin - 10;
  docPdf.setTextColor(77, 63, 104);
  docPdf.text(`Gross Total: ${pdfCurrency(currency, claim.grossTotal)}`, rx, y + 15, { align: 'right' });
  if (claim.discountAmount > 0) {
    docPdf.text(`Discount: -${pdfCurrency(currency, claim.discountAmount)}`, rx, y + 27, { align: 'right' });
  }
  if (claim.taxAmount > 0) {
    docPdf.text(`Tax: ${pdfCurrency(currency, claim.taxAmount)}`, rx, y + 39, { align: 'right' });
  }
  docPdf.setTextColor(35, 8, 78);
  docPdf.setFontSize(isA5 ? 9.5 : 11);
  docPdf.text(`Net Claim Total: ${pdfCurrency(currency, claim.netClaimAmount)}`, rx, y + (isA5 ? 44 : 52), {
    align: 'right',
  });
  docPdf.setFontSize(isA5 ? 8 : 9);
  docPdf.setTextColor(4, 120, 87);
  docPdf.text(`Amount Paid: ${pdfCurrency(currency, claim.amountPaid)}`, rx, y + (isA5 ? 57 : 66), {
    align: 'right',
  });

  y += summaryH + (isA5 ? 10 : 14);

  if (fmt === 'consolidated_clinical' && claim.clinicalSummaryNote) {
    const noteLines = docPdf.splitTextToSize(claim.clinicalSummaryNote, contentW - 20);
    const noteH = Math.max(40, noteLines.length * 11 + 22);
    docPdf.setFillColor(243, 238, 252);
    docPdf.roundedRect(margin, y, contentW, noteH, 5, 5, 'F');
    docPdf.setTextColor(35, 8, 78);
    docPdf.setFontSize(8);
    docPdf.text('CLINICAL RECOVERY & FUNCTIONAL SUMMARY:', margin + 10, y + 13);
    docPdf.setTextColor(77, 63, 104);
    docPdf.text(noteLines, margin + 10, y + 25);
    y += noteH + 10;
  }

  // Certification Declaration & Signature / Stamp
  const declLines = docPdf.splitTextToSize(`Declaration: ${claim.declarationNote}`, contentW);
  docPdf.setFontSize(isA5 ? 7 : 8);
  docPdf.setTextColor(77, 63, 104);
  docPdf.text(declLines, margin, y + 8);
  y += declLines.length * (isA5 ? 9 : 11) + (isA5 ? 14 : 22);

  // Stamp & Signature Line
  docPdf.setDrawColor(196, 181, 253);
  docPdf.setLineDashPattern([3, 3], 0);
  docPdf.roundedRect(margin, y, isA5 ? 120 : 150, isA5 ? 40 : 48, 4, 4, 'S');
  docPdf.setLineDashPattern([], 0);
  docPdf.setFontSize(7.5);
  docPdf.text('OFFICIAL CLINIC SEAL / STAMP', margin + (isA5 ? 60 : 75), y + (isA5 ? 23 : 27), {
    align: 'center',
  });

  docPdf.setDrawColor(35, 8, 78);
  docPdf.line(pageW - margin - 170, y + (isA5 ? 24 : 30), pageW - margin, y + (isA5 ? 24 : 30));
  docPdf.setTextColor(35, 8, 78);
  docPdf.setFontSize(isA5 ? 8 : 9);
  docPdf.text(cms.clinicProfile.specialistName.en, pageW - margin, y + (isA5 ? 35 : 42), {
    align: 'right',
  });
  docPdf.setFontSize(7.5);
  docPdf.setTextColor(77, 63, 104);
  docPdf.text(
    `Authorized Signatory${claim.doctorRegNumber ? ` · Reg: ${claim.doctorRegNumber}` : ''}`,
    pageW - margin,
    y + (isA5 ? 45 : 53),
    { align: 'right' }
  );

  return docPdf;
}

export function downloadClaimBillPdf(
  claim: ClaimBillRecord,
  cms: ClinicCmsConfig,
  currency = '₹',
  formatOverride?: ClaimBillFormat
): void {
  const docPdf = buildClaimBillPdfDoc(claim, cms, currency, formatOverride);
  docPdf.save(`kamatchi-nalam-claim-bill-${claim.claimNumber}.pdf`);
}

export function downloadClaimBillPng(
  claim: ClaimBillRecord,
  cms: ClinicCmsConfig,
  currency = '₹'
): void {
  const width = 1120;
  const rowCount = Math.max(1, claim.items.length);
  const height = 1040 + rowCount * 46 + (claim.clinicalSummaryNote ? 110 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = '#23084E';
  ctx.fillRect(0, 0, width, 164);
  ctx.fillStyle = '#5B21B6';
  ctx.fillRect(0, 158, width, 6);

  ctx.fillStyle = '#DDD6FE';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('OFFICIAL TREATMENT CLAIM BILL', 48, 42);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(cms.clinicProfile.brandName.en, 48, 82);

  ctx.fillStyle = '#EDE9FE';
  ctx.font = '18px sans-serif';
  ctx.fillText(
    `${cms.clinicProfile.specialistName.en}${claim.doctorRegNumber ? ` · Reg: ${claim.doctorRegNumber}` : ''}`,
    48,
    112
  );
  ctx.font = '15px sans-serif';
  ctx.fillText(
    `${cms.clinicProfile.locationValue.en} · ${cms.clinicProfile.phoneValue}${
      claim.clinicRegNumber ? ` · Clinic Reg: ${claim.clinicRegNumber}` : ''
    }`,
    48,
    140
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(claim.claimNumber, width - 48, 66);
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Issue Date: ${claim.issueDate}`, width - 48, 98);
  ctx.fillText(claim.claimType, width - 48, 126);
  ctx.textAlign = 'left';

  // Info Card
  let y = 196;
  ctx.fillStyle = '#FAF8FF';
  ctx.strokeStyle = '#D5C7F2';
  ctx.lineWidth = 2;
  ctx.fillRect(48, y, width - 96, 176);
  ctx.strokeRect(48, y, width - 96, 176);

  ctx.fillStyle = '#5B21B6';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('PATIENT & DIAGNOSIS', 72, y + 32);
  ctx.fillText('INSURER / TREATMENT PERIOD', 580, y + 32);

  ctx.fillStyle = '#170F26';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`${claim.patientName} (${claim.patientCode})`, 72, y + 62);
  ctx.fillStyle = '#4D3F68';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Phone: ${claim.patientPhone || '—'} · Ref: ${claim.referringDoctor || 'Direct'}`, 72, y + 92);
  ctx.fillText(`Diagnosis: ${(claim.diagnosis || 'Orthopedic Physiotherapy').slice(0, 48)}`, 72, y + 122);
  ctx.fillText(`Address: ${(claim.patientAddress || '—').slice(0, 48)}`, 72, y + 150);

  ctx.fillStyle = '#170F26';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`Insurer / TPA: ${claim.insurerName || 'Self / Direct Reimbursement'}`, 580, y + 62);
  ctx.fillStyle = '#4D3F68';
  ctx.font = '16px sans-serif';
  ctx.fillText(
    `Policy / ID: ${claim.policyNumber || '—'}${claim.employeeOrClaimId ? ` / ${claim.employeeOrClaimId}` : ''}`,
    580,
    y + 92
  );
  ctx.fillText(`Period: ${claim.treatmentFromDate} to ${claim.treatmentToDate}`, 580, y + 122);
  ctx.fillText(`Sessions: ${claim.totalSessions} · Ref Inv: ${claim.sourceInvoiceNumbers || '—'}`, 580, y + 150);

  // Table
  y += 208;
  ctx.fillStyle = '#5B21B6';
  ctx.fillRect(48, y, width - 96, 44);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('#', 64, y + 28);
  ctx.fillText('Date', 110, y + 28);
  ctx.fillText('Treatment / Modality Description', 260, y + 28);
  ctx.fillText('Qty', 760, y + 28);
  ctx.fillText('Rate', 850, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', width - 64, y + 28);
  ctx.textAlign = 'left';

  y += 44;
  claim.items.forEach((it, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#FAF8FF';
    ctx.fillRect(48, y, width - 96, 44);
    ctx.strokeStyle = '#EDE9FE';
    ctx.lineWidth = 1;
    ctx.strokeRect(48, y, width - 96, 44);

    ctx.fillStyle = '#170F26';
    ctx.font = '15px sans-serif';
    ctx.fillText(String(idx + 1), 64, y + 28);
    ctx.fillText((it.dateLabel || claim.issueDate).slice(0, 14), 110, y + 28);
    ctx.fillText(it.description.slice(0, 44), 260, y + 28);
    ctx.fillText(String(it.sessionsQty), 765, y + 28);
    ctx.fillText(moneyStr(currency, it.unitRate), 845, y + 28);
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(moneyStr(currency, it.amount), width - 64, y + 28);
    ctx.textAlign = 'left';
    y += 44;
  });

  // Totals
  y += 28;
  ctx.fillStyle = '#23084E';
  ctx.fillRect(48, y, width - 96, 134);
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Amount in Words: ${amountInWords(claim.netClaimAmount, currency)}`, 72, y + 40);
  ctx.fillText(
    `Payment Mode: ${claim.paymentMode}${claim.paymentReference ? ` (Ref: ${claim.paymentReference})` : ''}`,
    72,
    y + 74
  );
  ctx.fillStyle = '#6EE7B7';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(
    `Paid: ${moneyStr(currency, claim.amountPaid)} · Balance Due: ${moneyStr(currency, claim.balanceDue)}`,
    72,
    y + 108
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Gross: ${moneyStr(currency, claim.grossTotal)}`, width - 72, y + 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(`Net Claim: ${moneyStr(currency, claim.netClaimAmount)}`, width - 72, y + 92);
  ctx.textAlign = 'left';

  y += 168;
  if (claim.clinicalSummaryNote) {
    ctx.fillStyle = '#4D3F68';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('Clinical Summary:', 48, y);
    ctx.font = '15px sans-serif';
    ctx.fillText(claim.clinicalSummaryNote.slice(0, 110), 48, y + 26);
    y += 66;
  }

  ctx.fillStyle = '#4D3F68';
  ctx.font = '14px sans-serif';
  ctx.fillText(claim.declarationNote.slice(0, 115), 48, y);
  ctx.fillText(claim.declarationNote.slice(115, 230), 48, y + 22);

  y += 84;
  ctx.strokeStyle = '#C4B5FD';
  ctx.strokeRect(48, y - 36, 260, 74);
  ctx.fillStyle = '#4D3F68';
  ctx.font = '13px sans-serif';
  ctx.fillText('CLINIC SEAL / STAMP', 112, y + 6);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#23084E';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(cms.clinicProfile.specialistName.en, width - 48, y);
  ctx.fillStyle = '#4D3F68';
  ctx.font = '14px sans-serif';
  ctx.fillText(
    `Authorized Signatory${claim.doctorRegNumber ? ` · Reg: ${claim.doctorRegNumber}` : ''}`,
    width - 48,
    y + 24
  );

  const link = document.createElement('a');
  link.download = `kamatchi-nalam-claim-bill-${claim.claimNumber}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadClaimBillWordDoc(
  claim: ClaimBillRecord,
  cms: ClinicCmsConfig,
  currency = '₹'
): void {
  const rowsHtml = claim.items
    .map(
      (it, idx) => `
      <tr>
        <td style="border:1px solid #d5c7f2;padding:6px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #d5c7f2;padding:6px;">${escapeHtml(it.dateLabel || claim.issueDate)}</td>
        <td style="border:1px solid #d5c7f2;padding:6px;">${escapeHtml(it.description)}</td>
        <td style="border:1px solid #d5c7f2;padding:6px;text-align:center;">${it.sessionsQty}</td>
        <td style="border:1px solid #d5c7f2;padding:6px;text-align:right;">${escapeHtml(moneyStr(currency, it.unitRate))}</td>
        <td style="border:1px solid #d5c7f2;padding:6px;text-align:right;font-weight:bold;">${escapeHtml(moneyStr(currency, it.amount))}</td>
      </tr>`
    )
    .join('');

  const html = `
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
  <head><meta charset="utf-8"><title>Claim Bill ${escapeHtml(claim.claimNumber)}</title></head>
  <body style="font-family:Arial,sans-serif;color:#170f26;margin:24px;">
    <div style="background:#23084E;color:#ffffff;padding:16px 20px;border-bottom:4px solid #5B21B6;">
      <div style="font-size:11px;letter-spacing:1px;color:#DDD6FE;">OFFICIAL MEDICAL &amp; INSURANCE REIMBURSEMENT CLAIM BILL</div>
      <h1 style="margin:4px 0;font-size:20px;">${escapeHtml(cms.clinicProfile.brandName.en)}</h1>
      <div style="font-size:12px;">${escapeHtml(cms.clinicProfile.specialistName.en)} ${claim.doctorRegNumber ? `· Reg: ${escapeHtml(claim.doctorRegNumber)}` : ''}</div>
      <div style="font-size:11px;color:#EDE9FE;">${escapeHtml(cms.clinicProfile.locationValue.en)} · ${escapeHtml(cms.clinicProfile.phoneValue)} ${claim.clinicRegNumber ? `· Clinic Reg: ${escapeHtml(claim.clinicRegNumber)}` : ''}</div>
    </div>

    <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:12px;">
      <tr>
        <td style="width:50%;border:1px solid #d5c7f2;padding:10px;vertical-align:top;background:#faf8ff;">
          <strong style="color:#5B21B6;">PATIENT &amp; CLINICAL DETAILS</strong><br/>
          <strong>${escapeHtml(claim.patientName)}</strong> (${escapeHtml(claim.patientCode)})<br/>
          Phone: ${escapeHtml(claim.patientPhone || '—')}<br/>
          Referred By: ${escapeHtml(claim.referringDoctor || 'Direct')}<br/>
          Diagnosis: ${escapeHtml(claim.diagnosis || 'Orthopedic Physiotherapy')}<br/>
          Address: ${escapeHtml(claim.patientAddress || '—')}
        </td>
        <td style="width:50%;border:1px solid #d5c7f2;padding:10px;vertical-align:top;background:#faf8ff;">
          <strong style="color:#5B21B6;">CLAIM &amp; TREATMENT DETAILS</strong><br/>
          Claim Bill No.: <strong>${escapeHtml(claim.claimNumber)}</strong><br/>
          Issue Date: ${escapeHtml(claim.issueDate)}<br/>
          Claim Type: ${escapeHtml(claim.claimType)}<br/>
          Insurer / TPA: ${escapeHtml(claim.insurerName || 'Self / Employer')}<br/>
          Policy / Emp ID: ${escapeHtml(claim.policyNumber || '—')} ${claim.employeeOrClaimId ? `/ ${escapeHtml(claim.employeeOrClaimId)}` : ''}<br/>
          Period: ${escapeHtml(claim.treatmentFromDate)} to ${escapeHtml(claim.treatmentToDate)} (${claim.totalSessions} Sessions)
        </td>
      </tr>
    </table>

    <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:12px;">
      <thead>
        <tr style="background:#5B21B6;color:#ffffff;">
          <th style="border:1px solid #5B21B6;padding:6px;">#</th>
          <th style="border:1px solid #5B21B6;padding:6px;text-align:left;">Date / Period</th>
          <th style="border:1px solid #5B21B6;padding:6px;text-align:left;">Treatment / Modality Description</th>
          <th style="border:1px solid #5B21B6;padding:6px;">Sessions</th>
          <th style="border:1px solid #5B21B6;padding:6px;text-align:right;">Rate</th>
          <th style="border:1px solid #5B21B6;padding:6px;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:12px;background:#faf8ff;">
      <tr>
        <td style="border:1px solid #d5c7f2;padding:10px;width:60%;vertical-align:top;">
          <strong>Amount in Words:</strong> ${escapeHtml(amountInWords(claim.netClaimAmount, currency))}<br/>
          <strong>Payment Mode:</strong> ${escapeHtml(claim.paymentMode)} ${claim.paymentReference ? `(Ref: ${escapeHtml(claim.paymentReference)})` : ''}<br/>
          <strong>Amount Paid:</strong> ${escapeHtml(moneyStr(currency, claim.amountPaid))} · <strong>Balance Due:</strong> ${escapeHtml(moneyStr(currency, claim.balanceDue))}
        </td>
        <td style="border:1px solid #d5c7f2;padding:10px;width:40%;text-align:right;vertical-align:top;">
          Gross Total: ${escapeHtml(moneyStr(currency, claim.grossTotal))}<br/>
          ${claim.discountAmount > 0 ? `Discount: -${escapeHtml(moneyStr(currency, claim.discountAmount))}<br/>` : ''}
          ${claim.taxAmount > 0 ? `Tax: ${escapeHtml(moneyStr(currency, claim.taxAmount))}<br/>` : ''}
          <strong style="font-size:14px;color:#23084E;">Net Claim Total: ${escapeHtml(moneyStr(currency, claim.netClaimAmount))}</strong>
        </td>
      </tr>
    </table>

    ${
      claim.clinicalSummaryNote
        ? `<p style="font-size:12px;margin-top:12px;padding:10px;background:#f3eefc;border:1px solid #d5c7f2;"><strong>Clinical Summary:</strong> ${escapeHtml(claim.clinicalSummaryNote)}</p>`
        : ''
    }

    <p style="font-size:11px;color:#4D3F68;margin-top:14px;"><strong>Declaration:</strong> ${escapeHtml(claim.declarationNote)}</p>

    <table style="width:100%;margin-top:28px;font-size:12px;">
      <tr>
        <td style="width:45%;border:1px dashed #c4b5fd;padding:16px;text-align:center;color:#4D3F68;">Official Clinic Seal / Stamp</td>
        <td style="width:10%;"></td>
        <td style="width:45%;text-align:right;vertical-align:bottom;">
          <div style="border-top:1px solid #23084E;padding-top:6px;">
            <strong>${escapeHtml(cms.clinicProfile.specialistName.en)}</strong><br/>
            <span style="font-size:11px;color:#4D3F68;">Authorized Signatory ${claim.doctorRegNumber ? `· Reg: ${escapeHtml(claim.doctorRegNumber)}` : ''}</span>
          </div>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kamatchi-nalam-claim-bill-${claim.claimNumber}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadClaimBillCsv(claim: ClaimBillRecord): void {
  const headers = [
    'Claim Number',
    'Issue Date',
    'Claim Type',
    'Patient Code',
    'Patient Name',
    'Phone',
    'Diagnosis',
    'Insurer / TPA',
    'Policy Number',
    'Treatment From',
    'Treatment To',
    'Line Date',
    'Treatment / Modality',
    'Sessions',
    'Unit Rate',
    'Line Amount',
    'Net Claim Total',
    'Amount Paid',
    'Payment Mode',
    'Reference',
  ];
  const rows = claim.items.map((it) => [
    claim.claimNumber,
    claim.issueDate,
    claim.claimType,
    claim.patientCode,
    claim.patientName,
    claim.patientPhone,
    claim.diagnosis,
    claim.insurerName,
    claim.policyNumber,
    claim.treatmentFromDate,
    claim.treatmentToDate,
    it.dateLabel || claim.issueDate,
    it.description,
    it.sessionsQty,
    it.unitRate,
    it.amount,
    claim.netClaimAmount,
    claim.amountPaid,
    claim.paymentMode,
    claim.paymentReference,
  ]);
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kamatchi-nalam-claim-bill-${claim.claimNumber}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadClaimBillJson(claim: ClaimBillRecord): void {
  const blob = new Blob([JSON.stringify(claim, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kamatchi-nalam-claim-bill-${claim.claimNumber}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
