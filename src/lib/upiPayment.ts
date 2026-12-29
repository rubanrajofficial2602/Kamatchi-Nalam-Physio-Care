import QRCode from 'qrcode';
import {
  ClinicDeskSettings,
  DEFAULT_CMS_CONFIG,
  UpiQrConfig,
} from '../data/defaultCmsConfig';

export const DEFAULT_UPI_QR_CONFIG: UpiQrConfig = {
  enabled: true,
  upiId: '',
  merchantName: 'Kamatchi Nalam Physio Care',
  merchantCode: '8099',
  transactionNote: 'Physiotherapy Care Bill',
  qrMode: 'dynamic_amount',
  customQrDataUrl: '',
  showOnBillForm: true,
  showOnBalanceModal: true,
  showOnReceipt: true,
  instructions: 'Scan using Google Pay, PhonePe, Paytm, BHIM or any UPI app.',
};

export function resolveUpiQrConfig(
  deskCfg?: Partial<ClinicDeskSettings> | null,
  fallbackBrandName?: string
): UpiQrConfig {
  const baseDefault = DEFAULT_CMS_CONFIG.deskPortal.upiQrConfig || DEFAULT_UPI_QR_CONFIG;
  const cfg = deskCfg?.upiQrConfig;
  const upiId = String(cfg?.upiId ?? deskCfg?.upiId ?? '').trim();
  const merchantName =
    String(
      cfg?.merchantName ??
        deskCfg?.upiMerchantName ??
        fallbackBrandName ??
        baseDefault.merchantName
    ).trim() || baseDefault.merchantName;

  const qrMode =
    cfg?.qrMode === 'static_qr' || cfg?.qrMode === 'custom_uploaded'
      ? cfg.qrMode
      : 'dynamic_amount';

  return {
    enabled: cfg?.enabled !== false,
    upiId,
    merchantName,
    merchantCode: String(cfg?.merchantCode ?? baseDefault.merchantCode ?? '').trim().slice(0, 16),
    transactionNote:
      String(cfg?.transactionNote ?? baseDefault.transactionNote).trim().slice(0, 80) ||
      baseDefault.transactionNote,
    qrMode,
    customQrDataUrl: typeof cfg?.customQrDataUrl === 'string' ? cfg.customQrDataUrl : '',
    showOnBillForm: cfg?.showOnBillForm !== false,
    showOnBalanceModal: cfg?.showOnBalanceModal !== false,
    showOnReceipt: cfg?.showOnReceipt !== false,
    instructions:
      String(cfg?.instructions ?? baseDefault.instructions).trim().slice(0, 240) ||
      baseDefault.instructions,
  };
}

export function isValidUpiVpa(vpa: string): boolean {
  const trimmed = vpa.trim();
  if (!trimmed) return false;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(trimmed);
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  merchantName: string;
  merchantCode?: string;
  amount?: number;
  includeAmount?: boolean;
  transactionNote?: string;
  referenceLabel?: string;
}): string {
  const upiId = params.upiId.trim();
  const merchantName = (params.merchantName || 'Kamatchi Nalam Physio Care').trim().slice(0, 60);
  const query = new URLSearchParams({
    pa: upiId,
    pn: merchantName,
    cu: 'INR',
  });

  if (params.merchantCode && /^[0-9]{4}$/.test(params.merchantCode.trim())) {
    query.set('mc', params.merchantCode.trim());
  }

  const amt = Number(params.amount || 0);
  if (params.includeAmount !== false && Number.isFinite(amt) && amt > 0) {
    query.set('am', amt.toFixed(2));
  }

  const noteParts = [params.transactionNote?.trim(), params.referenceLabel?.trim()].filter(
    Boolean
  );
  if (noteParts.length > 0) {
    query.set('tn', noteParts.join(' · ').slice(0, 64));
  }

  return `upi://pay?${query.toString()}`;
}

export async function generateUpiQrDataUrl(uri: string, width = 280): Promise<string> {
  return QRCode.toDataURL(uri, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#23084E',
      light: '#FFFFFF',
    },
  });
}

export async function downloadUpiQrStandeePng(options: {
  qrImageUrl: string;
  clinicName: string;
  merchantName: string;
  upiId: string;
  amountLabel?: string;
  instructions: string;
  filename?: string;
}): Promise<void> {
  if (typeof document === 'undefined') return;
  const width = 760;
  const height = 980;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background card
  ctx.fillStyle = '#FAF8FF';
  ctx.fillRect(0, 0, width, height);

  // Header band
  const grad = ctx.createLinearGradient(0, 0, width, 210);
  grad.addColorStop(0, '#23084E');
  grad.addColorStop(1, '#5B21B6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 210);

  ctx.fillStyle = '#E9D5FF';
  ctx.font = '600 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OFFICIAL CLINIC UPI SCAN & PAY', width / 2, 64);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(options.clinicName.slice(0, 38), width / 2, 118);

  ctx.fillStyle = '#DDD6FE';
  ctx.font = '500 20px sans-serif';
  ctx.fillText(options.merchantName.slice(0, 44), width / 2, 160);

  // White QR container
  const boxSize = 460;
  const boxX = (width - boxSize) / 2;
  const boxY = 250;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E5DDF5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxSize, boxSize, 28);
  ctx.fill();
  ctx.stroke();

  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = options.qrImageUrl;
  });
  ctx.drawImage(qrImg, boxX + 34, boxY + 34, boxSize - 68, boxSize - 68);

  // Amount pill / banner if specified
  let nextY = boxY + boxSize + 52;
  if (options.amountLabel) {
    ctx.fillStyle = '#F3EEFC';
    ctx.beginPath();
    ctx.roundRect(140, nextY - 34, width - 280, 56, 14);
    ctx.fill();
    ctx.fillStyle = '#23084E';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(`Payable: ${options.amountLabel}`, width / 2, nextY + 4);
    nextY += 62;
  }

  // UPI ID
  ctx.fillStyle = '#4D3F68';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('Clinic UPI ID', width / 2, nextY);
  nextY += 36;

  ctx.fillStyle = '#5B21B6';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(options.upiId || 'Configured Custom QR', width / 2, nextY);
  nextY += 54;

  ctx.fillStyle = '#4D3F68';
  ctx.font = '500 18px sans-serif';
  ctx.fillText(options.instructions.slice(0, 62), width / 2, nextY);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = options.filename || `clinic-upi-qr-${Date.now()}.png`;
  link.click();
}
