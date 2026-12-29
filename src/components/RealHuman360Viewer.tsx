import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MoveHorizontal, Pause, RotateCw } from 'lucide-react';
import { Language } from '../data/clinicData';
import { ManagedBodyZone } from '../data/defaultCmsConfig';
import { useDeviceProfile } from '../hooks/useDeviceProfile';

interface RealHuman360ViewerProps {
  lang: Language;
  zones: ManagedBodyZone[];
  selectedZoneId: string;
  anteriorLabel: string;
  posteriorLabel: string;
  onSelectZone: (zoneId: string, preferredView: 'anterior' | 'posterior') => void;
}

interface FramePose {
  angle: 0 | 90 | 180 | 270;
  shortLabel: Record<Language, string>;
  src: string;
  alt: string;
}

const MODEL_FRAMES: FramePose[] = [
  {
    angle: 0,
    shortLabel: { en: 'Front · 0°', ta: 'முன் · 0°', hi: 'सामने · 0°' },
    src: '/src/assets/images/female_model_front_0_1797087145591.jpg',
    alt: 'Female physiotherapy patient standing in front 0-degree anatomical view',
  },
  {
    angle: 90,
    shortLabel: { en: 'Right · 90°', ta: 'வலது · 90°', hi: 'दायां · 90°' },
    src: '/src/assets/images/female_model_right_90_1797087144455.jpg',
    alt: 'Female physiotherapy patient standing in right 90-degree side profile',
  },
  {
    angle: 180,
    shortLabel: { en: 'Back · 180°', ta: 'பின் · 180°', hi: 'पीछे · 180°' },
    src: '/src/assets/images/female_model_back_180_1797087146123.jpg',
    alt: 'Female physiotherapy patient standing in back 180-degree posterior view',
  },
  {
    angle: 270,
    shortLabel: { en: 'Left · 270°', ta: 'இடது · 270°', hi: 'बायां · 270°' },
    src: '/src/assets/images/female_model_left_270_1797087147083.jpg',
    alt: 'Female physiotherapy patient standing in left 270-degree side profile',
  },
];

interface Point2D {
  x: number;
  y: number;
}

interface Zone360Spec {
  optimalAngle: 0 | 90 | 180 | 270;
  // [0°, 90°, 180°, 270°] percentage coordinates matching the 4 studio photographs
  coords: [Point2D, Point2D, Point2D, Point2D];
  primarySide: 'front' | 'back';
}

const ZONE_360_MAP: Record<string, Zone360Spec> = {
  head: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 50, y: 14.5 },
      { x: 51, y: 15 },
      { x: 50, y: 14.5 },
      { x: 49, y: 15 },
    ],
  },
  neck: {
    optimalAngle: 180,
    primarySide: 'back',
    coords: [
      { x: 50, y: 21 },
      { x: 48.5, y: 21 },
      { x: 50, y: 20.5 },
      { x: 51.5, y: 21 },
    ],
  },
  shoulder: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 39, y: 27.5 },
      { x: 49, y: 28 },
      { x: 61, y: 27.5 },
      { x: 51, y: 28 },
    ],
  },
  elbow: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 36, y: 39 },
      { x: 49.5, y: 40.5 },
      { x: 63, y: 39 },
      { x: 50.5, y: 40.5 },
    ],
  },
  spine: {
    optimalAngle: 180,
    primarySide: 'back',
    coords: [
      { x: 50, y: 33.5 },
      { x: 44.5, y: 33.5 },
      { x: 50, y: 33.5 },
      { x: 55.5, y: 33.5 },
    ],
  },
  back: {
    optimalAngle: 180,
    primarySide: 'back',
    coords: [
      { x: 50, y: 44.5 },
      { x: 44.5, y: 45 },
      { x: 50, y: 44.5 },
      { x: 55.5, y: 45 },
    ],
  },
  hip: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 57.5, y: 52 },
      { x: 50.5, y: 52.5 },
      { x: 42.5, y: 52 },
      { x: 49.5, y: 52.5 },
    ],
  },
  knee: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 44, y: 71 },
      { x: 50, y: 71 },
      { x: 56, y: 71 },
      { x: 50, y: 71 },
    ],
  },
  fracture: {
    optimalAngle: 0,
    primarySide: 'front',
    coords: [
      { x: 56, y: 79.5 },
      { x: 50, y: 80 },
      { x: 44.5, y: 79.5 },
      { x: 50, y: 80 },
    ],
  },
  foot: {
    optimalAngle: 180,
    primarySide: 'back',
    coords: [
      { x: 44, y: 92 },
      { x: 48, y: 92 },
      { x: 55, y: 92 },
      { x: 52, y: 92 },
    ],
  },
};

function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function shortestAngleDiff(fromDeg: number, toDeg: number): number {
  const from = normalizeAngle(fromDeg);
  const to = normalizeAngle(toDeg);
  let diff = to - from;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

function smoothstep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function getZoneSpec(zone: ManagedBodyZone): Zone360Spec {
  const preset = ZONE_360_MAP[zone.id];
  if (preset) return preset;
  const fallbackAngle: 0 | 180 = zone.view === 'posterior' ? 180 : 0;
  return {
    optimalAngle: fallbackAngle,
    primarySide: zone.view === 'posterior' ? 'back' : 'front',
    coords: [
      { x: zone.x, y: zone.y },
      { x: 50, y: zone.y },
      { x: 100 - zone.x, y: zone.y },
      { x: 50, y: zone.y },
    ],
  };
}

const VIEWER_HINT: Record<Language, { pointer: string; touch: string }> = {
  en: {
    pointer: 'Drag across model or tap any point to rotate 360°',
    touch: 'Swipe across model or tap any point to rotate 360°',
  },
  ta: {
    pointer: '360° சுழற்ற படத்தை இழுக்கவும் அல்லது புள்ளியைத் தொடவும்',
    touch: '360° சுழற்ற விரலால் நகர்த்தவும் அல்லது புள்ளியைத் தொடவும்',
  },
  hi: {
    pointer: '360° घुमाने के लिए मॉडल को ड्रैग करें या बिंदु चुनें',
    touch: '360° घुमाने के लिए स्वाइप करें या बिंदु चुनें',
  },
};

const SPIN_LABEL: Record<Language, { start: string; stop: string }> = {
  en: { start: '360° Spin', stop: 'Pause' },
  ta: { start: '360° சுழற்று', stop: 'நிறுத்து' },
  hi: { start: '360° घुमाएँ', stop: 'रोकें' },
};

export function RealHuman360Viewer({
  lang,
  zones,
  selectedZoneId,
  anteriorLabel,
  posteriorLabel,
  onSelectZone,
}: RealHuman360ViewerProps) {
  const device = useDeviceProfile();
  const [angleDeg, setAngleDeg] = useState<number>(0);
  const [isAutoSpinning, setIsAutoSpinning] = useState<boolean>(false);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const angleRef = useRef<number>(0);
  angleRef.current = angleDeg;

  const animRafRef = useRef<number | null>(null);
  const spinRafRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; startAngle: number; moved: boolean } | null>(null);
  const lastExternalZoneRef = useRef<string>(selectedZoneId);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const stopAnimations = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const animateToAngle = useCallback(
    (targetDeg: number) => {
      stopAnimations();
      const target = normalizeAngle(targetDeg);
      if (prefersReducedMotion) {
        setAngleDeg(target);
        return;
      }

      const start = angleRef.current;
      const diff = shortestAngleDiff(start, target);
      if (Math.abs(diff) < 0.5) {
        setAngleDeg(target);
        return;
      }

      const durationMs = Math.min(620, Math.max(260, Math.abs(diff) * 3.2));
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setAngleDeg(normalizeAngle(start + diff * eased));
        if (progress < 1) {
          animRafRef.current = requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          setAngleDeg(target);
        }
      };

      animRafRef.current = requestAnimationFrame(step);
    },
    [prefersReducedMotion, stopAnimations]
  );

  // When selectedZoneId changes from quick buttons below, rotate to optimal view angle
  useEffect(() => {
    if (lastExternalZoneRef.current !== selectedZoneId) {
      lastExternalZoneRef.current = selectedZoneId;
      const zone = zones.find((z) => z.id === selectedZoneId);
      if (zone) {
        setIsAutoSpinning(false);
        animateToAngle(getZoneSpec(zone).optimalAngle);
      }
    }
  }, [selectedZoneId, zones, animateToAngle]);

  // Smooth continuous 360° auto-spin
  useEffect(() => {
    if (!isAutoSpinning || prefersReducedMotion) {
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
      return;
    }

    stopAnimations();
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      setAngleDeg((prev) => normalizeAngle(prev + dt * 42));
      spinRafRef.current = requestAnimationFrame(tick);
    };
    spinRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
    };
  }, [isAutoSpinning, prefersReducedMotion, stopAnimations]);

  useEffect(() => {
    return () => {
      stopAnimations();
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
      }
    };
  }, [stopAnimations]);

  const normalized = normalizeAngle(angleDeg);
  const sectorIdx = Math.floor(normalized / 90) % 4;
  const nextSectorIdx = (sectorIdx + 1) % 4;
  const rawProgress = (normalized % 90) / 90;
  const blend = smoothstep(rawProgress);

  // Subtle turn shift between cardinal photos to heighten continuous 3D spatial sensation
  const shiftPercent = (rawProgress - 0.5) * 1.4;

  const activeCardinal = Math.round(normalized / 90) % 4;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsAutoSpinning(false);
    stopAnimations();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      startAngle: angleRef.current,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    if (Math.abs(dx) > 3) {
      dragStartRef.current.moved = true;
    }
    // Dragging/swiping adapts sensitivity automatically for touch vs mouse pointer
    const sensitivity = device.isTouch ? 0.85 : 0.65;
    const nextAngle = normalizeAngle(dragStartRef.current.startAngle - dx * sensitivity);
    setAngleDeg(nextAngle);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const handleCardSnap = (targetAngle: 0 | 90 | 180 | 270) => {
    setIsAutoSpinning(false);
    animateToAngle(targetAngle);
  };

  const handleZoneMarkerClick = (zone: ManagedBodyZone) => {
    const spec = getZoneSpec(zone);
    lastExternalZoneRef.current = zone.id;
    setIsAutoSpinning(false);
    onSelectZone(zone.id, spec.primarySide === 'back' ? 'posterior' : 'anterior');
    animateToAngle(spec.optimalAngle);
  };

  return (
    <div className="flex flex-col w-full select-none">
      {/* Top 360° Cardinal Controls */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 mb-3.5">
        <div
          role="group"
          aria-label="360-degree model angle view"
          className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center p-1 bg-[#F3EEFC] border border-[#E5DDF5] rounded-xl gap-1 sm:gap-0.5"
        >
          {MODEL_FRAMES.map((frame, idx) => {
            const isActive = activeCardinal === idx;
            const label =
              frame.angle === 0
                ? `${anteriorLabel} · 0°`
                : frame.angle === 180
                  ? `${posteriorLabel} · 180°`
                  : frame.shortLabel[lang];
            return (
              <button
                key={frame.angle}
                type="button"
                onClick={() => handleCardSnap(frame.angle)}
                className={`px-2.5 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 text-center ${
                  isActive
                    ? 'bg-white text-[#23084E] shadow-xs'
                    : 'text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsAutoSpinning((prev) => !prev)}
          aria-pressed={isAutoSpinning}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
            isAutoSpinning
              ? 'bg-[#23084E] text-white border-[#23084E] shadow-xs'
              : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6] hover:text-[#23084E]'
          }`}
        >
          {isAutoSpinning ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>{SPIN_LABEL[lang].stop}</span>
            </>
          ) : (
            <>
              <RotateCw className="w-3.5 h-3.5 text-[#5B21B6]" />
              <span>{SPIN_LABEL[lang].start}</span>
            </>
          )}
        </button>
      </div>

      {/* Interactive 360° Real Female Studio Viewport */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full aspect-[3/4] max-h-[400px] sm:max-h-[480px] xl:max-h-[530px] rounded-2xl overflow-hidden border border-[#E5DDF5] bg-gradient-to-b from-[#F5F2FB] via-[#FAF8FF] to-[#EDE7F9] touch-pan-y ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Subtle 360° Studio Turntable Ground Arc */}
        <svg
          aria-hidden="true"
          viewBox="0 0 300 40"
          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 w-[78%] z-10 opacity-45"
        >
          <ellipse
            cx="150"
            cy="20"
            rx="132"
            ry="13"
            fill="none"
            stroke="#5B21B6"
            strokeWidth="1.25"
            strokeDasharray="6 6"
          />
        </svg>

        {/* Preloaded Cross-Blended Real Human Studio Layers */}
        {MODEL_FRAMES.map((frame, idx) => {
          let opacity = 0;
          let zIndex = 1;
          let tx = 0;

          if (idx === sectorIdx) {
            opacity = 1;
            zIndex = 2;
            tx = -shiftPercent;
          } else if (idx === nextSectorIdx) {
            opacity = blend;
            zIndex = 3;
            tx = -shiftPercent * 0.6;
          }

          if (failedImages[frame.angle]) {
            return null;
          }

          return (
            <img
              key={frame.angle}
              src={frame.src}
              alt={frame.alt}
              loading="lazy"
              decoding="async"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [frame.angle]: true }))
              }
              style={{
                opacity,
                zIndex,
                transform: `translate3d(${tx}%, 0, 0)`,
              }}
              className="pointer-events-none absolute inset-0 w-full h-full object-contain object-top transition-none"
            />
          );
        })}

        {/* Fallback if all frames failed */}
        {MODEL_FRAMES.every((f) => failedImages[f.angle]) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#4D3F68] bg-[#FAF8FF]">
            <p className="font-display text-base font-bold text-[#23084E] mb-1">
              360° Physiotherapy Anatomy View
            </p>
            <p className="text-xs max-w-xs">
              Use the zone buttons below to explore orthopedic recovery plans.
            </p>
          </div>
        )}

        {/* Interactive Anatomical Target Pins interpolated across all 360° */}
        <div className="absolute inset-0 z-10 pointer-events-none">
          {zones.map((zone) => {
            const spec = getZoneSpec(zone);
            const ptA = spec.coords[sectorIdx];
            const ptB = spec.coords[nextSectorIdx];
            const x = ptA.x + (ptB.x - ptA.x) * blend;
            const y = ptA.y + (ptB.y - ptA.y) * blend;

            const isSelected = zone.id === selectedZoneId;
            const isHovered = zone.id === hoveredZoneId;
            const showTooltip = isSelected || isHovered;

            // Gentle visibility cue so zones belonging to the facing side stand out even more clearly
            const angleDiffToFront = Math.abs(shortestAngleDiff(normalized, 0));
            const facingPrimary =
              spec.primarySide === 'front'
                ? angleDiffToFront <= 105
                : angleDiffToFront >= 75;

            const placeLabelLeft = x > 56;

            return (
              <button
                key={zone.id}
                type="button"
                aria-label={zone.label[lang]}
                aria-pressed={isSelected}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseEnter={() => setHoveredZoneId(zone.id)}
                onMouseLeave={() => setHoveredZoneId(null)}
                onClick={() => handleZoneMarkerClick(zone)}
                style={{ left: `${x}%`, top: `${y}%` }}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#23084E]"
              >
                {/* Hit area + Clean Concentric Target Marker */}
                <span className="relative flex items-center justify-center w-8 h-8">
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full border-2 border-[#6D28D9] bg-[#6D28D9]/20 shadow-sm"
                    />
                  )}
                  <span
                    className={`relative rounded-full border-2 transition-transform duration-150 ${
                      isSelected
                        ? 'w-4 h-4 bg-[#23084E] border-white shadow-md scale-110'
                        : isHovered
                          ? 'w-3.5 h-3.5 bg-[#6D28D9] border-white shadow-md scale-110'
                          : facingPrimary
                            ? 'w-3 h-3 bg-white/95 border-[#5B21B6] shadow-sm group-hover:scale-125'
                            : 'w-2.5 h-2.5 bg-white/75 border-[#8B5CF6]/70 shadow-xs opacity-75 group-hover:opacity-100 group-hover:scale-125'
                    }`}
                  />
                </span>

                {/* Crisp Active/Hover Floating Anatomy Label */}
                {showTooltip && (
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shadow-md border pointer-events-none z-20 ${
                      placeLabelLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
                    } ${
                      isSelected
                        ? 'bg-[#23084E] text-white border-[#4C1D95]'
                        : 'bg-white/95 text-[#23084E] border-[#D5C7F2]'
                    }`}
                  >
                    {zone.label[lang]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Degree Readout Overlay (Bottom Left of Studio Frame) */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur-sm border border-[#E5DDF5] font-mono text-[11px] font-semibold text-[#23084E] tabular-nums shadow-xs">
          {Math.round(normalized)}° / 360°
        </div>
      </div>

      {/* Continuous 360° Angle Scrubber Bar */}
      <div className="mt-3.5 px-1 space-y-2">
        <div className="flex items-center gap-3">
          <MoveHorizontal className="w-4 h-4 text-[#5B21B6] shrink-0" aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={Math.round(normalized)}
            aria-label="Rotate female model 360 degrees"
            onChange={(e) => {
              setIsAutoSpinning(false);
              stopAnimations();
              setAngleDeg(normalizeAngle(Number(e.target.value)));
            }}
            className="w-full accent-[#5B21B6] cursor-pointer"
          />
          <span className="font-mono text-xs font-semibold text-[#23084E] tabular-nums w-10 text-right shrink-0">
            {Math.round(normalized)}°
          </span>
        </div>

        <p className="text-center text-[11px] font-medium text-[#4D3F68]">
          {device.isTouch ? VIEWER_HINT[lang].touch : VIEWER_HINT[lang].pointer}
        </p>
      </div>
    </div>
  );
}
