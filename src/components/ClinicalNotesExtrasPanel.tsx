import { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Calculator,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Gauge,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  FunctionalStatusEntry,
  PatientEducationRecord,
} from '../types/clinicDesk';
import {
  buildFullPatientEducationText,
  FUNCTIONAL_SCALE_DEFINITIONS,
  interpretScaleScore,
  PATIENT_EDUCATION_PILLARS,
  REHAB_STAGE_OPTIONS,
} from '../lib/clinicalScales';

interface ClinicalNotesExtrasPanelProps {
  functionalStatus: FunctionalStatusEntry[];
  onChangeFunctionalStatus: (next: FunctionalStatusEntry[]) => void;
  patientEducation: PatientEducationRecord;
  onChangePatientEducation: (next: PatientEducationRecord) => void;
}

const SEVERITY_STYLES: Record<FunctionalStatusEntry['severity'], string> = {
  minimal: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  mild: 'bg-sky-100 text-sky-900 border-sky-200',
  moderate: 'bg-amber-100 text-amber-900 border-amber-200',
  severe: 'bg-orange-100 text-orange-900 border-orange-200',
  critical: 'bg-rose-100 text-rose-900 border-rose-200',
};

export function createDefaultPatientEducation(): PatientEducationRecord {
  return {
    rehabStage: REHAB_STAGE_OPTIONS[0],
    selectedPillars: PATIENT_EDUCATION_PILLARS.map((p) => p.key),
    patientGoals: '',
    impairmentBaseline: '',
    homeErgonomicsNote: '',
    customEducationText: '',
  };
}

export function ClinicalNotesExtrasPanel({
  functionalStatus,
  onChangeFunctionalStatus,
  patientEducation,
  onChangePatientEducation,
}: ClinicalNotesExtrasPanelProps) {
  const [funcOpen, setFuncOpen] = useState(true);
  const [eduOpen, setEduOpen] = useState(true);
  const [activeScaleId, setActiveScaleId] = useState<string>('odi');
  const [itemScores, setItemScores] = useState<Record<string, number>>({});
  const [scaleNote, setScaleNote] = useState('');

  const activeScale = useMemo(
    () =>
      FUNCTIONAL_SCALE_DEFINITIONS.find((s) => s.id === activeScaleId) ||
      FUNCTIONAL_SCALE_DEFINITIONS[0],
    [activeScaleId]
  );

  const liveCalc = useMemo(
    () => activeScale.calculate(itemScores),
    [activeScale, itemScores]
  );

  const liveBand = useMemo(
    () => interpretScaleScore(activeScale, liveCalc.finalScore),
    [activeScale, liveCalc.finalScore]
  );

  const handleSelectScale = (newId: string) => {
    setActiveScaleId(newId);
    setItemScores({});
    setScaleNote('');
  };

  const handleAddFunctionalEntry = () => {
    const entry: FunctionalStatusEntry = {
      id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      scaleId: activeScale.id,
      scaleName: `${activeScale.shortName} — ${activeScale.name}`,
      bodyRegion: activeScale.bodyRegion,
      finalScore: liveCalc.finalScore,
      displayText: liveCalc.displayText,
      severity: liveBand.severity,
      interpretationLabel: liveBand.label,
      interpretationText: liveBand.interpretation,
      itemScores: { ...itemScores },
      notes: scaleNote.trim() || undefined,
      recordedAt: new Date().toISOString(),
    };
    onChangeFunctionalStatus([...functionalStatus, entry]);
    setItemScores({});
    setScaleNote('');
  };

  const handleTogglePillar = (key: string) => {
    const has = patientEducation.selectedPillars.includes(key);
    onChangePatientEducation({
      ...patientEducation,
      selectedPillars: has
        ? patientEducation.selectedPillars.filter((k) => k !== key)
        : [...patientEducation.selectedPillars, key],
    });
  };

  const handleFillAllPillarsText = () => {
    onChangePatientEducation({
      ...patientEducation,
      selectedPillars: PATIENT_EDUCATION_PILLARS.map((p) => p.key),
      customEducationText: buildFullPatientEducationText(),
    });
  };

  return (
    <div className="space-y-3">
      {/* 1. Functional Status — Patient-Rated Pain & Outcome Scales Calculator */}
      <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-3">
        <button
          type="button"
          onClick={() => setFuncOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
            <Gauge className="w-4 h-4 text-[#5B21B6]" />
            <span>
              Functional Status · Patient-Rated Pain &amp; Outcome Scales ({functionalStatus.length})
            </span>
          </div>
          {funcOpen ? (
            <ChevronUp className="w-4 h-4 text-[#5B21B6]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#5B21B6]" />
          )}
        </button>

        {funcOpen && (
          <div className="space-y-3 pt-1">
            {/* Saved Scales List */}
            {functionalStatus.length > 0 && (
              <div className="space-y-2">
                {functionalStatus.map((fs) => (
                  <div
                    key={fs.id}
                    className="bg-white border border-[#D5C7F2] rounded-xl p-3 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#23084E]">{fs.scaleName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold">
                          {fs.bodyRegion}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            SEVERITY_STYLES[fs.severity]
                          }`}
                        >
                          {fs.displayText} · {fs.interpretationLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#4D3F68]">{fs.interpretationText}</p>
                      {fs.notes && (
                        <p className="text-[11px] italic text-[#5B21B6]">Note: {fs.notes}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeFunctionalStatus(functionalStatus.filter((item) => item.id !== fs.id))
                      }
                      aria-label="Remove functional scale"
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Calculator */}
            <div className="bg-white border border-[#E5DDF5] rounded-xl p-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-8">
                  <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                    Select Body Part / Joint / Condition Scale
                  </label>
                  <select
                    value={activeScaleId}
                    onChange={(e) => handleSelectScale(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                  >
                    {FUNCTIONAL_SCALE_DEFINITIONS.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.bodyRegion} — {sc.shortName}: {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4 text-[10px] text-[#4D3F68] bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg px-2.5 py-1.5">
                  <strong className="text-[#5B21B6]">Target Change:</strong> {activeScale.mcid}
                  <div className="truncate" title={activeScale.conditions}>
                    {activeScale.conditions}
                  </div>
                </div>
              </div>

              {/* Scale Items */}
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {activeScale.items.map((item, idx) => {
                  const currentVal = itemScores[item.id];
                  const scoreRange: number[] = [];
                  for (let v = activeScale.minItemScore; v <= activeScale.maxItemScore; v++) {
                    scoreRange.push(v);
                  }
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="font-semibold text-[#23084E] min-w-0">
                        {idx + 1}. {item.label}
                      </span>
                      <div className="flex flex-wrap gap-1 shrink-0">
                        {scoreRange.map((val) => {
                          const selected = currentVal === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              title={activeScale.optionLabels?.[val - activeScale.minItemScore] || String(val)}
                              onClick={() =>
                                setItemScores((prev) => ({
                                  ...prev,
                                  [item.id]: val,
                                }))
                              }
                              className={`w-6 h-6 rounded font-mono text-[10px] font-bold border transition ${
                                selected
                                  ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                                  : 'bg-white text-[#4D3F68] border-[#D5C7F2] hover:border-[#5B21B6]'
                              }`}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeScale.optionLabels && (
                <div className="text-[10px] text-[#4D3F68] flex flex-wrap gap-x-3 gap-y-1 px-1">
                  {activeScale.optionLabels.map((lbl) => (
                    <span key={lbl}>{lbl}</span>
                  ))}
                </div>
              )}

              {/* Live Score & Clinical Interpretation Box */}
              <div className={`rounded-xl border p-3 space-y-1.5 text-xs ${SEVERITY_STYLES[liveBand.severity]}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold flex items-center gap-1.5">
                    <Calculator className="w-3.5 h-3.5" />
                    Calculated Score: {liveCalc.displayText}
                  </span>
                  <span className="font-bold uppercase tracking-wide text-[10px]">
                    {liveBand.label}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed">{liveBand.interpretation}</p>
                <p className="text-[10px] opacity-80">
                  {activeScale.higherIsBetter
                    ? 'Higher score indicates better functional capacity.'
                    : 'Lower score indicates less pain/disability.'}{' '}
                  · {Object.keys(itemScores).length}/{activeScale.items.length} item(s) rated
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={scaleNote}
                  onChange={(e) => setScaleNote(e.target.value)}
                  placeholder="Optional remark (e.g., pain-limited stairs, post-fracture week 6, baseline score)"
                  className="flex-1 px-2.5 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddFunctionalEntry}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23084E] hover:bg-[#5B21B6] text-white text-xs font-bold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Score to Note
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Patient Education & General Exercise Guidelines */}
      <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-3">
        <button
          type="button"
          onClick={() => setEduOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
            <BookOpenCheck className="w-4 h-4 text-[#5B21B6]" />
            <span>
              Patient Education &amp; General Exercise Guidelines (
              {patientEducation.selectedPillars.length}/{PATIENT_EDUCATION_PILLARS.length})
            </span>
          </div>
          {eduOpen ? (
            <ChevronUp className="w-4 h-4 text-[#5B21B6]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#5B21B6]" />
          )}
        </button>

        {eduOpen && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                  Stage of Tissue Healing / Rehabilitation
                </label>
                <select
                  value={patientEducation.rehabStage}
                  onChange={(e) =>
                    onChangePatientEducation({
                      ...patientEducation,
                      rehabStage: e.target.value,
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-[#E5DDF5] rounded-lg"
                >
                  {REHAB_STAGE_OPTIONS.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={handleFillAllPillarsText}
                  className="w-full px-3 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold"
                >
                  Insert Full Standard Patient Education Text
                </button>
              </div>
            </div>

            {/* Structured Education Pillar Checklist */}
            <div className="space-y-2">
              {PATIENT_EDUCATION_PILLARS.map((pillar) => {
                const checked = patientEducation.selectedPillars.includes(pillar.key);
                return (
                  <button
                    key={pillar.key}
                    type="button"
                    onClick={() => handleTogglePillar(pillar.key)}
                    className={`w-full text-left rounded-xl border p-3 flex items-start gap-2.5 transition ${
                      checked
                        ? 'bg-white border-[#5B21B6]/50 shadow-2xs'
                        : 'bg-[#FAF8FF] border-[#E5DDF5] opacity-70'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-[#4D3F68] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5 text-[11px]">
                      <div className="font-bold text-[#23084E]">{pillar.title}</div>
                      <p className="text-[#4D3F68] leading-relaxed">{pillar.body}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Patient-Specific Baseline & Prevention Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                  Patient-Identified Goals &amp; Expected Outcomes
                </label>
                <textarea
                  rows={2}
                  value={patientEducation.patientGoals}
                  onChange={(e) =>
                    onChangePatientEducation({
                      ...patientEducation,
                      patientGoals: e.target.value,
                    })
                  }
                  placeholder="e.g., Climb stairs without pain, return to desk work 8 hrs, sleep uninterrupted..."
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg resize-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                  Structural / Functional Impairments &amp; Restrictions (Baseline)
                </label>
                <textarea
                  rows={2}
                  value={patientEducation.impairmentBaseline}
                  onChange={(e) =>
                    onChangePatientEducation({
                      ...patientEducation,
                      impairmentBaseline: e.target.value,
                    })
                  }
                  placeholder="e.g., Restricted lumbar flexion, core weakness, prolonged sitting intolerance..."
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg resize-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                Prevention, Safe Body Mechanics &amp; Work/Home Modifications
              </label>
              <textarea
                rows={2}
                value={patientEducation.homeErgonomicsNote}
                onChange={(e) =>
                  onChangePatientEducation({
                    ...patientEducation,
                    homeErgonomicsNote: e.target.value,
                  })
                }
                placeholder="e.g., Hip-hinge lifting, lumbar roll while sitting, hourly micro-breaks, gradual load progression..."
                className="w-full px-2.5 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg resize-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#23084E] mb-1">
                Custom Patient Education &amp; Self-Management Handout Text
              </label>
              <textarea
                rows={3}
                value={patientEducation.customEducationText}
                onChange={(e) =>
                  onChangePatientEducation({
                    ...patientEducation,
                    customEducationText: e.target.value,
                  })
                }
                placeholder="Optional custom instructions or click 'Insert Full Standard Patient Education Text' above..."
                className="w-full px-2.5 py-2 text-xs bg-white border border-[#E5DDF5] rounded-lg"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
