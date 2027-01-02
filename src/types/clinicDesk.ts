export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'Insurance';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid' | 'void';
export type QueueStatus = 'waiting' | 'checked_in' | 'in_session' | 'completed' | 'cancelled';

export interface RegisteredPatient {
  id: string;
  patientCode: string; // e.g. KN-PT-0001
  fullName: string;
  dateOfBirth?: string; // YYYY-MM-DD (optional; auto-calculates age when provided)
  age: number;
  gender: 'Female' | 'Male' | 'Other';
  phone: string;
  email: string;
  address: string;
  referredBy: string;
  primaryCondition: string;
  serviceId: string;
  painScore: number;
  isPostFracture: boolean;
  medicalFlags: string;
  notes: string;
  packageName: string;
  totalSessions: number;
  completedSessions: number;
  registrationDate?: string; // YYYY-MM-DD
  lastVisitDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeskBookingRecord {
  id: string;
  bookingCode: string;
  patientId?: string;
  patientName: string;
  patientPhone: string;
  serviceId: string;
  serviceTitle: string;
  appointmentDate: string;
  timeSlot: string;
  slotKey: string;
  visitType: 'Walk-In' | 'Phone Desk' | 'Home Visit' | 'Follow-Up';
  queueStatus: QueueStatus;
  painScore: number;
  isPostFracture: boolean;
  notes: string;
  finalSubmitted?: boolean;
  finalSubmittedAt?: string;
  finalSubmittedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeskSlotBlock {
  id: string; // YYYY-MM-DD_slotKey
  appointmentDate: string;
  timeSlot: string;
  slotKey: string;
  reason: string;
  createdAt: string;
}

export interface InvoiceLineItem {
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface PatientPaymentEntry {
  id: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  recordedAt: string;
  recordedBy: string;
}

export interface PatientInvoiceRecord {
  id: string;
  invoiceNumber: string; // e.g. KN-INV-2026-0001
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  serviceId: string;
  serviceTitle: string;
  visitDate: string;
  dueDate?: string;
  packageType:
    | 'Single Session'
    | '5-Session Pack'
    | '10-Session Pack'
    | 'Assessment Only'
    | 'Home Visit'
    | 'Custom Plan';
  items: InvoiceLineItem[];
  subtotal: number;
  discountMode?: 'percent' | 'amount';
  discountPercent?: number;
  discountAmount: number;
  taxPercent?: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  referringDoctor?: string;
  initialReference?: string;
  notes: string;
  payments: PatientPaymentEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface RomMeasurement {
  joint: string;
  motion: string;
  measuredDeg: number;
  targetDeg: number;
}

export interface HomeExerciseItem {
  name: string;
  bodyPart?: string;
  category?: string;
  chainType?: 'OKC' | 'CKC' | 'Both' | 'N/A';
  sets: number;
  reps: number;
  holdSec: number;
  frequency: string;
  precaution: string;
}

export interface FunctionalStatusEntry {
  id: string;
  scaleId: string;
  scaleName: string;
  bodyRegion: string;
  finalScore: number;
  displayText: string;
  severity: 'minimal' | 'mild' | 'moderate' | 'severe' | 'critical';
  interpretationLabel: string;
  interpretationText: string;
  itemScores: Record<string, number>;
  notes?: string;
  recordedAt: string;
}

export interface PatientEducationRecord {
  rehabStage: string;
  selectedPillars: string[];
  patientGoals: string;
  impairmentBaseline: string;
  homeErgonomicsNote: string;
  customEducationText: string;
}

export interface ClinicalNoteRecord {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  visitDate: string;
  therapistName: string;
  painScore: number;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  nextFollowUpDate: string;
  romMeasurements: RomMeasurement[];
  homeExercises: HomeExerciseItem[];
  functionalStatus?: FunctionalStatusEntry[];
  patientEducation?: PatientEducationRecord;
  createdAt: string;
  updatedAt: string;
}

export type ExpenseCategory =
  | 'Consumables'
  | 'Equipment'
  | 'Utilities'
  | 'Staff Conveyance'
  | 'Rent & Facility'
  | 'Salary & Stipend'
  | 'Marketing'
  | 'Inventory Restock'
  | 'Other';

export interface DeskExpenseRecord {
  id: string;
  expenseDate: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paidVia: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
  recordedBy: string;
  createdAt: string;
  updatedAt?: string;
}

export type ClinicIncomeCategory =
  | 'Consultation'
  | 'Therapy Package'
  | 'Home Visit'
  | 'Equipment Sale'
  | 'Insurance Claim'
  | 'Other';

export interface ClinicIncomeRecord {
  id: string;
  incomeDate: string; // YYYY-MM-DD
  category: ClinicIncomeCategory;
  description: string;
  amount: number;
  receivedVia: PaymentMethod;
  reference: string;
  patientName?: string;
  recordedBy: string;
  createdAt: string;
  updatedAt?: string;
}

export type ClinicBillDueCategory =
  | 'Rent & Lease'
  | 'Electricity & Water'
  | 'Internet & Phone'
  | 'Equipment EMI / AMC'
  | 'Consumables & Vendor'
  | 'Staff Salary / Stipend'
  | 'Insurance & License'
  | 'Marketing & Software'
  | 'Tax / Compliance'
  | 'Other';

export type ClinicBillDueStatus = 'pending' | 'partial' | 'paid' | 'overdue';

export interface ClinicBillDuePayment {
  id: string;
  amount: number;
  paidDate: string;
  method: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
  reference: string;
  recordedBy: string;
}

export interface ClinicBillDueRecord {
  id: string;
  billRef: string;
  vendorName: string;
  category: ClinicBillDueCategory;
  description: string;
  billDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: ClinicBillDueStatus;
  recurring: 'One-Time' | 'Monthly' | 'Quarterly' | 'Yearly';
  notes: string;
  payments: ClinicBillDuePayment[];
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type InventoryCategory =
  | 'Consumables'
  | 'Electrotherapy'
  | 'Exercise Rehab'
  | 'Supports & Braces'
  | 'Linens & Hygiene'
  | 'Other';

export type InventoryUnit =
  | 'Units'
  | 'Boxes'
  | 'Bottles'
  | 'Rolls'
  | 'Packs'
  | 'Pairs'
  | 'Sets';

export interface ClinicInventoryItem {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  quantity: number;
  minStockLevel: number;
  unitCost: number;
  supplier: string;
  lastRestockedDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InitialAssessmentPdfDoc {
  url: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
}

export type PainDiagramSymbol =
  | 'aching'
  | 'numbness'
  | 'pins_needles'
  | 'burning'
  | 'stabbing'
  | 'throbbing';

export interface PainDiagramMark {
  id: string;
  symbol: PainDiagramSymbol;
  x: number;
  y: number;
}

export interface PainDiagramArrow {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PainDiagramPin {
  id: string;
  num: 1 | 2 | 3;
  x: number;
  y: number;
}

export interface PainVasLine {
  num: 1 | 2 | 3;
  label: string;
  value: number | null; // 0-100 mm
}

export interface DiagramStroke {
  id: string;
  color: string;
  width: number;
  points: string; // normalized 0-100 SVG polyline points "x,y x,y ..."
}

export interface PainDiagramData {
  marks: PainDiagramMark[];
  arrows: PainDiagramArrow[];
  pins: PainDiagramPin[];
  vasLines: PainVasLine[];
  freehand?: DiagramStroke[];
}

export interface PostureDiagramMark {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface PostureAlignmentLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PostureAnalysisData {
  findings: string[];
  findingSides: Record<string, 'L' | 'R' | 'B/L' | ''>;
  assessmentDate: string;
  notes: string;
  marks: PostureDiagramMark[];
  lines: PostureAlignmentLine[];
  freehand?: DiagramStroke[];
}

export interface LocalInspectionDetail {
  id: string;
  side: string;
  muscle: string;
  skinTexture: string;
  skinTextureOther?: string;
}

export interface PalpationDiagramsData {
  torsoStrokes: DiagramStroke[];
  extremitiesStrokes: DiagramStroke[];
  torsoNotes: string;
  extremitiesNotes: string;
}

export interface MmtMuscleEntry {
  id: string;
  joint: string;
  muscle: string;
  muscleOther?: string;
  side: string;
  grade: string;
  notes?: string;
}

export interface DetailedExamStructuredData {
  endFeelJoint?: string;
  endFeelJointOther?: string;
  endFeel?: string;
  endFeelOther?: string;
  capsularPatterns?: string;
  capsularPatternsOther?: string;
  mmtMrcGrading?: string;
  mmtNotes?: string;
  mmtEntries?: MmtMuscleEntry[];
  resistedMuscle?: string;
  resistedMuscleOther?: string;
  resistedPainQuality?: string;
  resistedPainQualityOther?: string;
  resistedStrength?: string;
  resistedContractionType?: string;
  jointMovements?: string;
  jointMovementsOther?: string;
  sensorySide?: string;
  sensorySite?: string;
  sensorySiteOther?: string;
  sensorySuperficial?: string;
  sensoryDeep?: string;
  sensoryCombined?: string;
  sensoryMrcGrading?: string;
  reflexSide?: string;
  reflexSite?: string;
  reflexSiteOther?: string;
  reflexSuperficial?: string;
  reflexDeep?: string;
  reflexClonus?: string;
  reflexGrading?: string;
  dermatomesMyotomes?: string;
  dermatomesMyotomesOther?: string;
  dermatomesMyotomesNotes?: string;
  dermatomeStrokes?: DiagramStroke[];
  dermatomeNotes?: string;
  limbLengthApparent?: string;
  limbLengthApparentCm?: string;
  limbLengthTrue?: string;
  limbLengthTrueCm?: string;
  specialTests?: string;
  myotomeStrokes?: DiagramStroke[];
  myotomeNotes?: string;
}

export interface InitialAssessmentRecord {
  id: string;
  assessmentCode: string; // e.g. KN-IA-2026-0001
  patientId: string;
  patientCode: string; // UHID / KN-PT-XXXX
  patientName: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  patientPhone: string;
  assessmentType: string;
  ipOpNumber: string;
  wardBedNo: string;
  referredBy: string;
  dateOfReference: string;
  provisionalDiagnosis: string;
  vitals: {
    bp: string;
    hr: string;
    pulseRate?: string;
    respiratoryRate?: string;
    spo2?: string;
    temp: string;
    weightKg: string;
    heightCm: string;
    bmi: string;
  };
  chiefComplaints: string;
  consciousnessLevel: 'Conscious' | 'Unconscious' | 'Disoriented' | 'Oriented';
  traumaType: 'Traumatic' | 'Non-Traumatic';
  pastMedicalSurgicalHistory: string;
  personalHistory: string;
  modeOfAmbulation: string;
  painHistory: {
    site: string;
    side: string;
    onset: string;
    duration: string;
    type: string;
    aggravatingFactors: string;
    relievingFactors: string;
    pattern: string;
    intensity: string;
    score: number;
    painDiagram?: PainDiagramData;
  };
  sleepDisturbance: 'Present' | 'Absent';
  observation: string;
  generalInspection: string;
  posture: string;
  attitudeOfLimb: string;
  breathingPattern: string;
  localInspectionFlags: string[];
  localInspectionDetails?: LocalInspectionDetail[];
  localInspectionNotes: string;
  palpationFlags: string[];
  palpationDiagrams?: PalpationDiagramsData;
  palpationNotes: string;
  examination: {
    movementExam: string;
    chestExpansion: string;
    musclePower: string;
    muscleTone: string;
    reflex: string;
    limbLength: string;
    girthMeasurement: string;
    lungAuscultation: string;
    functionalEvaluation: string;
    postureAnalysis?: PostureAnalysisData;
    structuredExam?: DetailedExamStructuredData;
  };
  investigation: string;
  postOpComplications: string;
  managementType: 'Complication Preventive' | 'Curative Management' | 'Preventive & Curative';
  physiotherapyManagement: string;
  treatmentPlan: string;
  courseOfTreatment: string;
  prognosis: string;
  assessedBy: string;
  assessedDateTime: string;
  consultantPhysiotherapist: string;
  consultantDateTime: string;
  pdfDocument?: InitialAssessmentPdfDoc | null;
  createdAt: string;
  updatedAt: string;
}

export type ClaimBillFormat = 'a4_official' | 'a5_compact' | 'consolidated_clinical';

export type ClaimBillType =
  | 'Health Insurance / Mediclaim'
  | 'Corporate Reimbursement'
  | 'Personal Accident / Ortho'
  | 'Govt / CGHS / ESI'
  | 'Self / Employer Claim';

export interface ClaimBillLineItem {
  dateLabel: string;
  description: string;
  sessionsQty: number;
  unitRate: number;
  amount: number;
}

export interface ClaimBillRecord {
  id: string;
  claimNumber: string;
  issueDate: string;
  claimType: ClaimBillType;
  preferredFormat: ClaimBillFormat;
  sourceInvoiceId?: string;
  sourceInvoiceNumbers?: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientAge?: number;
  patientGender?: 'Female' | 'Male' | 'Other';
  patientPhone: string;
  patientAddress: string;
  insurerName: string;
  policyNumber: string;
  employeeOrClaimId: string;
  referringDoctor: string;
  diagnosis: string;
  treatmentFromDate: string;
  treatmentToDate: string;
  totalSessions: number;
  clinicRegNumber: string;
  doctorRegNumber: string;
  items: ClaimBillLineItem[];
  grossTotal: number;
  discountAmount: number;
  taxAmount: number;
  netClaimAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentMode: PaymentMethod;
  paymentReference: string;
  clinicalSummaryNote: string;
  declarationNote: string;
  issuedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type DeskCollectionKey =
  | 'patients'
  | 'bookings'
  | 'slotBlocks'
  | 'invoices'
  | 'clinicalNotes'
  | 'expenses'
  | 'incomes'
  | 'inventory'
  | 'initialAssessments'
  | 'claimBills'
  | 'billDues';

export type DeskDeletedIds = Partial<Record<DeskCollectionKey, string[]>>;

export interface DeskStoreSnapshot {
  patients: RegisteredPatient[];
  bookings: DeskBookingRecord[];
  slotBlocks: DeskSlotBlock[];
  invoices: PatientInvoiceRecord[];
  clinicalNotes?: ClinicalNoteRecord[];
  expenses?: DeskExpenseRecord[];
  incomes?: ClinicIncomeRecord[];
  inventory?: ClinicInventoryItem[];
  initialAssessments?: InitialAssessmentRecord[];
  claimBills?: ClaimBillRecord[];
  billDues?: ClinicBillDueRecord[];
  deletedIds?: DeskDeletedIds;
}
