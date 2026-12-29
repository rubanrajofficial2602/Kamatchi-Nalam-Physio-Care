import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  QrCode,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AppointmentPassCard, AppointmentPassModal } from './AppointmentPassCard';
import { PhysioLoader } from './PhysioLoader';
import { AppointmentPassData } from '../lib/appointmentPass';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Language,
} from '../data/clinicData';
import { ManagedService, ManagedTimeSlot } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';
import {
  db,
  handleFirestoreError,
  OperationType,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { useFirebase } from '../contexts/FirebaseContext';

export interface SlotLockRecord {
  id: string;
  appointmentDate: string;
  timeSlot: string;
  slotKey: string;
  lockType: 'booked' | 'blocked';
  appointmentId: string;
  reason: string;
}

export interface AppointmentRecord {
  id: string;
  bookingCode: string;
  userId: string;
  patientName: string;
  patientPhone: string;
  patientEmail: string;
  serviceId: string;
  serviceTitle: string;
  appointmentDate: string;
  timeSlot: string;
  slotKey: string;
  painScore: number;
  isPostFracture: boolean;
  language: Language;
  notes: string;
  clinicNotes: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  createdAt?: { toMillis?: () => number };
}

interface BookingSectionProps {
  lang: Language;
  t: UITranslations;
  services: ManagedService[];
  timeSlots: ManagedTimeSlot[];
  selectedServiceId: string;
  onChangeServiceId: (id: string) => void;
  painScore: number;
  onChangePainScore: (val: number) => void;
  isPostFracture: boolean;
  onChangePostFracture: (val: boolean) => void;
  clinicInfo?: {
    brandName: string;
    specialistName: string;
    clinicAddress: string;
    clinicPhone: string;
    logoUrl?: string;
  };
}

function getClinicDates(daysCount = 14): { iso: string; dayLabel: string; dateLabel: string }[] {
  const results: { iso: string; dayLabel: string; dateLabel: string }[] = [];
  const cursor = new Date();
  while (results.length < daysCount) {
    // Clinic operates Mon–Sat (0 = Sunday)
    if (cursor.getDay() !== 0) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getDate()).padStart(2, '0');
      const iso = `${yyyy}-${mm}-${dd}`;
      const dayLabel = cursor.toLocaleDateString('en-US', { weekday: 'short' });
      const dateLabel = cursor.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      results.push({ iso, dayLabel, dateLabel });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return results;
}

function generateBookingCode(): string {
  const yr = new Date().getFullYear();
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `KN-${yr}-${suffix}`;
}

export function BookingSection({
  lang,
  t,
  services,
  timeSlots,
  selectedServiceId,
  onChangeServiceId,
  painScore,
  onChangePainScore,
  isPostFracture,
  onChangePostFracture,
  clinicInfo,
}: BookingSectionProps) {
  const activeServices = useMemo(
    () => services.filter((s) => s.active !== false),
    [services]
  );
  const enabledSlots = useMemo(
    () => timeSlots.filter((s) => s.enabled !== false),
    [timeSlots]
  );
  const { user, authReady, signInWithGoogle } = useFirebase();
  const availableDates = useMemo(() => getClinicDates(12), []);
  const [selectedDate, setSelectedDate] = useState<string>(availableDates[0].iso);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('');
  const [patientName, setPatientName] = useState<string>('');
  const [patientPhone, setPatientPhone] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [slotLocks, setSlotLocks] = useState<SlotLockRecord[]>([]);
  const [deskLocks, setDeskLocks] = useState<SlotLockRecord[]>([]);
  const [myAppointments, setMyAppointments] = useState<AppointmentRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] =
    useState<AppointmentPassData | null>(null);
  const [activeModalPass, setActiveModalPass] =
    useState<AppointmentPassData | null>(null);

  const resolvedClinicInfo = useMemo(
    () => ({
      brandName: clinicInfo?.brandName || t.brandName,
      specialistName: clinicInfo?.specialistName || t.specialist.name,
      clinicAddress: clinicInfo?.clinicAddress || t.specialist.locationValue,
      clinicPhone: clinicInfo?.clinicPhone || t.specialist.phoneValue,
      logoUrl: clinicInfo?.logoUrl,
    }),
    [clinicInfo, t]
  );

  // Pre-fill display name once signed in if blank
  useEffect(() => {
    if (user?.displayName && !patientName) {
      setPatientName(user.displayName.slice(0, VALIDATION_LIMITS.patientNameMax));
    }
  }, [user, patientName]);

  // Live listen to PII-free slotLocks for availability display
  useEffect(() => {
    const locksQuery = query(
      collection(db, 'slotLocks'),
      where('lockType', 'in', ['booked', 'blocked']),
      limit(150)
    );
    const unsubscribe = onSnapshot(
      locksQuery,
      (snap) => {
        const items: SlotLockRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SlotLockRecord, 'id'>),
        }));
        setSlotLocks(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'slotLocks');
      }
    );
    return () => unsubscribe();
  }, []);

  // Sync PII-free walk-in bookings & desk holds from Clinic Desk portal
  useEffect(() => {
    let active = true;
    const loadDeskLocks = () => {
      fetch('/api/public/desk-slot-locks')
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: {
              locks?: {
                appointmentDate: string;
                slotKey: string;
                lockType: 'booked' | 'blocked';
              }[];
            } | null
          ) => {
            if (!active || !data || !Array.isArray(data.locks)) return;
            setDeskLocks(
              data.locks.map((l) => ({
                id: `desk_${l.appointmentDate}_${l.slotKey}`,
                appointmentDate: l.appointmentDate,
                timeSlot: '',
                slotKey: l.slotKey,
                lockType: l.lockType,
                appointmentId: 'desk',
                reason: 'Clinic Desk',
              }))
            );
          }
        )
        .catch(() => {
          // Ignore transient desk lock poll error
        });
    };
    loadDeskLocks();
    const timer = window.setInterval(() => {
      if (!document.hidden) loadDeskLocks();
    }, 120000);
    const onVisibility = () => {
      if (!document.hidden) loadDeskLocks();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [selectedDate]);

  // Live listen to signed-in patient's own appointments
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setMyAppointments([]);
      return;
    }

    const myQuery = query(
      collection(db, 'appointments'),
      where('userId', '==', uid),
      limit(25)
    );

    const unsubscribe = onSnapshot(
      myQuery,
      (snap) => {
        const items: AppointmentRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppointmentRecord, 'id'>),
        }));
        items.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setMyAppointments(items);
        if (items[0]?.patientPhone) {
          setPatientPhone((prev) => prev || items[0].patientPhone);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'appointments');
      }
    );
    return () => unsubscribe();
  }, [authReady, uid]);

  const dateLockMap = useMemo(() => {
    const map: Record<string, SlotLockRecord> = {};
    for (const lock of [...deskLocks, ...slotLocks]) {
      if (lock.appointmentDate === selectedDate) {
        map[lock.slotKey] = lock;
      }
    }
    return map;
  }, [deskLocks, slotLocks, selectedDate]);

  // Clear selectedSlotKey if that slot became locked on date change
  useEffect(() => {
    if (selectedSlotKey && dateLockMap[selectedSlotKey]) {
      setSelectedSlotKey('');
    }
  }, [dateLockMap, selectedSlotKey]);

  const activeService =
    activeServices.find((s) => s.id === selectedServiceId) || activeServices[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = patientName.trim();
    const trimmedPhone = patientPhone.trim();
    const trimmedNotes = notes.trim().slice(0, VALIDATION_LIMITS.notesMax);

    if (!selectedSlotKey) {
      setFormError('Please choose an available clinic time slot.');
      return;
    }
    if (
      trimmedName.length < VALIDATION_LIMITS.patientNameMin ||
      trimmedName.length > VALIDATION_LIMITS.patientNameMax
    ) {
      setFormError('Please enter a valid patient name (2–100 characters).');
      return;
    }
    if (
      trimmedPhone.length < VALIDATION_LIMITS.patientPhoneMin ||
      trimmedPhone.length > VALIDATION_LIMITS.patientPhoneMax ||
      !VALIDATION_LIMITS.patientPhonePattern.test(trimmedPhone)
    ) {
      setFormError('Please enter a valid phone number (digits, +, -, spaces only).');
      return;
    }

    setSubmitting(true);
    try {
      let currentUser = user;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) {
          setSubmitting(false);
          return;
        }
      }

      const slotOption = enabledSlots.find((s) => s.slotKey === selectedSlotKey);
      if (!slotOption || !activeService) {
        setFormError('Invalid time slot or service selected.');
        setSubmitting(false);
        return;
      }

      const slotDocId = `${selectedDate}_${slotOption.slotKey}`;
      const existingLockSnap = await getDoc(doc(db, 'slotLocks', slotDocId));
      if (existingLockSnap.exists()) {
        setFormError('That time slot was just reserved. Please select another open slot.');
        setSelectedSlotKey('');
        setSubmitting(false);
        return;
      }

      const appointmentRef = doc(collection(db, 'appointments'));
      const slotLockRef = doc(db, 'slotLocks', slotDocId);
      const bookingCode = generateBookingCode();

      const batch = writeBatch(db);
      batch.set(appointmentRef, {
        bookingCode,
        userId: currentUser.uid,
        patientName: trimmedName,
        patientPhone: trimmedPhone,
        patientEmail: (currentUser.email || '').slice(0, VALIDATION_LIMITS.patientEmailMax),
        serviceId: activeService.id,
        serviceTitle: activeService.title.en.slice(0, 120),
        appointmentDate: selectedDate,
        timeSlot: slotOption.label,
        slotKey: slotOption.slotKey,
        painScore: Math.min(10, Math.max(1, Math.round(painScore))),
        isPostFracture,
        language: lang,
        notes: trimmedNotes,
        clinicNotes: '',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(slotLockRef, {
        appointmentDate: selectedDate,
        timeSlot: slotOption.label,
        slotKey: slotOption.slotKey,
        lockType: 'booked',
        appointmentId: appointmentRef.id,
        reason: 'Patient Booking',
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      setConfirmedBooking({
        bookingCode,
        patientName: trimmedName,
        patientPhone: trimmedPhone,
        serviceTitle: activeService.title[lang],
        appointmentDate: selectedDate,
        timeSlot: slotOption.label,
        painScore: Math.min(10, Math.max(1, Math.round(painScore))),
        isPostFracture,
        status: 'pending',
        ...resolvedClinicInfo,
      });
      setSelectedSlotKey('');
      setNotes('');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'appointments');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAppointment = async (apt: AppointmentRecord) => {
    setCancellingId(apt.id);
    try {
      const slotDocId = `${apt.appointmentDate}_${apt.slotKey}`;
      const lockSnap = await getDoc(doc(db, 'slotLocks', slotDocId));
      const batch = writeBatch(db);
      batch.update(doc(db, 'appointments', apt.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      if (lockSnap.exists()) {
        batch.delete(doc(db, 'slotLocks', slotDocId));
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `appointments/${apt.id}`);
    } finally {
      setCancellingId(null);
    }
  };

  const morningSlots = enabledSlots.filter((s) => s.session === 'morning');
  const eveningSlots = enabledSlots.filter((s) => s.session === 'evening');
  const openSlotsCount = enabledSlots.filter(
    (s) => !dateLockMap[s.slotKey]
  ).length;

  return (
    <section
      id="booking"
      className="scroll-mt-20 py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-2xl mb-12"
      >
        <p className="text-xs font-semibold text-[#5B21B6] tracking-wide mb-2">
          {t.booking.eyebrow}
        </p>
        <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] text-balance mb-3">
          {t.booking.heading}
        </h2>
        <p className="text-base text-[#4D3F68] leading-relaxed">
          {t.booking.subheading}
        </p>
      </motion.div>

      <AnimatePresence mode="wait">
        {confirmedBooking ? (
          <motion.div
            key="booking-confirmed"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            <div className="flex items-center gap-2.5 text-[#5B21B6] font-semibold text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{t.booking.confirmedTitle} — {t.booking.confirmedDesc}</span>
            </div>
            <AppointmentPassCard
              pass={confirmedBooking}
              t={t}
              secondaryAction={{
                label: t.booking.bookAnother,
                onClick: () => setConfirmedBooking(null),
              }}
            />
          </motion.div>
        ) : (
          <motion.form
            key="booking-form"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            onSubmit={(e) => void handleSubmit(e)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          >
            {/* Left Column: Service, Date, Live Slot Matrix */}
            <div className="lg:col-span-7 bg-white border border-[#E5DDF5] rounded-3xl p-5 sm:p-8 space-y-8 shadow-sm shadow-[#23084E]/5">
              {/* Step 1: Service Select */}
              <div>
                <label
                  htmlFor="booking-service-select"
                  className="block text-sm font-semibold text-[#170F26] mb-3"
                >
                  {t.booking.stepService}
                </label>
                <select
                  id="booking-service-select"
                  value={selectedServiceId}
                  onChange={(e) => onChangeServiceId(e.target.value)}
                  className="w-full px-4 py-3 text-sm font-medium text-[#170F26] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6] transition-colors"
                >
                  {activeServices.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.number}. {service.title[lang]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Step 2: Date Picker */}
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#170F26] mb-3">
                  <Calendar className="w-4 h-4 text-[#5B21B6]" />
                  <span>{t.booking.stepDate}</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {availableDates.map((d) => {
                    const active = d.iso === selectedDate;
                    return (
                      <motion.button
                        key={d.iso}
                        type="button"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        onClick={() => setSelectedDate(d.iso)}
                        className={`py-2.5 px-2 rounded-xl border text-center transition-colors ${
                          active
                            ? 'bg-[#23084E] text-white border-[#23084E]'
                            : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                        }`}
                      >
                        <div
                          className={`text-[11px] font-medium ${
                            active ? 'text-purple-200' : 'text-[#4D3F68]'
                          }`}
                        >
                          {d.dayLabel}
                        </div>
                        <div className="font-mono text-xs font-semibold tabular-nums">
                          {d.dateLabel}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Live Slot Matrix */}
              <div>
                <div className="flex items-center justify-between gap-2 text-sm font-semibold text-[#170F26] mb-4">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#5B21B6]" />
                    <span>{t.booking.stepSlots}</span>
                  </div>
                  <span className="font-mono text-xs font-medium text-[#5B21B6] tabular-nums">
                    {openSlotsCount} / {enabledSlots.length} {t.booking.slotAvailable}
                  </span>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-[#4D3F68] mb-2">
                      {t.booking.morning}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                      {morningSlots.map((slot) => {
                        const lock = dateLockMap[slot.slotKey];
                        const disabled = Boolean(lock);
                        const isSelected = selectedSlotKey === slot.slotKey;

                        return (
                          <motion.button
                            key={slot.slotKey}
                            type="button"
                            disabled={disabled}
                            whileHover={disabled ? undefined : { y: -1 }}
                            whileTap={disabled ? undefined : { scale: 0.96 }}
                            transition={{ duration: 0.14 }}
                            onClick={() => setSelectedSlotKey(slot.slotKey)}
                            className={`p-2.5 rounded-xl border text-left transition-colors min-h-[52px] ${
                              disabled
                                ? 'bg-[#F3EEFC]/60 border-[#E5DDF5] text-[#9A8DB2] cursor-not-allowed'
                                : isSelected
                                ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                                : 'bg-white border-[#E5DDF5] text-[#170F26] hover:border-[#5B21B6]'
                            }`}
                          >
                            <div className="font-mono text-xs font-semibold tabular-nums">
                              {slot.label}
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                disabled
                                  ? 'text-[#9A8DB2]'
                                  : isSelected
                                  ? 'text-purple-100'
                                  : 'text-[#5B21B6]'
                              }`}
                            >
                              {lock
                                ? lock.lockType === 'blocked'
                                  ? t.booking.slotBlocked
                                  : t.booking.slotBooked
                                : t.booking.slotAvailable}
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[#4D3F68] mb-2">
                      {t.booking.evening}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                      {eveningSlots.map((slot) => {
                        const lock = dateLockMap[slot.slotKey];
                        const disabled = Boolean(lock);
                        const isSelected = selectedSlotKey === slot.slotKey;

                        return (
                          <motion.button
                            key={slot.slotKey}
                            type="button"
                            disabled={disabled}
                            whileHover={disabled ? undefined : { y: -1 }}
                            whileTap={disabled ? undefined : { scale: 0.96 }}
                            transition={{ duration: 0.14 }}
                            onClick={() => setSelectedSlotKey(slot.slotKey)}
                            className={`p-2.5 rounded-xl border text-left transition-colors min-h-[52px] ${
                              disabled
                                ? 'bg-[#F3EEFC]/60 border-[#E5DDF5] text-[#9A8DB2] cursor-not-allowed'
                                : isSelected
                                ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                                : 'bg-white border-[#E5DDF5] text-[#170F26] hover:border-[#5B21B6]'
                            }`}
                          >
                            <div className="font-mono text-xs font-semibold tabular-nums">
                              {slot.label}
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                disabled
                                  ? 'text-[#9A8DB2]'
                                  : isSelected
                                  ? 'text-purple-100'
                                  : 'text-[#5B21B6]'
                              }`}
                            >
                              {lock
                                ? lock.lockType === 'blocked'
                                  ? t.booking.slotBlocked
                                  : t.booking.slotBooked
                                : t.booking.slotAvailable}
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Patient Details & Confirmation */}
            <div className="lg:col-span-5 bg-white border border-[#E5DDF5] rounded-3xl p-6 sm:p-8 space-y-5 shadow-sm shadow-[#23084E]/5">
              <h3 className="text-sm font-semibold text-[#170F26]">
                {t.booking.patientDetails}
              </h3>

              <div>
                <label
                  htmlFor="booking-patient-name"
                  className="block text-xs font-medium text-[#4D3F68] mb-1.5"
                >
                  {t.booking.fullName}
                </label>
                <input
                  id="booking-patient-name"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.patientNameMax}
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="e.g. Arvind Subramanian"
                  className="w-full px-3.5 py-2.5 text-sm text-[#170F26] bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6] transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="booking-patient-phone"
                  className="block text-xs font-medium text-[#4D3F68] mb-1.5"
                >
                  {t.booking.phoneNumber}
                </label>
                <input
                  id="booking-patient-phone"
                  type="tel"
                  required
                  maxLength={VALIDATION_LIMITS.patientPhoneMax}
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="+91 98400 00000"
                  className="w-full px-3.5 py-2.5 text-sm text-[#170F26] bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6] font-mono transition-colors"
                />
              </div>

              <div className="pt-1">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="booking-pain-slider" className="font-medium text-[#4D3F68]">
                    {t.booking.painScoreLabel}
                  </label>
                  <span className="font-mono font-semibold text-[#5B21B6] tabular-nums">
                    {painScore} / 10
                  </span>
                </div>
                <input
                  id="booking-pain-slider"
                  type="range"
                  min={1}
                  max={10}
                  value={painScore}
                  onChange={(e) => onChangePainScore(Number(e.target.value))}
                  className="w-full accent-[#5B21B6] cursor-pointer"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#170F26] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPostFracture}
                  onChange={(e) => onChangePostFracture(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#5B21B6] rounded shrink-0"
                />
                <span>{t.booking.postFractureCheck}</span>
              </label>

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block text-xs font-medium text-[#4D3F68] mb-1.5"
                >
                  {t.booking.notesLabel}
                </label>
                <textarea
                  id="booking-notes"
                  rows={3}
                  maxLength={VALIDATION_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.booking.notesPlaceholder}
                  className="w-full px-3.5 py-2.5 text-sm text-[#170F26] bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6] resize-none transition-colors"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {submitting ? (
                <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-2">
                  <PhysioLoader compact label={t.booking.submittingBtn} />
                </div>
              ) : (
                <motion.button
                  type="submit"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="w-full px-5 py-3.5 bg-gradient-to-r from-[#5B21B6] to-[#6D28D9] hover:from-[#4C1D95] hover:to-[#5B21B6] text-white text-sm font-semibold rounded-xl shadow-sm transition-all min-h-[44px]"
                >
                  {user ? t.booking.confirmBtn : t.booking.signInConfirmBtn}
                </motion.button>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Patient's Scheduled Appointments Drawer/Panel */}
      {user && (
        <div id="my-bookings" className="scroll-mt-24 mt-12 pt-10 border-t border-[#E5DDF5]">
          <div className="flex items-center justify-between gap-4 mb-6">
            <h3 className="font-display text-xl font-bold text-[#170F26]">
              {t.booking.myBookingsTitle}
            </h3>
            <span className="text-xs text-[#4D3F68] font-mono">
              {user.email}
            </span>
          </div>

          {myAppointments.length === 0 ? (
            <p className="text-sm text-[#4D3F68] bg-white border border-[#E5DDF5] rounded-xl p-6">
              {t.booking.myBookingsEmpty}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myAppointments.map((apt, idx) => {
                const canCancel =
                  apt.status === 'pending' || apt.status === 'confirmed';
                return (
                  <motion.div
                    key={apt.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2) }}
                    className="bg-white border border-[#E5DDF5] rounded-xl p-5 flex flex-col justify-between shadow-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs mb-2">
                        <span className="font-mono font-semibold text-[#23084E] tabular-nums">
                          {apt.bookingCode}
                        </span>
                        <span
                          className={`font-semibold capitalize px-2 py-0.5 rounded-md border ${
                            apt.status === 'confirmed'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : apt.status === 'pending'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-[#FAF8FF] text-[#5B21B6] border-[#E5DDF5]'
                          }`}
                        >
                          {apt.status === 'confirmed'
                            ? 'Confirmed Ticket'
                            : apt.status === 'pending'
                              ? 'Awaiting Clinic Confirmation'
                              : apt.status}
                        </span>
                      </div>
                      <div className="font-display text-base font-bold text-[#170F26] mb-1">
                        {apt.serviceTitle}
                      </div>
                      <div className="font-mono text-xs text-[#4D3F68] tabular-nums mb-3">
                        {apt.appointmentDate} · {apt.timeSlot}
                      </div>
                      {apt.status === 'confirmed' && (
                        <div className="text-[11px] font-medium text-emerald-800 bg-emerald-50/70 border border-emerald-200 px-2.5 py-1.5 rounded-lg mb-3">
                          Confirmed by Clinic Desk · Ticket ready for WhatsApp &amp; QR Check-In
                        </div>
                      )}
                      {apt.clinicNotes && (
                        <p className="text-xs text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] p-2.5 rounded-lg mb-3">
                          Clinic Note: {apt.clinicNotes}
                        </p>
                      )}
                    </div>

                    {(canCancel || apt.status === 'completed') && (
                      <div className="pt-3 border-t border-[#E5DDF5] flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveModalPass({
                              bookingCode: apt.bookingCode,
                              patientName: apt.patientName,
                              patientPhone: apt.patientPhone,
                              serviceTitle: apt.serviceTitle,
                              appointmentDate: apt.appointmentDate,
                              timeSlot: apt.timeSlot,
                              painScore: apt.painScore,
                              isPostFracture: apt.isPostFracture,
                              status: apt.status,
                              ...resolvedClinicInfo,
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6] hover:text-[#23084E] transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          {apt.status === 'confirmed' ? 'Confirmed Ticket / WhatsApp' : t.pass.viewPassBtn}
                        </button>
                        {canCancel && (
                          <button
                            type="button"
                            disabled={cancellingId === apt.id}
                            onClick={() => void handleCancelAppointment(apt)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900 disabled:opacity-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.booking.cancelBooking}
                          </button>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AppointmentPassModal
        pass={activeModalPass}
        t={t}
        onClose={() => setActiveModalPass(null)}
      />
    </section>
  );
}
