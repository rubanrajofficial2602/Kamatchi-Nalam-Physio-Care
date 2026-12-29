import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { CLINIC_IMAGES } from '../data/clinicData';

export interface AppointmentPassData {
  bookingCode: string;
  patientName: string;
  patientPhone?: string;
  serviceTitle: string;
  appointmentDate: string;
  timeSlot: string;
  painScore?: number;
  isPostFracture?: boolean;
  status?: string;
  brandName: string;
  specialistName: string;
  clinicAddress: string;
  clinicPhone: string;
  logoUrl?: string;
}

export interface ParsedPassVerification {
  bookingCode: string;
  appointmentDate: string;
  timeSlot: string;
  patientName: string;
  serviceTitle: string;
  isPostFracture: boolean;
  signature: string;
  validSignature: boolean;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function computePassSignature(
  bookingCode: string,
  appointmentDate: string,
  timeSlot: string
): string {
  const normalized = `${bookingCode.trim().toUpperCase()}|${appointmentDate.trim()}|${timeSlot.trim()}|KN-CLINIC-PASS`;
  return `KNV-${fnv1aHex(normalized)}`;
}

export function buildPassVerificationUrl(pass: AppointmentPassData): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://kamatchinalamphysio.clinic';
  const sig = computePassSignature(
    pass.bookingCode,
    pass.appointmentDate,
    pass.timeSlot
  );
  const params = new URLSearchParams({
    verify: pass.bookingCode,
    d: pass.appointmentDate,
    t: pass.timeSlot,
    p: pass.patientName.slice(0, 60),
    s: pass.serviceTitle.slice(0, 80),
    pf: pass.isPostFracture ? '1' : '0',
    sig,
  });
  return `${origin}/?${params.toString()}`;
}

export function parsePassVerificationFromUrl(
  search: string
): ParsedPassVerification | null {
  const params = new URLSearchParams(search);
  const bookingCode = params.get('verify')?.trim() || '';
  if (!bookingCode) return null;

  const appointmentDate = params.get('d')?.trim() || '';
  const timeSlot = params.get('t')?.trim() || '';
  const patientName = params.get('p')?.trim() || 'Patient';
  const serviceTitle = params.get('s')?.trim() || 'Orthopedic Consultation';
  const isPostFracture = params.get('pf') === '1';
  const signature = params.get('sig')?.trim() || '';
  const expectedSig = computePassSignature(
    bookingCode,
    appointmentDate,
    timeSlot
  );
  const validSignature =
    /^KN-\d{4}-[A-Z0-9]{4,8}$/.test(bookingCode) &&
    Boolean(appointmentDate) &&
    Boolean(timeSlot) &&
    signature === expectedSig;

  return {
    bookingCode,
    appointmentDate,
    timeSlot,
    patientName,
    serviceTitle,
    isPostFracture,
    signature,
    validSignature,
  };
}

export async function generatePassQrDataUrl(
  pass: AppointmentPassData
): Promise<string> {
  const verifyUrl = buildPassVerificationUrl(pass);
  return QRCode.toDataURL(verifyUrl, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#23084E',
      light: '#FFFFFF',
    },
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadAppointmentPassPng(
  pass: AppointmentPassData
): Promise<void> {
  const width = 1200;
  const height = 1560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Outer backdrop
  ctx.fillStyle = '#FAF8FF';
  ctx.fillRect(0, 0, width, height);

  // Main Pass Card
  const pad = 56;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  ctx.save();
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#E5DDF5';
  ctx.stroke();
  ctx.clip();

  // Header Band (Royal Violet gradient)
  const headerH = 260;
  const grad = ctx.createLinearGradient(pad, pad, pad + cardW, pad + headerH);
  grad.addColorStop(0, '#23084E');
  grad.addColorStop(1, '#5B21B6');
  ctx.fillStyle = grad;
  ctx.fillRect(pad, pad, cardW, headerH);

  // Clinic Logo Emblem
  const logoImg = await loadImageSafe(pass.logoUrl || CLINIC_IMAGES.logo);
  const logoCx = pad + 110;
  const logoCy = pad + headerH / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(logoCx, logoCy, 58, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, logoCx - 54, logoCy - 54, 108, 108);
  }
  ctx.restore();

  // Header Titles
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('DIGITAL APPOINTMENT PASS · QR VERIFIED', pad + 195, pad + 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(pass.brandName, pad + 195, pad + 150);

  ctx.fillStyle = '#EDE9FE';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(pass.specialistName, pad + 195, pad + 194);

  // Booking Reference Banner
  let y = pad + headerH + 56;
  drawRoundedRect(ctx, pad + 56, y, cardW - 112, 130, 22);
  ctx.fillStyle = '#F3EEFC';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E5DDF5';
  ctx.stroke();

  ctx.fillStyle = '#5B21B6';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('BOOKING REFERENCE CODE', pad + 92, y + 48);

  ctx.fillStyle = '#23084E';
  ctx.font = '700 46px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(pass.bookingCode, pad + 92, y + 100);

  const sig = computePassSignature(
    pass.bookingCode,
    pass.appointmentDate,
    pass.timeSlot
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#4D3F68';
  ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(sig, pad + cardW - 92, y + 66);
  ctx.fillStyle = '#5B21B6';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    (pass.status || 'Confirmed').toUpperCase(),
    pad + cardW - 92,
    y + 100
  );
  ctx.textAlign = 'left';

  // Appointment Metadata Grid
  y += 176;
  const col1X = pad + 56;
  const col2X = pad + cardW / 2 + 20;

  const drawField = (label: string, val: string, fx: number, fy: number, mono = false) => {
    ctx.fillStyle = '#4D3F68';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, fx, fy);
    ctx.fillStyle = '#170F26';
    ctx.font = mono
      ? '700 30px ui-monospace, SFMono-Regular, monospace'
      : '700 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(val, fx, fy + 40);
  };

  drawField('PATIENT NAME', pass.patientName, col1X, y);
  drawField(
    'CLINIC DATE & TIME',
    `${pass.appointmentDate} · ${pass.timeSlot}`,
    col2X,
    y,
    true
  );

  y += 110;
  drawField('ORTHOPEDIC SPECIALTY', pass.serviceTitle, col1X, y);
  if (pass.patientPhone) {
    drawField('CONTACT MOBILE', pass.patientPhone, col2X, y, true);
  }

  y += 110;
  const triageText = [
    pass.painScore ? `Pain Intensity: ${pass.painScore}/10` : null,
    pass.isPostFracture ? 'Post-Fracture Bone Rehab Protocol' : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  if (triageText) {
    ctx.fillStyle = '#5B21B6';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(triageText, col1X, y);
    y += 46;
  }

  // Perforated Ticket Divider
  y += 26;
  ctx.save();
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = '#D5C7F2';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pad + 44, y);
  ctx.lineTo(pad + cardW - 44, y);
  ctx.stroke();
  ctx.restore();

  // QR Verification Box
  y += 56;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, buildPassVerificationUrl(pass), {
    width: 340,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#23084E', light: '#FFFFFF' },
  });

  drawRoundedRect(ctx, col1X, y, 360, 360, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5B21B6';
  ctx.stroke();
  ctx.drawImage(qrCanvas, col1X + 10, y + 10, 340, 340);

  // Verification Instructions Right of QR
  const infoX = col1X + 404;
  const infoMaxW = pad + cardW - 56 - infoX;

  ctx.fillStyle = '#23084E';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('Front-Desk QR Verification', infoX, y + 48);

  ctx.fillStyle = '#4D3F68';
  ctx.font = '400 24px system-ui, -apple-system, sans-serif';
  let nextInfoY = wrapCanvasText(
    ctx,
    'Show this digital pass at the Kamatchi Nalam reception desk for instant check-in verification. Please arrive 10 minutes early with recent X-rays or orthopedic notes.',
    infoX,
    y + 100,
    infoMaxW,
    34
  );

  nextInfoY += 24;
  ctx.fillStyle = '#23084E';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  nextInfoY = wrapCanvasText(
    ctx,
    `Address: ${pass.clinicAddress}`,
    infoX,
    nextInfoY,
    infoMaxW,
    30
  );

  nextInfoY += 12;
  ctx.fillStyle = '#5B21B6';
  ctx.font = '700 24px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`Helpline: ${pass.clinicPhone}`, infoX, nextInfoY);

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `Kamatchi-Nalam-Pass-${pass.bookingCode}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function parseSlotHourMinute(timeSlot: string): { hours: number; minutes: number } {
  const match = timeSlot.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return { hours: 9, minutes: 0 };
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return { hours, minutes };
}

function formatIcsLocalDateTime(dateIso: string, hours: number, minutes: number): string {
  const cleanDate = dateIso.replace(/-/g, '');
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return `${cleanDate}T${hh}${mm}00`;
}

export function downloadAppointmentIcs(pass: AppointmentPassData): void {
  const { hours, minutes } = parseSlotHourMinute(pass.timeSlot);
  const startTotal = hours * 60 + minutes;
  const endTotal = startTotal + 45;
  const endHours = Math.floor(endTotal / 60) % 24;
  const endMinutes = endTotal % 60;

  const dtStart = formatIcsLocalDateTime(pass.appointmentDate, hours, minutes);
  const dtEnd = formatIcsLocalDateTime(pass.appointmentDate, endHours, endMinutes);
  const dtStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kamatchi Nalam Physio Care//Appointment Pass//EN',
    'BEGIN:VEVENT',
    `UID:${pass.bookingCode}@kamatchinalamphysio`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`${pass.serviceTitle} — ${pass.brandName}`)}`,
    `LOCATION:${escapeIcs(pass.clinicAddress)}`,
    `DESCRIPTION:${escapeIcs(
      `Booking Code: ${pass.bookingCode}\nPatient: ${pass.patientName}\nSpecialist: ${pass.specialistName}\nHelpline: ${pass.clinicPhone}\nPlease arrive 10 minutes early with recent X-rays or reports.`
    )}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Kamatchi-Nalam-${pass.bookingCode}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatWhatsAppNumber(phone?: string): string {
  const digits = String(phone || '').replace(/\D+/g, '').replace(/^0+/, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppConfirmationMessage(pass: AppointmentPassData): string {
  const signature = computePassSignature(
    pass.bookingCode,
    pass.appointmentDate,
    pass.timeSlot
  );
  const verifyUrl = buildPassVerificationUrl(pass);
  const statusLine =
    (pass.status || 'confirmed').toLowerCase() === 'confirmed'
      ? 'APPOINTMENT CONFIRMED TICKET'
      : 'APPOINTMENT BOOKING TICKET';

  return [
    `*${statusLine}*`,
    `*${pass.brandName}*`,
    `Specialist: ${pass.specialistName}`,
    ``,
    `Dear *${pass.patientName}*, your physiotherapy appointment is confirmed.`,
    ``,
    `*Booking Code:* ${pass.bookingCode}`,
    `*Verification ID:* ${signature}`,
    `*Date:* ${pass.appointmentDate}`,
    `*Time Slot:* ${pass.timeSlot}`,
    `*Treatment:* ${pass.serviceTitle}`,
    pass.isPostFracture ? `*Protocol:* Post-Fracture Bone Rehabilitation` : null,
    ``,
    `*Digital QR Pass Link:*`,
    verifyUrl,
    ``,
    `*Clinic Address:* ${pass.clinicAddress}`,
    `*Helpline:* ${pass.clinicPhone}`,
    `Please arrive 10 minutes early with recent X-rays or medical reports.`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function buildWhatsAppTicketUrl(
  phone: string | undefined,
  message: string
): string {
  const waDigits = formatWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  return waDigits
    ? `https://wa.me/${waDigits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export async function downloadAppointmentTicketPdf(
  pass: AppointmentPassData
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const sig = computePassSignature(
    pass.bookingCode,
    pass.appointmentDate,
    pass.timeSlot
  );

  // Header band
  doc.setFillColor(35, 8, 78);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setTextColor(221, 214, 254);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('OFFICIAL CONFIRMED APPOINTMENT TICKET · QR VERIFIED', 24, 24);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(pass.brandName, 24, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(pass.specialistName, 24, 62);

  // Reference Box
  doc.setFillColor(243, 238, 252);
  doc.roundedRect(24, 98, pageWidth - 48, 54, 6, 6, 'F');
  doc.setTextColor(91, 33, 182);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('BOOKING REFERENCE CODE', 36, 115);
  doc.setTextColor(35, 8, 78);
  doc.setFont('courier', 'bold');
  doc.setFontSize(16);
  doc.text(pass.bookingCode, 36, 138);

  doc.setFontSize(9);
  doc.text(sig, pageWidth - 36, 120, { align: 'right' });
  doc.setTextColor(22, 101, 52);
  doc.setFont('helvetica', 'bold');
  doc.text((pass.status || 'CONFIRMED').toUpperCase(), pageWidth - 36, 138, {
    align: 'right',
  });

  // Details Grid
  let y = 176;
  const drawRow = (label: string, value: string, x: number, rowY: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(77, 63, 104);
    doc.text(label, x, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 15, 38);
    doc.text(value, x, rowY + 15);
  };

  drawRow('PATIENT NAME', pass.patientName, 24, y);
  drawRow('CLINIC DATE & TIME', `${pass.appointmentDate} · ${pass.timeSlot}`, pageWidth / 2 + 8, y);

  y += 42;
  drawRow('ORTHOPEDIC SERVICE', pass.serviceTitle, 24, y);
  drawRow('CONTACT MOBILE', pass.patientPhone || '—', pageWidth / 2 + 8, y);

  y += 42;
  const flags = [
    typeof pass.painScore === 'number' ? `Pain Intensity: ${pass.painScore}/10` : null,
    pass.isPostFracture ? 'Post-Fracture Protocol' : null,
  ]
    .filter(Boolean)
    .join('  ·  ');
  if (flags) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(91, 33, 182);
    doc.text(flags, 24, y);
    y += 18;
  }

  // Divider
  doc.setDrawColor(213, 199, 242);
  doc.line(24, y + 8, pageWidth - 24, y + 8);

  // QR Code
  const qrDataUrl = await generatePassQrDataUrl(pass);
  const qrY = y + 22;
  doc.addImage(qrDataUrl, 'PNG', 24, qrY, 108, 108);

  doc.setTextColor(35, 8, 78);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Front-Desk QR Verification', 146, qrY + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(77, 63, 104);
  const splitHint = doc.splitTextToSize(
    'Present this confirmed ticket at reception for fast check-in. Please arrive 10 minutes early with recent X-rays or reports.',
    pageWidth - 170
  );
  doc.text(splitHint, 146, qrY + 32);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(35, 8, 78);
  const splitAddr = doc.splitTextToSize(
    `${pass.clinicAddress} · Helpline: ${pass.clinicPhone}`,
    pageWidth - 170
  );
  doc.text(splitAddr, 146, qrY + 78);

  doc.save(`Kamatchi-Nalam-Ticket-${pass.bookingCode}.pdf`);
}

