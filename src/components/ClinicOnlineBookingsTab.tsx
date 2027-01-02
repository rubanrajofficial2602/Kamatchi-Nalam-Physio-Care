import { Dispatch, FormEvent, SetStateAction, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Layers,
  MessageCircle,
  QrCode,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { CLINIC_SLOTS } from '../data/clinicData';
import {
  db,
  handleFirestoreError,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  AppointmentPassData,
  buildWhatsAppConfirmationMessage,
  buildWhatsAppTicketUrl,
  downloadAppointmentPassPng,
  downloadAppointmentTicketPdf,
  formatWhatsAppNumber,
  parsePassVerificationFromUrl,
} from '../lib/appointmentPass';
import { PatientTreatmentSummary } from '../lib/patientHistory';
import {
  canSyncWithFirestore,
  cloudUpsertBooking,
  cloudUpsertPatient,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import { AppointmentRecord, SlotLockRecord } from './BookingSection';
import {
  DeskBookingRecord,
  DeskStoreSnapshot,
  RegisteredPatient,
} from '../types/clinicDesk';

interface ClinicOnlineBookingsTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  appointments: AppointmentRecord[];
  snapshot: DeskStoreSnapshot;
  setSnapshot: Dispatch<SetStateAction<DeskStoreSnapshot>>;
  patientHistoryById: Record<string, PatientTreatmentSummary>;
  patientLookupByPhone: Record<string, RegisteredPatient>;
  currency: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onOpenLastHistory: (pt: RegisteredPatient) => void;
  onOpenFullProfile: (pt: RegisteredPatient) => void;
  onJumpToAssessment: (pt: RegisteredPatient) => void;
  onJumpToClinical: (pt: RegisteredPatient) => void;
  onJumpToBill: (pt: RegisteredPatient) => void;
  onSelectBillingPrefill: (apt: AppointmentRecord, linkedPt?: RegisteredPatient) => void;
}

type WhatsAppTemplateId = 'confirmed' | 'reminder' | 'post_fracture' | 'reschedule';

interface WhatsAppQueueEntry {
  appointment: AppointmentRecord;
  pass: AppointmentPassData;
  phone: string;
  message: string;
  template: WhatsAppTemplateId;
}

function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatMoney(currency: string, val: number): string {
  const num = Number(val) || 0;
  return `${currency}${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function readStoredToggle(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage failures
  }
  return fallback;
}

function writeStoredToggle(key: string, val: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, val ? 'true' : 'false');
  } catch {
    // ignore storage failures
  }
}

export function ClinicOnlineBookingsTab({
  cms,
  deskToken,
  appointments,
  snapshot,
  setSnapshot,
  patientHistoryById,
  patientLookupByPhone,
  currency,
  onNotify,
  onOpenLastHistory,
  onOpenFullProfile,
  onJumpToAssessment,
  onJumpToClinical,
  onJumpToBill,
  onSelectBillingPrefill,
}: ClinicOnlineBookingsTabProps) {
  const { user, authReady, isAdmin, signInWithGoogle } = useFirebase();

  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled'
  >('all');
  const [dateFilterMode, setDateFilterMode] = useState<
    'all' | 'today' | 'tomorrow' | 'next7' | 'custom'
  >('all');
  const [customDate, setCustomDate] = useState<string>(() => getLocalIsoDate(0));
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [qrScanInput, setQrScanInput] = useState<string>('');

  // Workflow automation toggles (persisted locally for clinic reception preference)
  const [autoAdmitOnConfirm, setAutoAdmitOnConfirm] = useState<boolean>(() =>
    readStoredToggle('kn_clinic_auto_admit_confirm', true)
  );
  const [autoWhatsAppOnConfirm, setAutoWhatsAppOnConfirm] = useState<boolean>(() =>
    readStoredToggle('kn_clinic_auto_whatsapp_confirm', true)
  );

  // Selection & processing state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [admittingId, setAdmittingId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState<boolean>(false);

  // Notes editing
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  // Edit / Reschedule & Delete modals
  const [editingAppointment, setEditingAppointment] = useState<AppointmentRecord | null>(null);
  const [aptEditError, setAptEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [confirmDeleteAppointment, setConfirmDeleteAppointment] =
    useState<AppointmentRecord | null>(null);
  const [deletingAptBusy, setDeletingAptBusy] = useState<boolean>(false);

  // WhatsApp Dispatch Modal + Batch Queue + Session Sent Tracker
  const [whatsappQueue, setWhatsappQueue] = useState<WhatsAppQueueEntry[]>([]);
  const [whatsappQueueIdx, setWhatsappQueueIdx] = useState<number>(0);
  const [whatsappQrDataUrl, setWhatsappQrDataUrl] = useState<string>('');
  const [whatsappCopied, setWhatsappCopied] = useState<boolean>(false);
  const [downloadingTicketAsset, setDownloadingTicketAsset] = useState<boolean>(false);
  const [dispatchedIds, setDispatchedIds] = useState<Record<string, string>>({});

  const activeWhatsappEntry = whatsappQueue[whatsappQueueIdx] || null;

  useEffect(() => {
    writeStoredToggle('kn_clinic_auto_admit_confirm', autoAdmitOnConfirm);
  }, [autoAdmitOnConfirm]);

  useEffect(() => {
    writeStoredToggle('kn_clinic_auto_whatsapp_confirm', autoWhatsAppOnConfirm);
  }, [autoWhatsAppOnConfirm]);

  // Generate scannable WhatsApp Send QR Code whenever active dispatch message/phone updates
  useEffect(() => {
    if (!activeWhatsappEntry) {
      setWhatsappQrDataUrl('');
      return;
    }
    const waUrl = buildWhatsAppTicketUrl(
      activeWhatsappEntry.phone,
      activeWhatsappEntry.message
    );
    let active = true;
    QRCode.toDataURL(waUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#065F46', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setWhatsappQrDataUrl(url);
      })
      .catch(() => {
        if (active) setWhatsappQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeWhatsappEntry]);

  const todayIso = getLocalIsoDate(0);
  const tomorrowIso = getLocalIsoDate(1);
  const next7Iso = getLocalIsoDate(7);

  // Match online appointment to existing Registered Patient (strict disambiguation for shared phones)
  const matchRegisteredPatient = (apt: AppointmentRecord): RegisteredPatient | undefined => {
    const cleanPhone10 = apt.patientPhone.replace(/\D+/g, '').slice(-10);
    const cleanName = apt.patientName.trim().toLowerCase().replace(/\s+/g, ' ');
    if (cleanPhone10.length >= 7) {
      const phoneMatches = snapshot.patients.filter(
        (p) => p.phone.replace(/\D+/g, '').slice(-10) === cleanPhone10
      );
      if (phoneMatches.length === 1) {
        const ptName = phoneMatches[0].fullName.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!cleanName || ptName === cleanName || ptName.includes(cleanName) || cleanName.includes(ptName)) {
          return phoneMatches[0];
        }
        return undefined;
      }
      if (phoneMatches.length > 1 && cleanName) {
        return phoneMatches.find(
          (p) => p.fullName.trim().toLowerCase().replace(/\s+/g, ' ') === cleanName
        );
      }
    }
    if (cleanName.length >= 3) {
      const nameMatches = snapshot.patients.filter(
        (p) => p.fullName.trim().toLowerCase().replace(/\s+/g, ' ') === cleanName
      );
      if (nameMatches.length === 1) return nameMatches[0];
    }
    return undefined;
  };

  // Check if online appointment is already checked into Desk Queue
  const findDeskQueueBooking = (apt: AppointmentRecord): DeskBookingRecord | undefined => {
    const cleanPhone10 = apt.patientPhone.replace(/\D+/g, '').slice(-10);
    return snapshot.bookings.find(
      (b) =>
        b.queueStatus !== 'cancelled' &&
        b.appointmentDate === apt.appointmentDate &&
        b.slotKey === apt.slotKey &&
        ((cleanPhone10.length >= 7 &&
          b.patientPhone.replace(/\D+/g, '').slice(-10) === cleanPhone10) ||
          b.patientName.trim().toLowerCase() === apt.patientName.trim().toLowerCase())
    );
  };

  const buildPassFromAppointment = (
    apt: AppointmentRecord,
    statusOverride?: AppointmentRecord['status']
  ): AppointmentPassData => ({
    bookingCode: apt.bookingCode,
    patientName: apt.patientName,
    patientPhone: apt.patientPhone,
    serviceTitle: apt.serviceTitle,
    appointmentDate: apt.appointmentDate,
    timeSlot: apt.timeSlot,
    painScore: apt.painScore,
    isPostFracture: apt.isPostFracture,
    status: statusOverride || apt.status,
    brandName: cms.clinicProfile.brandName.en,
    specialistName: cms.clinicProfile.specialistName.en,
    clinicAddress: cms.clinicProfile.locationValue.en,
    clinicPhone: cms.clinicProfile.phoneValue,
    logoUrl: cms.media?.logo,
  });

  const buildTemplateMessage = (
    pass: AppointmentPassData,
    apt: AppointmentRecord,
    template: WhatsAppTemplateId
  ): string => {
    if (template === 'confirmed') {
      return buildWhatsAppConfirmationMessage({ ...pass, status: 'confirmed' });
    }
    if (template === 'reminder') {
      return [
        `*SAME-DAY CLINIC REMINDER*`,
        `*${pass.brandName}*`,
        `Specialist: ${pass.specialistName}`,
        ``,
        `Dear *${pass.patientName}*, this is a friendly reminder for your confirmed physiotherapy session today.`,
        ``,
        `*Booking Code:* ${pass.bookingCode}`,
        `*Date & Slot:* ${pass.appointmentDate} at ${pass.timeSlot}`,
        `*Treatment:* ${pass.serviceTitle}`,
        apt.clinicNotes ? `*Clinic Note:* ${apt.clinicNotes}` : null,
        ``,
        `*Address:* ${pass.clinicAddress}`,
        `*Helpline:* ${pass.clinicPhone}`,
        `Please arrive 10 minutes early.`,
      ]
        .filter((l) => l !== null)
        .join('\n');
    }
    if (template === 'post_fracture') {
      return [
        `*CONFIRMED · POST-FRACTURE REHAB PREPARATION*`,
        `*${pass.brandName}*`,
        ``,
        `Dear *${pass.patientName}*, your bone & joint rehabilitation slot is confirmed for *${pass.appointmentDate} at ${pass.timeSlot}* (*${pass.bookingCode}*).`,
        ``,
        `*Please bring for Dr. Assessment:*`,
        `1. Latest Orthopedic X-Ray / CT films`,
        `2. Hospital Discharge / ORIF Surgery Summary`,
        `3. Current Plaster, Splint, or Walking Aid`,
        `4. Comfortable loose clothing around the injured limb`,
        ``,
        `*Clinic Address:* ${pass.clinicAddress}`,
        `*Helpline:* ${pass.clinicPhone}`,
      ].join('\n');
    }
    return [
      `*APPOINTMENT SLOT UPDATED · CONFIRMED*`,
      `*${pass.brandName}*`,
      ``,
      `Dear *${pass.patientName}*, your appointment (*${pass.bookingCode}*) has been updated and confirmed by Clinic Reception.`,
      ``,
      `*Revised Date:* ${pass.appointmentDate}`,
      `*Revised Time Slot:* ${pass.timeSlot}`,
      `*Treatment:* ${pass.serviceTitle}`,
      ``,
      `*Clinic Address:* ${pass.clinicAddress}`,
      `*Helpline:* ${pass.clinicPhone}`,
      `Reply on WhatsApp if you need any assistance.`,
    ].join('\n');
  };

  const openWhatsAppDispatchList = (
    items: { apt: AppointmentRecord; template?: WhatsAppTemplateId; statusOverride?: AppointmentRecord['status'] }[],
    copyFirst = true
  ) => {
    if (items.length === 0) return;
    const entries: WhatsAppQueueEntry[] = items.map(({ apt, template = 'confirmed', statusOverride }) => {
      const pass = buildPassFromAppointment(apt, statusOverride || 'confirmed');
      const message = buildTemplateMessage(pass, apt, template);
      return {
        appointment: { ...apt, status: statusOverride || apt.status },
        pass,
        phone: apt.patientPhone || '',
        message,
        template,
      };
    });
    setWhatsappQueue(entries);
    setWhatsappQueueIdx(0);
    setWhatsappCopied(false);

    if (copyFirst && entries[0]) {
      void navigator.clipboard?.writeText(entries[0].message).then(() => {
        setWhatsappCopied(true);
      }).catch(() => undefined);
    }
  };

  // Register patient (if not found) + Check-in to Clinic Desk Queue
  const syncAppointmentToDesk = async (
    apt: AppointmentRecord,
    options?: { silent?: boolean }
  ): Promise<{ patient?: RegisteredPatient; booking?: DeskBookingRecord; alreadyQueued?: boolean }> => {
    let linkedPt = matchRegisteredPatient(apt);

    if (!linkedPt) {
      try {
        const ptRes = await fetch('/api/desk/patients', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${deskToken}`,
          },
          body: JSON.stringify({
            fullName: apt.patientName,
            phone: apt.patientPhone,
            email: apt.patientEmail || '',
            serviceId: apt.serviceId || cms.services[0]?.id || 'neck-pain',
            primaryCondition: apt.serviceTitle,
            painScore: apt.painScore || 5,
            isPostFracture: Boolean(apt.isPostFracture),
            notes: [apt.notes, `Online Booking: ${apt.bookingCode}`].filter(Boolean).join(' · '),
            packageName: 'Single Evaluation',
            totalSessions: 1,
          }),
        });
        if (ptRes.ok) {
          linkedPt = (await ptRes.json()) as RegisteredPatient;
          setSnapshot((prev) => {
            const next = {
              ...prev,
              patients: [linkedPt!, ...prev.patients],
            };
            writeLocalDeskBackup(next);
            return next;
          });
          if (canSyncWithFirestore(isAdmin)) {
            void cloudUpsertPatient(linkedPt).catch(() => undefined);
          }
        }
      } catch {
        // Proceed to try queue check-in anyway
      }
    }

    const existingBooking = findDeskQueueBooking(apt);
    if (existingBooking) {
      if (!options?.silent) {
        onNotify(
          'ok',
          `${apt.patientName} is already active in Clinic Desk Queue (${existingBooking.bookingCode}).`
        );
      }
      return { patient: linkedPt, booking: existingBooking, alreadyQueued: true };
    }

    try {
      const bRes = await fetch('/api/desk/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          patientId: linkedPt?.id,
          patientName: apt.patientName,
          patientPhone: apt.patientPhone,
          serviceId: apt.serviceId,
          serviceTitle: apt.serviceTitle,
          appointmentDate: apt.appointmentDate,
          slotKey: apt.slotKey,
          timeSlot: apt.timeSlot,
          visitType: 'Phone Desk',
          painScore: apt.painScore,
          isPostFracture: apt.isPostFracture,
          notes: `Online Ref ${apt.bookingCode}${apt.notes ? ` · ${apt.notes}` : ''}`,
        }),
      });
      if (bRes.ok) {
        const createdBooking = (await bRes.json()) as DeskBookingRecord;
        setSnapshot((prev) => {
          const next = {
            ...prev,
            bookings: [createdBooking, ...prev.bookings],
          };
          writeLocalDeskBackup(next);
          return next;
        });
        if (canSyncWithFirestore(isAdmin)) {
          void cloudUpsertBooking(createdBooking).catch(() => undefined);
        }
        if (!options?.silent) {
          onNotify(
            'ok',
            `Admitted ${apt.patientName} (${linkedPt?.patientCode || 'Linked'}) to Clinic Queue (${createdBooking.bookingCode}).`
          );
        }
        return { patient: linkedPt, booking: createdBooking };
      } else {
        const err = (await bRes.json().catch(() => ({}))) as { error?: string };
        if (!options?.silent) {
          onNotify(
            'err',
            err.error || `Slot ${apt.appointmentDate} ${apt.timeSlot} already occupied in Desk Queue.`
          );
        }
      }
    } catch {
      if (!options?.silent) {
        onNotify('err', 'Network error admitting patient to Desk Queue.');
      }
    }
    return { patient: linkedPt };
  };

  // Single appointment status update (confirm triggers auto-admit & automatic WhatsApp ticket dispatch)
  const updateAppointmentStatus = async (
    apt: AppointmentRecord,
    nextStatus: AppointmentRecord['status']
  ) => {
    setConfirmingId(apt.id);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'appointments', apt.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'cancelled') {
        const lockId = `${apt.appointmentDate}_${apt.slotKey}`;
        const lockSnap = await getDoc(doc(db, 'slotLocks', lockId));
        if (lockSnap.exists()) {
          const lockData = lockSnap.data() as SlotLockRecord;
          if (!lockData.appointmentId || lockData.appointmentId === apt.id) {
            batch.delete(doc(db, 'slotLocks', lockId));
          }
        }
      }
      await batch.commit();

      if (nextStatus === 'confirmed') {
        if (autoAdmitOnConfirm) {
          await syncAppointmentToDesk(apt, { silent: true });
        }
        onNotify(
          'ok',
          `Confirmed ${apt.bookingCode} (${apt.patientName})${
            autoAdmitOnConfirm ? ' & synced to Desk Queue' : ''
          }. WhatsApp ticket ready!`
        );
        if (autoWhatsAppOnConfirm) {
          openWhatsAppDispatchList(
            [
              {
                apt,
                template: apt.isPostFracture ? 'confirmed' : 'confirmed',
                statusOverride: 'confirmed',
              },
            ],
            true
          );
        }
      } else if (nextStatus === 'completed') {
        onNotify('ok', `Marked ${apt.bookingCode} (${apt.patientName}) as Completed.`);
      } else if (nextStatus === 'cancelled') {
        onNotify('ok', `Cancelled ${apt.bookingCode} and released slot ${apt.timeSlot}.`);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `appointments/${apt.id}`);
    } finally {
      setConfirmingId(null);
    }
  };

  // Batch confirm selected or all pending
  const handleBatchConfirm = async (targets: AppointmentRecord[]) => {
    const pendingTargets = targets.filter((a) => a.status === 'pending');
    if (pendingTargets.length === 0) {
      onNotify('err', 'No pending online bookings selected to confirm.');
      return;
    }
    setBatchBusy(true);
    try {
      const batch = writeBatch(db);
      for (const apt of pendingTargets) {
        batch.update(doc(db, 'appointments', apt.id), {
          status: 'confirmed',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      if (autoAdmitOnConfirm) {
        for (const apt of pendingTargets) {
          await syncAppointmentToDesk(apt, { silent: true });
        }
      }

      setSelectedIds([]);
      onNotify(
        'ok',
        `Confirmed ${pendingTargets.length} online booking(s). Launching WhatsApp ticket dispatcher.`
      );
      if (autoWhatsAppOnConfirm) {
        openWhatsAppDispatchList(
          pendingTargets.map((apt) => ({
            apt,
            template: 'confirmed' as WhatsAppTemplateId,
            statusOverride: 'confirmed' as const,
          })),
          true
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'appointments/batch-confirm');
    } finally {
      setBatchBusy(false);
    }
  };

  const saveClinicNotes = async (apt: AppointmentRecord) => {
    const nextNotes = (editingNotes[apt.id] ?? apt.clinicNotes)
      .trim()
      .slice(0, VALIDATION_LIMITS.clinicNotesMax);
    setSavingNoteId(apt.id);
    try {
      await updateDoc(doc(db, 'appointments', apt.id), {
        clinicNotes: nextNotes,
        updatedAt: serverTimestamp(),
      });
      onNotify('ok', `Saved clinic assessment note for ${apt.bookingCode}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `appointments/${apt.id}`);
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleSaveEditedAppointment = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAppointment) return;
    setAptEditError(null);
    const original = appointments.find((a) => a.id === editingAppointment.id);
    if (!original) return;

    const svc = cms.services.find((s) => s.id === editingAppointment.serviceId);
    const slotList = cms.timeSlots.length > 0 ? cms.timeSlots : CLINIC_SLOTS;
    const slotObj = slotList.find((s) => s.slotKey === editingAppointment.slotKey);
    const nextDate = editingAppointment.appointmentDate;
    const nextSlotKey = editingAppointment.slotKey;
    const nextTimeSlot = slotObj?.label || editingAppointment.timeSlot;
    const nextStatus = editingAppointment.status;

    const slotChanged =
      nextDate !== original.appointmentDate || nextSlotKey !== original.slotKey;
    const needsNewLock =
      nextStatus !== 'cancelled' && (slotChanged || original.status === 'cancelled');

    setSavingEdit(true);
    try {
      const targetLockId = `${nextDate}_${nextSlotKey}`;
      if (needsNewLock) {
        const targetSnap = await getDoc(doc(db, 'slotLocks', targetLockId));
        if (targetSnap.exists()) {
          const existingLock = targetSnap.data() as SlotLockRecord;
          if (existingLock.appointmentId !== original.id) {
            setAptEditError('Target date & slot is already booked or blocked.');
            setSavingEdit(false);
            return;
          }
        }
      }

      const batch = writeBatch(db);
      const oldLockId = `${original.appointmentDate}_${original.slotKey}`;
      if (slotChanged || nextStatus === 'cancelled') {
        const oldSnap = await getDoc(doc(db, 'slotLocks', oldLockId));
        if (oldSnap.exists()) {
          const oldData = oldSnap.data() as SlotLockRecord;
          if (oldData.appointmentId === original.id) {
            batch.delete(doc(db, 'slotLocks', oldLockId));
          }
        }
      }

      if (needsNewLock) {
        batch.set(doc(db, 'slotLocks', targetLockId), {
          appointmentDate: nextDate,
          timeSlot: nextTimeSlot.slice(0, 20),
          slotKey: nextSlotKey,
          lockType: 'booked',
          appointmentId: original.id,
          reason: '',
          createdAt: serverTimestamp(),
        });
      }

      const cleanedPayload = {
        patientName: editingAppointment.patientName.trim().slice(0, 100),
        patientPhone: editingAppointment.patientPhone.trim().slice(0, 24),
        patientEmail: editingAppointment.patientEmail.trim().slice(0, 140),
        serviceId: editingAppointment.serviceId,
        serviceTitle: (svc?.title.en || editingAppointment.serviceTitle).slice(0, 120),
        appointmentDate: nextDate,
        timeSlot: nextTimeSlot.slice(0, 20),
        slotKey: nextSlotKey,
        painScore: Math.min(10, Math.max(1, Math.round(Number(editingAppointment.painScore) || 5))),
        isPostFracture: Boolean(editingAppointment.isPostFracture),
        notes: editingAppointment.notes.trim().slice(0, VALIDATION_LIMITS.notesMax),
        clinicNotes: editingAppointment.clinicNotes
          .trim()
          .slice(0, VALIDATION_LIMITS.clinicNotesMax),
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };

      batch.update(doc(db, 'appointments', original.id), cleanedPayload);
      await batch.commit();

      const updatedApt: AppointmentRecord = {
        ...original,
        ...cleanedPayload,
      };
      setEditingAppointment(null);
      onNotify('ok', `Updated online booking ${original.bookingCode}.`);

      if (
        (original.status !== 'confirmed' && nextStatus === 'confirmed') ||
        (slotChanged && nextStatus === 'confirmed')
      ) {
        if (autoAdmitOnConfirm && nextStatus === 'confirmed') {
          await syncAppointmentToDesk(updatedApt, { silent: true });
        }
        if (autoWhatsAppOnConfirm) {
          openWhatsAppDispatchList(
            [
              {
                apt: updatedApt,
                template: slotChanged ? 'reschedule' : 'confirmed',
                statusOverride: 'confirmed',
              },
            ],
            true
          );
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `appointments/${original.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAppointment = async () => {
    if (!confirmDeleteAppointment) return;
    const apt = confirmDeleteAppointment;
    setDeletingAptBusy(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'appointments', apt.id));
      const lockId = `${apt.appointmentDate}_${apt.slotKey}`;
      const lockSnap = await getDoc(doc(db, 'slotLocks', lockId));
      if (lockSnap.exists()) {
        const lockData = lockSnap.data() as SlotLockRecord;
        if (lockData.appointmentId === apt.id) {
          batch.delete(doc(db, 'slotLocks', lockId));
        }
      }
      await batch.commit();
      setSelectedIds((prev) => prev.filter((id) => id !== apt.id));
      setConfirmDeleteAppointment(null);
      onNotify('ok', `Deleted online appointment ${apt.bookingCode}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `appointments/${apt.id}`);
    } finally {
      setDeletingAptBusy(false);
    }
  };

  // Summary metrics
  const stats = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let completed = 0;
    let cancelled = 0;
    let todayActive = 0;
    let returningMatched = 0;

    for (const apt of appointments) {
      if (apt.status === 'pending') pending += 1;
      else if (apt.status === 'confirmed') confirmed += 1;
      else if (apt.status === 'completed') completed += 1;
      else if (apt.status === 'cancelled') cancelled += 1;

      if (apt.appointmentDate === todayIso && apt.status !== 'cancelled') {
        todayActive += 1;
      }
      if (matchRegisteredPatient(apt)) {
        returningMatched += 1;
      }
    }

    return {
      total: appointments.length,
      pending,
      confirmed,
      completed,
      cancelled,
      todayActive,
      returningMatched,
      dispatchedCount: Object.keys(dispatchedIds).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointments, snapshot.patients, patientLookupByPhone, todayIso, dispatchedIds]);

  const filteredAppointments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return appointments.filter((apt) => {
      if (statusFilter !== 'all' && apt.status !== statusFilter) return false;
      if (dateFilterMode === 'today' && apt.appointmentDate !== todayIso) return false;
      if (dateFilterMode === 'tomorrow' && apt.appointmentDate !== tomorrowIso) return false;
      if (
        dateFilterMode === 'next7' &&
        (apt.appointmentDate < todayIso || apt.appointmentDate > next7Iso)
      ) {
        return false;
      }
      if (dateFilterMode === 'custom' && customDate && apt.appointmentDate !== customDate) {
        return false;
      }
      if (!q) return true;
      return (
        apt.bookingCode.toLowerCase().includes(q) ||
        apt.patientName.toLowerCase().includes(q) ||
        apt.patientPhone.toLowerCase().includes(q) ||
        apt.patientEmail.toLowerCase().includes(q) ||
        apt.serviceTitle.toLowerCase().includes(q)
      );
    });
  }, [
    appointments,
    statusFilter,
    dateFilterMode,
    customDate,
    searchTerm,
    todayIso,
    tomorrowIso,
    next7Iso,
  ]);

  const filteredPending = useMemo(
    () => filteredAppointments.filter((a) => a.status === 'pending'),
    [filteredAppointments]
  );

  const selectedPending = useMemo(
    () => appointments.filter((a) => selectedIds.includes(a.id) && a.status === 'pending'),
    [appointments, selectedIds]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFilteredPending = () => {
    const pendingIds = filteredPending.map((a) => a.id);
    if (pendingIds.length === 0) return;
    const allSelected = pendingIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pendingIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pendingIds])));
    }
  };

  const markDispatched = (aptId: string) => {
    setDispatchedIds((prev) => ({
      ...prev,
      [aptId]: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }));
  };

  const slotOptions = cms.timeSlots.length > 0 ? cms.timeSlots : CLINIC_SLOTS;

  // Gate if clinic Google account is not yet connected
  if (authReady && (!user || !isAdmin)) {
    return (
      <div className="space-y-5">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F3EEFC] border border-[#E5DDF5] text-[#5B21B6] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5B21B6] uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Live Online User Bookings &amp; WhatsApp Confirmation Desk
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
                Connect Authorized Clinic Google Account
              </h2>
              <p className="text-xs sm:text-sm text-[#4D3F68] max-w-2xl leading-relaxed">
                {user && !isAdmin
                  ? `Signed in as ${user.email}. Switch to ${PRIMARY_ADMIN_EMAIL} or an authorized specialist account to receive live user bookings, confirm slots, and dispatch WhatsApp tickets from the Clinic Portal.`
                  : 'Patient online bookings submitted on the public website sync live to this Clinic Desk. Connect your authorized clinic Google account to confirm slots and send WhatsApp tickets.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-5 py-3 bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-sm whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {user ? 'Switch Google Account' : 'Connect Clinic Google Account'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`rounded-2xl p-4 sm:p-5 border ${
            stats.pending > 0
              ? 'bg-amber-50/70 border-amber-300'
              : 'bg-white border-[#E5DDF5]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
            <span className={stats.pending > 0 ? 'font-semibold text-amber-900' : ''}>
              Awaiting Confirmation
            </span>
            <Clock className={`w-4 h-4 ${stats.pending > 0 ? 'text-amber-700' : 'text-[#5B21B6]'}`} />
          </div>
          <div
            className={`font-display text-2xl sm:text-3xl font-bold tabular-nums ${
              stats.pending > 0 ? 'text-amber-900' : 'text-[#23084E]'
            }`}
          >
            {stats.pending}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-0.5">
            {stats.pending > 0 ? 'Confirm to send WhatsApp ticket' : 'All online slots reviewed'}
          </div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
            <span>Confirmed Online Slots</span>
            <CalendarCheck2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
            {stats.confirmed}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-0.5">
            {stats.todayActive} scheduled for today ({todayIso})
          </div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
            <span>Returning Patients Matched</span>
            <History className="w-4 h-4 text-[#5B21B6]" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums">
            {stats.returningMatched}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-0.5">
            Linked to existing clinic history
          </div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#4D3F68] mb-2">
            <span>WhatsApp Dispatched</span>
            <MessageCircle className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-bold text-[#23084E] tabular-nums">
            {stats.dispatchedCount}
          </div>
          <div className="text-[11px] text-[#4D3F68] mt-0.5">
            {stats.completed} completed · {stats.total} total online
          </div>
        </div>
      </div>

      {/* Automation Switches + QR Pass Verifier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Automation Controls */}
        <div className="xl:col-span-5 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#23084E]">
              <Sparkles className="w-4 h-4 text-[#5B21B6]" />
              <span>Clinic Confirmation Automation</span>
            </div>
            <span className="text-[10px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
              LIVE SYNC
            </span>
          </div>

          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={autoWhatsAppOnConfirm}
              onChange={(e) => setAutoWhatsAppOnConfirm(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#5B21B6]"
            />
            <div>
              <div className="font-semibold text-[#23084E]">
                Auto-Prepare &amp; Launch WhatsApp Ticket on Confirm
              </div>
              <div className="text-[11px] text-[#4D3F68] mt-0.5">
                Copies confirmation ticket to clipboard and opens 1-click WhatsApp + QR dispatch immediately.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={autoAdmitOnConfirm}
              onChange={(e) => setAutoAdmitOnConfirm(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#5B21B6]"
            />
            <div>
              <div className="font-semibold text-[#23084E]">
                Auto-Register &amp; Sync Confirmed Patient to Desk Queue
              </div>
              <div className="text-[11px] text-[#4D3F68] mt-0.5">
                Creates patient ID (if new) and checks slot into active Desk Queue for instant assessment &amp; billing.
              </div>
            </div>
          </label>
        </div>

        {/* Front-Desk QR Pass Check-In Verifier */}
        <div className="xl:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#23084E]">
              <QrCode className="w-4 h-4 text-[#5B21B6]" />
              <span>Online QR Pass Verifier &amp; Express Confirmation</span>
            </div>
            {qrScanInput && (
              <button
                type="button"
                onClick={() => setQrScanInput('')}
                className="text-xs font-semibold text-[#5B21B6] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <input
            type="text"
            value={qrScanInput}
            onChange={(e) => setQrScanInput(e.target.value)}
            placeholder="Scan/paste patient QR URL, Booking Code (e.g. KN-2026-ABCD), or phone..."
            className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
          />

          {qrScanInput.trim() ? (
            (() => {
              const raw = qrScanInput.trim();
              const queryPart = raw.includes('?') ? raw.slice(raw.indexOf('?')) : '';
              const parsed = queryPart ? parsePassVerificationFromUrl(queryPart) : null;
              const codeToMatch = (parsed?.bookingCode || raw).toUpperCase();
              const matchedApt = appointments.find(
                (a) =>
                  a.bookingCode.toUpperCase() === codeToMatch ||
                  (raw.replace(/\D+/g, '').length >= 7 &&
                    a.patientPhone.replace(/\D+/g, '').includes(raw.replace(/\D+/g, '')))
              );
              const linkedPt = matchedApt ? matchRegisteredPatient(matchedApt) : undefined;

              return (
                <div
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    parsed && !parsed.validSignature
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-[#FAF8FF] border-[#E5DDF5] text-[#23084E]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-bold">
                      {parsed
                        ? parsed.validSignature
                          ? `Verified QR Signature (${parsed.signature}) · ${parsed.bookingCode}`
                          : `Invalid QR Checksum (${parsed.bookingCode})`
                        : `Lookup: ${codeToMatch}`}
                    </div>
                    {matchedApt ? (
                      <div className="text-[#4D3F68]">
                        <strong className="text-[#23084E]">{matchedApt.patientName}</strong> ·{' '}
                        {matchedApt.serviceTitle} ·{' '}
                        <span className="font-mono">
                          {matchedApt.appointmentDate} {matchedApt.timeSlot}
                        </span>{' '}
                        · <span className="font-semibold capitalize text-[#5B21B6]">{matchedApt.status}</span>
                      </div>
                    ) : (
                      <div className="text-[#4D3F68]">
                        No matching online booking found in Firestore.
                      </div>
                    )}
                  </div>

                  {matchedApt && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {matchedApt.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void updateAppointmentStatus(matchedApt, 'confirmed')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                        >
                          Confirm &amp; WhatsApp
                        </button>
                      )}
                      {matchedApt.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => void syncAppointmentToDesk(matchedApt)}
                          className="px-3 py-1.5 bg-[#23084E] hover:bg-[#170536] text-white font-semibold rounded-lg"
                        >
                          Admit to Queue
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectBillingPrefill(matchedApt, linkedPt)}
                        className="px-3 py-1.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-semibold rounded-lg"
                      >
                        Bill Now
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <div className="text-[11px] text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl px-3.5 py-2.5">
              Patients book slots from the public website and appear here as{' '}
              <strong className="text-[#23084E]">Pending</strong>. Confirming here updates their live digital pass and launches automatic WhatsApp ticket dispatch.
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar + Batch Confirmation Toolbar */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Pills (Sharp rounded-lg badges, no full pills) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: stats.total },
                { id: 'pending', label: 'Pending', count: stats.pending },
                { id: 'confirmed', label: 'Confirmed', count: stats.confirmed },
                { id: 'completed', label: 'Completed', count: stats.completed },
                { id: 'cancelled', label: 'Cancelled', count: stats.cancelled },
              ] as const
            ).map((st) => {
              const active = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#23084E] text-white border-[#23084E]'
                      : st.id === 'pending' && st.count > 0
                        ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                        : 'bg-[#FAF8FF] text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                  }`}
                >
                  <span>{st.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-purple-200' : 'opacity-75'
                    }`}
                  >
                    {st.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search booking code, patient, phone, service..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
            />
          </div>
        </div>

        {/* Date Filter + Batch Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-[#E5DDF5]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#4D3F68] inline-flex items-center gap-1 mr-1">
              <Calendar className="w-3.5 h-3.5 text-[#5B21B6]" />
              Date:
            </span>
            {(
              [
                { id: 'all', label: 'All Dates' },
                { id: 'today', label: 'Today' },
                { id: 'tomorrow', label: 'Tomorrow' },
                { id: 'next7', label: 'Next 7 Days' },
                { id: 'custom', label: 'Pick Date' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDateFilterMode(d.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                  dateFilterMode === d.id
                    ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                    : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {d.label}
              </button>
            ))}
            {dateFilterMode === 'custom' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="px-2.5 py-1 text-[11px] font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filteredPending.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllFilteredPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E]"
              >
                {filteredPending.every((a) => selectedIds.includes(a.id)) ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#5B21B6]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#4D3F68]" />
                )}
                <span>Select Pending ({filteredPending.length})</span>
              </button>
            )}

            {selectedPending.length > 0 && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleBatchConfirm(selectedPending)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {batchBusy
                    ? 'Confirming...'
                    : `Confirm Selected (${selectedPending.length}) & WhatsApp`}
                </span>
              </button>
            )}

            {stats.pending > 1 && selectedPending.length === 0 && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={() =>
                  void handleBatchConfirm(appointments.filter((a) => a.status === 'pending'))
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-50 text-white"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {batchBusy
                    ? 'Confirming...'
                    : `Confirm All Pending (${stats.pending})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Online Appointments List */}
      {filteredAppointments.length === 0 ? (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-10 text-center space-y-2">
          <div className="text-sm font-semibold text-[#23084E]">
            No online user appointments match the current filter.
          </div>
          <p className="text-xs text-[#4D3F68]">
            New bookings submitted on the public patient portal will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAppointments.map((apt) => {
            const noteDraft = editingNotes[apt.id] ?? apt.clinicNotes;
            const linkedPt = matchRegisteredPatient(apt);
            const ptSummary = linkedPt ? patientHistoryById[linkedPt.id] : undefined;
            const queuedDesk = findDeskQueueBooking(apt);
            const isSelected = selectedIds.includes(apt.id);
            const dispatchedTime = dispatchedIds[apt.id];
            const isToday = apt.appointmentDate === todayIso;

            const statusBadgeStyle =
              apt.status === 'pending'
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : apt.status === 'confirmed'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : apt.status === 'completed'
                    ? 'bg-[#F3EEFC] text-[#5B21B6] border-[#D5C7F2]'
                    : 'bg-red-50 text-red-700 border-red-200';

            return (
              <div
                key={apt.id}
                className={`bg-white border rounded-2xl p-5 sm:p-6 space-y-4 transition-colors ${
                  apt.status === 'pending'
                    ? 'border-amber-300/90 shadow-xs'
                    : 'border-[#E5DDF5]'
                }`}
              >
                {/* Header & Action Controls */}
                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {apt.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => toggleSelect(apt.id)}
                        aria-label={`Select booking ${apt.bookingCode}`}
                        className="mt-1 text-[#5B21B6] shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-[#9A8DB2]" />
                        )}
                      </button>
                    )}

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#23084E] tabular-nums">
                          {apt.bookingCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold capitalize ${statusBadgeStyle}`}
                        >
                          {apt.status === 'pending' ? 'Pending Confirmation' : apt.status}
                        </span>
                        {isToday && (
                          <span className="px-2 py-0.5 rounded-md bg-[#23084E] text-white text-[10px] font-semibold uppercase tracking-wide">
                            Today
                          </span>
                        )}
                        <span className="font-mono text-[#4D3F68] tabular-nums">
                          Pain {apt.painScore}/10
                        </span>
                        {apt.isPostFracture && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            Post-Fracture Care
                          </span>
                        )}
                        {dispatchedTime && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            WhatsApp Ready ({dispatchedTime})
                          </span>
                        )}
                        {queuedDesk && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F3EEFC] border border-[#D5C7F2] text-[#5B21B6] text-[11px] font-semibold">
                            <UserCheck className="w-3 h-3" />
                            In Queue ({queuedDesk.bookingCode})
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-lg font-bold text-[#23084E]">
                        {apt.patientName}{' '}
                        <span className="font-normal text-[#4D3F68]">— {apt.serviceTitle}</span>
                      </h3>

                      <div className="text-xs text-[#4D3F68] font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-[#23084E]">
                          {apt.appointmentDate} · {apt.timeSlot}
                        </span>
                        <span>{apt.patientPhone}</span>
                        {apt.patientEmail && <span>{apt.patientEmail}</span>}
                      </div>

                      {/* Returning / Already-Treated Patient Auto-Identification Banner */}
                      {linkedPt && (
                        <div className="mt-2 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-emerald-950">
                            <History className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span className="font-semibold">
                              Returning Patient ({linkedPt.patientCode})
                            </span>
                            {ptSummary && (
                              <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                                · {ptSummary.totalVisits} Visits · Last:{' '}
                                {ptSummary.lastVisitRelative} · Sessions {linkedPt.completedSessions}/
                                {linkedPt.totalSessions}
                                {ptSummary.outstandingDue > 0
                                  ? ` · Due ${formatMoney(currency, ptSummary.outstandingDue)}`
                                  : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenLastHistory(linkedPt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#23084E] hover:bg-[#170536] text-white text-[11px] font-semibold"
                            >
                              <History className="w-3 h-3" />
                              Last History
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenFullProfile(linkedPt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 text-emerald-900 text-[11px] font-semibold"
                            >
                              <Eye className="w-3 h-3" />
                              360° Details
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Primary Workflow Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {apt.status === 'pending' && (
                      <button
                        type="button"
                        disabled={confirmingId === apt.id}
                        onClick={() => void updateAppointmentStatus(apt, 'confirmed')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {confirmingId === apt.id
                            ? 'Confirming...'
                            : 'Confirm & Send WhatsApp'}
                        </span>
                      </button>
                    )}

                    {(apt.status === 'confirmed' || apt.status === 'completed') && (
                      <button
                        type="button"
                        onClick={() =>
                          openWhatsAppDispatchList(
                            [{ apt, template: 'confirmed', statusOverride: apt.status }],
                            true
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{dispatchedTime ? 'Resend WhatsApp' : 'WhatsApp Ticket'}</span>
                      </button>
                    )}

                    {apt.status !== 'cancelled' && !queuedDesk && (
                      <button
                        type="button"
                        disabled={admittingId === apt.id}
                        onClick={async () => {
                          setAdmittingId(apt.id);
                          await syncAppointmentToDesk(apt);
                          setAdmittingId(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold rounded-lg border border-[#D5C7F2]"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>
                          {admittingId === apt.id ? 'Admitting...' : 'Admit to Queue'}
                        </span>
                      </button>
                    )}

                    {(apt.status === 'pending' || apt.status === 'confirmed') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updateAppointmentStatus(apt, 'completed')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#23084E] text-white text-xs font-semibold rounded-lg hover:bg-[#170536]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateAppointmentStatus(apt, 'cancelled')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E5DDF5] text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAptEditError(null);
                        setEditingAppointment(apt);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold rounded-lg"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAppointment(apt)}
                      aria-label={`Delete appointment ${apt.bookingCode}`}
                      className="p-2 bg-white border border-red-200 hover:bg-red-50 text-red-700 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {apt.notes && (
                  <p className="text-xs text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3">
                    <strong className="text-[#23084E]">Patient Concern / Notes:</strong> {apt.notes}
                  </p>
                )}

                {/* Clinical Quick Actions + Clinic Notes */}
                <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-2 border-t border-[#E5DDF5]/80">
                  <div className="flex flex-1 gap-2">
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.clinicNotesMax}
                      value={noteDraft}
                      onChange={(e) =>
                        setEditingNotes((prev) => ({
                          ...prev,
                          [apt.id]: e.target.value,
                        }))
                      }
                      placeholder="Add clinic confirmation / X-ray / physiotherapy note (visible on patient pass)..."
                      className="flex-1 px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                    />
                    <button
                      type="button"
                      disabled={savingNoteId === apt.id}
                      onClick={() => void saveClinicNotes(apt)}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#23084E] rounded-lg whitespace-nowrap"
                    >
                      {savingNoteId === apt.id ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>

                  {/* Direct Clinical & Billing Shortcuts */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {linkedPt && (
                      <>
                        <button
                          type="button"
                          onClick={() => onJumpToAssessment(linkedPt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] rounded-lg"
                        >
                          <ClipboardCheck className="w-3 h-3 text-[#5B21B6]" />
                          Assessment
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToClinical(linkedPt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] rounded-lg"
                        >
                          <Stethoscope className="w-3 h-3 text-[#5B21B6]" />
                          SOAP
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedPt) {
                          onJumpToBill(linkedPt);
                        } else {
                          onSelectBillingPrefill(apt, linkedPt);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#5B21B6] hover:bg-[#4C1D95] text-white rounded-lg"
                    >
                      <Receipt className="w-3 h-3" />
                      Bill Patient
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit / Reschedule Online Appointment Modal */}
      {editingAppointment && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#23084E]">
                Edit / Reschedule Online Booking · {editingAppointment.bookingCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditingAppointment(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {aptEditError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{aptEditError}</span>
              </div>
            )}
            <form onSubmit={(e) => void handleSaveEditedAppointment(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Patient Name</label>
                  <input
                    type="text"
                    required
                    value={editingAppointment.patientName}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, patientName: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={editingAppointment.patientPhone}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, patientPhone: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={editingAppointment.patientEmail}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, patientEmail: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editingAppointment.status}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a
                          ? {
                              ...a,
                              status: e.target.value as AppointmentRecord['status'],
                            }
                          : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Appointment Date</label>
                  <input
                    type="date"
                    required
                    value={editingAppointment.appointmentDate}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, appointmentDate: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Time Slot</label>
                  <select
                    value={editingAppointment.slotKey}
                    onChange={(e) => {
                      const slot = slotOptions.find((s) => s.slotKey === e.target.value);
                      setEditingAppointment((a) =>
                        a
                          ? {
                              ...a,
                              slotKey: e.target.value,
                              timeSlot: slot?.label || a.timeSlot,
                            }
                          : a
                      );
                    }}
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {slotOptions.map((s) => (
                      <option key={s.slotKey} value={s.slotKey}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Service Discipline</label>
                  <select
                    value={editingAppointment.serviceId}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, serviceId: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    {cms.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Pain Score (1-10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editingAppointment.painScore}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a
                          ? {
                              ...a,
                              painScore: Math.min(
                                10,
                                Math.max(1, Number(e.target.value) || 1)
                              ),
                            }
                          : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingAppointment.isPostFracture}
                      onChange={(e) =>
                        setEditingAppointment((a) =>
                          a ? { ...a, isPostFracture: e.target.checked } : a
                        )
                      }
                      className="w-4 h-4 accent-[#5B21B6]"
                    />
                    <span>Post-Fracture Care</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Patient Notes</label>
                  <textarea
                    rows={2}
                    value={editingAppointment.notes}
                    onChange={(e) =>
                      setEditingAppointment((a) => (a ? { ...a, notes: e.target.value } : a))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Clinic Assessment Notes</label>
                  <textarea
                    rows={2}
                    value={editingAppointment.clinicNotes}
                    onChange={(e) =>
                      setEditingAppointment((a) =>
                        a ? { ...a, clinicNotes: e.target.value } : a
                      )
                    }
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAppointment(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-60 text-white font-semibold"
                >
                  {savingEdit ? 'Saving...' : 'Save Appointment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Online Appointment Confirmation */}
      {confirmDeleteAppointment && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              Delete Online Booking?
            </h3>
            <p className="text-xs text-[#4D3F68] leading-relaxed">
              Permanently delete booking <strong>{confirmDeleteAppointment.bookingCode}</strong> for{' '}
              <strong>{confirmDeleteAppointment.patientName}</strong> (
              {confirmDeleteAppointment.appointmentDate} · {confirmDeleteAppointment.timeSlot})?
              This also releases the slot lock if still active.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingAptBusy}
                onClick={() => setConfirmDeleteAppointment(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAptBusy}
                onClick={() => void handleDeleteAppointment()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {deletingAptBusy ? 'Deleting...' : 'Delete Booking'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Automatic WhatsApp Confirmation Ticket Dispatcher Modal (Single & Batch Queue) */}
      {activeWhatsappEntry && (
        <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl my-auto">
            {/* Header */}
            <div className="bg-gradient-to-r from-[#23084E] to-emerald-700 text-white px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100">
                    Clinic Confirmed · Automatic WhatsApp Ticket Dispatch
                    {whatsappQueue.length > 1
                      ? ` (${whatsappQueueIdx + 1} of ${whatsappQueue.length})`
                      : ''}
                  </div>
                  <h3 className="font-display text-base font-bold truncate">
                    {activeWhatsappEntry.pass.bookingCode} —{' '}
                    {activeWhatsappEntry.pass.patientName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappQueue([])}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                aria-label="Close WhatsApp ticket dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-xs">
              {/* Batch Navigator when confirming multiple bookings */}
              {whatsappQueue.length > 1 && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  <button
                    type="button"
                    disabled={whatsappQueueIdx === 0}
                    onClick={() => {
                      setWhatsappQueueIdx((i) => Math.max(0, i - 1));
                      setWhatsappCopied(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] bg-white disabled:opacity-40 font-semibold"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-mono font-semibold text-[#23084E] tabular-nums">
                    Ticket {whatsappQueueIdx + 1} / {whatsappQueue.length}
                  </span>
                  <button
                    type="button"
                    disabled={whatsappQueueIdx >= whatsappQueue.length - 1}
                    onClick={() => {
                      setWhatsappQueueIdx((i) => Math.min(whatsappQueue.length - 1, i + 1));
                      setWhatsappCopied(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] bg-white disabled:opacity-40 font-semibold"
                  >
                    Next Patient
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Confirmation Banner */}
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Confirmed for{' '}
                  <strong>{activeWhatsappEntry.pass.appointmentDate}</strong> at{' '}
                  <strong>{activeWhatsappEntry.pass.timeSlot}</strong> (
                  {activeWhatsappEntry.pass.serviceTitle}).
                </span>
                <span className="font-mono font-bold shrink-0">
                  {formatWhatsAppNumber(activeWhatsappEntry.phone)
                    ? `+${formatWhatsAppNumber(activeWhatsappEntry.phone)}`
                    : 'Enter Phone'}
                </span>
              </div>

              {/* Quick Template Selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#4D3F68] mr-1">Template:</span>
                {(
                  [
                    { id: 'confirmed', label: 'Confirmation Ticket' },
                    { id: 'reminder', label: 'Same-Day Reminder' },
                    { id: 'post_fracture', label: 'Post-Fracture Prep' },
                    { id: 'reschedule', label: 'Reschedule Notice' },
                  ] as const
                ).map((tpl) => {
                  const active = activeWhatsappEntry.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const updatedMsg = buildTemplateMessage(
                          activeWhatsappEntry.pass,
                          activeWhatsappEntry.appointment,
                          tpl.id
                        );
                        setWhatsappQueue((prev) =>
                          prev.map((item, idx) =>
                            idx === whatsappQueueIdx
                              ? { ...item, template: tpl.id, message: updatedMsg }
                              : item
                          )
                        );
                        setWhatsappCopied(false);
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#23084E] text-white border-[#23084E]'
                          : 'bg-[#FAF8FF] text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                {/* Phone + Message Editor */}
                <div className="md:col-span-8 space-y-3">
                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">
                      Patient WhatsApp Phone Number
                    </label>
                    <input
                      type="tel"
                      value={activeWhatsappEntry.phone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWhatsappQueue((prev) =>
                          prev.map((item, idx) =>
                            idx === whatsappQueueIdx ? { ...item, phone: val } : item
                          )
                        );
                      }}
                      placeholder="+91 98400 00000"
                      className="w-full px-3.5 py-2 font-mono text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#23084E] mb-1">
                      WhatsApp Ticket Message (Auto-Copied &amp; Editable)
                    </label>
                    <textarea
                      rows={8}
                      value={activeWhatsappEntry.message}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWhatsappQueue((prev) =>
                          prev.map((item, idx) =>
                            idx === whatsappQueueIdx ? { ...item, message: val } : item
                          )
                        );
                      }}
                      className="w-full px-3.5 py-2.5 font-mono text-[11px] leading-relaxed bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                    />
                  </div>
                </div>

                {/* Scannable Clinic Phone WhatsApp QR */}
                <div className="md:col-span-4 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 flex flex-col items-center text-center space-y-2">
                  <div className="text-[11px] font-bold text-[#23084E]">
                    Scan with Clinic WhatsApp Phone
                  </div>
                  {whatsappQrDataUrl ? (
                    <img
                      src={whatsappQrDataUrl}
                      alt="WhatsApp Direct Send QR"
                      className="w-40 h-40 rounded-lg border border-[#E5DDF5] bg-white p-1.5"
                    />
                  ) : (
                    <div className="w-40 h-40 rounded-lg bg-white border border-[#E5DDF5] flex items-center justify-center text-[11px] text-[#4D3F68]">
                      Generating QR...
                    </div>
                  )}
                  <p className="text-[10px] text-[#4D3F68] leading-relaxed">
                    Scan with the clinic&apos;s mobile camera to open WhatsApp directly with this patient &amp; ticket pre-filled.
                  </p>
                </div>
              </div>

              {/* Primary Send + Copy Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={buildWhatsAppTicketUrl(
                    activeWhatsappEntry.phone,
                    activeWhatsappEntry.message
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => markDispatched(activeWhatsappEntry.appointment.id)}
                  className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open WhatsApp &amp; Send Ticket</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(activeWhatsappEntry.message);
                    markDispatched(activeWhatsappEntry.appointment.id);
                    setWhatsappCopied(true);
                    window.setTimeout(() => setWhatsappCopied(false), 2200);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-[#23084E]"
                >
                  <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
                  <span>{whatsappCopied ? 'Copied!' : 'Copy Ticket'}</span>
                </button>
              </div>

              {/* Ticket Download + Queue Advance Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5DDF5]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingTicketAsset}
                    onClick={() => {
                      setDownloadingTicketAsset(true);
                      void downloadAppointmentPassPng(activeWhatsappEntry.pass).finally(() =>
                        setDownloadingTicketAsset(false)
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] font-semibold text-[#5B21B6]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Ticket PNG
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTicketAsset}
                    onClick={() => {
                      setDownloadingTicketAsset(true);
                      void downloadAppointmentTicketPdf(activeWhatsappEntry.pass).finally(() =>
                        setDownloadingTicketAsset(false)
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#23084E] hover:bg-[#170536] font-semibold text-white"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Download Ticket PDF
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {whatsappQueueIdx < whatsappQueue.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        markDispatched(activeWhatsappEntry.appointment.id);
                        const nextIdx = whatsappQueueIdx + 1;
                        setWhatsappQueueIdx(nextIdx);
                        const nextMsg = whatsappQueue[nextIdx]?.message;
                        if (nextMsg) {
                          void navigator.clipboard?.writeText(nextMsg).catch(() => undefined);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      Mark Sent &amp; Next →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        markDispatched(activeWhatsappEntry.appointment.id);
                        setWhatsappQueue([]);
                      }}
                      className="px-4 py-2 rounded-lg border border-[#E5DDF5] font-semibold text-[#4D3F68] hover:border-[#5B21B6]"
                    >
                      Done
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
