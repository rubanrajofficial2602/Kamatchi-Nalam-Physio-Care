import { motion } from 'motion/react';
import { CLINIC_IMAGES } from '../data/clinicData';
import type { ClinicMediaConfig, ManagedService } from '../data/defaultCmsConfig';

interface PhysioLoaderProps {
  label?: string;
  compact?: boolean;
  dark?: boolean;
}

/**
 * Custom biomechanical physiotherapy animation depicting a 7-vertebrae spine
 * decompressing in harmonic waves alongside a calibrated joint-flexion arc.
 */
export function PhysioLoader({
  label = 'Calibrating Rehabilitation Workspace...',
  compact = false,
  dark = false,
}: PhysioLoaderProps) {
  const vertebrae = [0, 1, 2, 3, 4, 5, 6];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center ${
        compact ? 'py-6 gap-3' : 'py-14 gap-5'
      }`}
    >
      <div className="relative flex items-center justify-center">
        {/* Calibrated Joint Goniometer Arc */}
        <motion.svg
          viewBox="0 0 120 120"
          className={compact ? 'w-16 h-16' : 'w-24 h-24'}
          aria-hidden="true"
        >
          {/* Outer Goniometer Track */}
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={dark ? 'rgba(255,255,255,0.12)' : '#EDE7F9'}
            strokeWidth="2.5"
            strokeDasharray="6 6"
          />

          {/* Dynamic Joint Flexion Arc */}
          <motion.circle
            cx="60"
            cy="60"
            r="44"
            fill="none"
            stroke={dark ? '#C4B5FD' : '#5B21B6'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="90 200"
            animate={{ rotate: [0, 360] }}
            transition={{
              repeat: Infinity,
              duration: 2.8,
              ease: 'linear',
            }}
            style={{ transformOrigin: '60px 60px' }}
          />

          {/* Articulated Spine Vertebrae Wave */}
          {vertebrae.map((idx) => {
            const y = 29 + idx * 9.5;
            const w = idx === 3 ? 22 : idx === 2 || idx === 4 ? 19 : 15;
            return (
              <motion.rect
                key={idx}
                x={60 - w / 2}
                y={y}
                width={w}
                height="5.5"
                rx="2.75"
                fill={dark ? '#FFFFFF' : idx % 2 === 0 ? '#5B21B6' : '#23084E'}
                animate={{
                  scaleX: [0.88, 1.12, 0.88],
                  y: [y, y - 1.5, y],
                  opacity: [0.55, 1, 0.55],
                }}
                transition={{
                  repeat: Infinity,
                  duration: 1.4,
                  delay: idx * 0.1,
                  ease: 'easeInOut',
                }}
                style={{ transformOrigin: `60px ${y + 2.75}px` }}
              />
            );
          })}
        </motion.svg>
      </div>

      {label && (
        <p
          className={`text-xs font-medium tracking-wide ${
            dark ? 'text-purple-200' : 'text-[#4D3F68]'
          }`}
        >
          {label}
        </p>
      )}
    </div>
  );
}

/**
 * Animated biomechanical spine & joint-motion wave divider placed between sections.
 */
export function PhysioMotionMotif() {
  return (
    <div
      aria-hidden="true"
      className="flex items-center justify-center gap-3 py-2 select-none"
    >
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#E5DDF5] to-[#D5C7F2]" />
      <svg viewBox="0 0 100 22" className="w-24 h-5 text-[#5B21B6]">
        <motion.path
          d="M 4 11 Q 20 2, 36 11 T 68 11 T 96 11"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          initial={{ pathLength: 0.25, opacity: 0.45 }}
          whileInView={{ pathLength: 1, opacity: 0.9 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.circle
          cx="50"
          cy="11"
          r="3"
          fill="#5B21B6"
          animate={{ scale: [0.9, 1.25, 0.9] }}
          transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
        />
      </svg>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#E5DDF5] to-[#D5C7F2]" />
    </div>
  );
}

export function resolveServiceImage(
  service: ManagedService,
  media?: ClinicMediaConfig
): string | undefined {
  if (!service.image) return undefined;
  if (!media) return service.image;
  if (service.image === CLINIC_IMAGES.spineManual) return media.spineManual;
  if (service.image === CLINIC_IMAGES.fractureRehab) return media.fractureRehab;
  if (service.image === CLINIC_IMAGES.jointShoulder) return media.jointShoulder;
  return service.image;
}
