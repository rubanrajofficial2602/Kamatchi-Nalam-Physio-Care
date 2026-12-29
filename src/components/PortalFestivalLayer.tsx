import { memo, useMemo } from 'react';
import { Heart, Snowflake, Sparkles } from 'lucide-react';
import type { PortalThemeConfig } from '../lib/portalThemes';

const PARTICLES = [
  { left: '4%', size: 9, duration: '17s', delay: '-2s', opacity: 0.36, drift: '15px' },
  { left: '10%', size: 5, duration: '21s', delay: '-11s', opacity: 0.38, drift: '-12px' },
  { left: '17%', size: 8, duration: '19s', delay: '-5s', opacity: 0.30, drift: '18px' },
  { left: '24%', size: 5, duration: '24s', delay: '-14s', opacity: 0.34, drift: '-10px' },
  { left: '31%', size: 9, duration: '20s', delay: '-7s', opacity: 0.32, drift: '14px' },
  { left: '39%', size: 6, duration: '22s', delay: '-1s', opacity: 0.36, drift: '-14px' },
  { left: '47%', size: 8, duration: '18s', delay: '-9s', opacity: 0.28, drift: '12px' },
  { left: '55%', size: 5, duration: '23s', delay: '-13s', opacity: 0.32, drift: '-15px' },
  { left: '63%', size: 9, duration: '21s', delay: '-4s', opacity: 0.30, drift: '15px' },
  { left: '71%', size: 5, duration: '19s', delay: '-10s', opacity: 0.35, drift: '-11px' },
  { left: '78%', size: 8, duration: '22s', delay: '-6s', opacity: 0.29, drift: '14px' },
  { left: '86%', size: 5, duration: '25s', delay: '-17s', opacity: 0.33, drift: '-13px' },
  { left: '93%', size: 9, duration: '18s', delay: '-3s', opacity: 0.32, drift: '12px' },
] as const;

function ChristmasHollyCorner() {
  return (
    <svg viewBox="0 0 96 64" className="w-20 h-14" aria-hidden="true">
      <path d="M2 2 C18 8, 34 10, 48 6 C36 16, 22 20, 6 18 Z" fill="#0F5132" opacity="0.88" />
      <path d="M2 2 C10 20, 14 34, 12 46 C22 34, 24 22, 18 8 Z" fill="#15803D" opacity="0.82" />
      <path d="M12 6 C26 16, 40 24, 52 24 C38 30, 26 28, 14 20 Z" fill="#166534" opacity="0.78" />
      <circle cx="32" cy="14" r="3.2" fill="#F59E0B" />
      <circle cx="15" cy="15" r="4" fill="#DC2626" />
      <circle cx="22" cy="11" r="3.5" fill="#B91C1C" />
      <circle cx="20" cy="19" r="3.5" fill="#EF4444" />
    </svg>
  );
}

function SantaSleighSvg() {
  return (
    <svg viewBox="0 0 180 56" className="w-36 h-12" aria-hidden="true">
      <circle cx="8" cy="36" r="1.4" fill="#FDE68A" opacity="0.7" />
      <circle cx="18" cy="31" r="1.8" fill="#F59E0B" opacity="0.6" />
      <path d="M36 42 Q55 46 74 42 Q80 40 82 35" stroke="#F59E0B" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M44 42 L44 35 M66 42 L66 35" stroke="#F59E0B" strokeWidth="2" />
      <path d="M38 35 Q36 22 48 22 L56 26 Q62 28 70 25 Q76 23 76 30 Q74 37 64 37 L42 37 Z" fill="#B91C1C" />
      <circle cx="48" cy="21" r="5" fill="#15803D" />
      <circle cx="58" cy="18" r="3.6" fill="#FDE68A" />
      <path d="M54 16 Q58 9 63 15 Z" fill="#DC2626" />
      <circle cx="63.5" cy="15" r="1.6" fill="#FFFFFF" />
      <path d="M55 20 Q58 24 61 20 Z" fill="#FFFFFF" />
      <path d="M74 28 Q94 31 114 27 Q132 24 148 24" stroke="#FDE68A" strokeWidth="1" fill="none" opacity="0.75" />
      <g transform="translate(106, 16)">
        <ellipse cx="12" cy="14" rx="9" ry="4.5" fill="#78350F" />
        <path d="M18 12 L22 6" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
        <circle cx="24" cy="5.5" r="2.6" fill="#78350F" />
        <path d="M6 18 L4 24 M15 18 L16 24" stroke="#78350F" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <g transform="translate(142, 13)">
        <ellipse cx="12" cy="14" rx="9" ry="4.5" fill="#78350F" />
        <path d="M18 12 L22 6" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
        <circle cx="24" cy="5.5" r="2.6" fill="#78350F" />
        <circle cx="26.8" cy="5.8" r="1.4" fill="#EF4444" />
        <path d="M6 18 L4 24 M15 18 L16 24" stroke="#78350F" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function ChristmasTreeCorner() {
  return (
    <svg viewBox="0 0 96 96" className="w-20 h-20" aria-hidden="true">
      <rect x="42" y="72" width="12" height="14" rx="2" fill="#78350F" />
      <polygon points="48,14 26,42 70,42" fill="#15803D" />
      <polygon points="48,28 20,58 76,58" fill="#166534" />
      <polygon points="48,42 14,74 82,74" fill="#0F5132" />
      <polygon points="48,4 50.5,11 58,11 52,15.5 54,22.5 48,18.2 42,22.5 44,15.5 38,11 45.5,11" fill="#F59E0B" />
      <circle cx="40" cy="36" r="2.8" fill="#EF4444" />
      <circle cx="56" cy="40" r="2.6" fill="#FDE68A" />
      <circle cx="34" cy="54" r="3" fill="#38BDF8" />
      <circle cx="52" cy="52" r="2.8" fill="#EF4444" />
      <circle cx="28" cy="68" r="2.8" fill="#FDE68A" />
      <circle cx="46" cy="67" r="3" fill="#DC2626" />
      <rect x="14" y="72" width="18" height="14" rx="2" fill="#DC2626" />
      <rect x="21.5" y="72" width="3" height="14" fill="#FDE68A" />
      <rect x="64" y="75" width="16" height="11" rx="2" fill="#2563EB" />
      <rect x="70.5" y="75" width="3" height="11" fill="#F59E0B" />
    </svg>
  );
}

function PongalPotCorner() {
  return (
    <svg viewBox="0 0 96 96" className="w-20 h-20" aria-hidden="true">
      {/* Sugarcane stalks */}
      <path d="M18 88 L28 18" stroke="#15803D" strokeWidth="5" strokeLinecap="round" />
      <path d="M78 88 L68 18" stroke="#16A34A" strokeWidth="5" strokeLinecap="round" />
      {/* Sun */}
      <circle cx="48" cy="22" r="10" fill="#FBBF24" opacity="0.85" />
      {/* Pongal overflow */}
      <ellipse cx="48" cy="47" rx="14" ry="5" fill="#FEF3C7" />
      {/* Clay pot */}
      <ellipse cx="48" cy="66" rx="22" ry="18" fill="#B45309" />
      <rect x="34" y="45" width="28" height="8" rx="4" fill="#92400E" />
      {/* Kolam stripe */}
      <path d="M30 66 Q48 76 66 66" stroke="#FEF3C7" strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
      {/* Turmeric dots */}
      <circle cx="48" cy="60" r="2.2" fill="#FACC15" />
      <circle cx="42" cy="62" r="2" fill="#EF4444" />
      <circle cx="54" cy="62" r="2" fill="#EF4444" />
    </svg>
  );
}

function DiyaCorner() {
  return (
    <svg viewBox="0 0 96 80" className="w-20 h-16" aria-hidden="true">
      {/* Glow */}
      <circle cx="48" cy="28" r="18" fill="#FDE047" opacity="0.28" />
      {/* Flame */}
      <path d="M48 12 C56 26, 56 38, 48 40 C40 38, 40 26, 48 12 Z" fill="#F59E0B" />
      <path d="M48 20 C52 28, 52 36, 48 37 C44 36, 44 28, 48 20 Z" fill="#FEF08A" />
      {/* Lamp bowl */}
      <path d="M22 44 Q48 70 74 44 Q62 50 48 50 Q34 50 22 44 Z" fill="#B45309" />
      <ellipse cx="48" cy="44" rx="26" ry="5" fill="#D97706" />
      <ellipse cx="48" cy="44" rx="18" ry="2.5" fill="#92400E" />
    </svg>
  );
}

function FireworksCorner({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" className="w-16 h-16" aria-hidden="true">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <line
          key={deg}
          x1="40"
          y1="40"
          x2={40 + Math.cos((deg * Math.PI) / 180) * 28}
          y2={40 + Math.sin((deg * Math.PI) / 180) * 28}
          stroke={deg % 90 === 0 ? color : '#FDE68A'}
          strokeWidth={deg % 90 === 0 ? '2.5' : '1.6'}
          strokeLinecap="round"
        />
      ))}
      <circle cx="40" cy="40" r="4" fill="#FCD34D" />
    </svg>
  );
}

function TricolorSwagCorner() {
  return (
    <svg viewBox="0 0 96 56" className="w-20 h-12" aria-hidden="true">
      <path d="M0 0 L84 0 L0 44 Z" fill="#FF9933" opacity="0.72" />
      <path d="M0 10 L58 0 L0 32 Z" fill="#FFFFFF" opacity="0.88" />
      <path d="M0 20 L38 0 L0 22 Z" fill="#138808" opacity="0.80" />
    </svg>
  );
}

function LanternCorner({ accent, gold }: { accent: string; gold: string }) {
  return (
    <svg viewBox="0 0 80 96" className="w-16 h-20" aria-hidden="true">
      <line x1="40" y1="0" x2="40" y2="20" stroke={gold} strokeWidth="2" />
      <polygon points="40,18 26,32 54,32" fill={gold} />
      <rect x="24" y="32" width="32" height="36" rx="8" fill={accent} opacity="0.85" />
      <circle cx="40" cy="50" r="9" fill="#FEF08A" opacity="0.65" />
      <polygon points="40,80 28,68 52,68" fill={gold} />
    </svg>
  );
}

interface PortalFestivalLayerProps {
  theme: PortalThemeConfig;
  showDecorations: boolean;
  variant?: 'light' | 'dark';
}

export const PortalFestivalLayer = memo(function PortalFestivalLayer({
  theme,
  showDecorations,
  variant = 'light',
}: PortalFestivalLayerProps) {
  const bulbList = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        color: theme.lightBulbColors[i % theme.lightBulbColors.length] || theme.goldAccent,
        delay: `${(i * 0.45) % 3}s`,
        offset: i % 2 === 0 ? 5 : 8,
      })),
    [theme.lightBulbColors, theme.goldAccent]
  );

  if (!showDecorations || theme.id === 'default') return null;

  return (
    <>
      {/* Top festive garland ribbon */}
      <div
        aria-hidden="true"
        className="no-print fixed top-0 left-0 right-0 h-[3px] z-[60] pointer-events-none"
        style={{ background: theme.garlandGradient }}
      />

      {/* Twinkling fairy lights */}
      <div
        aria-hidden="true"
        className="no-print xmas-lights-row fixed top-[3px] left-0 right-0 h-4 flex items-start justify-around px-6 z-[55] pointer-events-none overflow-hidden"
      >
        {bulbList.map((b, i) => (
          <span
            key={i}
            className="xmas-bulb rounded-full"
            style={{
              width: '6px',
              height: '6px',
              marginTop: `${b.offset - 4}px`,
              backgroundColor: b.color,
              boxShadow: `0 0 6px ${b.color}`,
              animationDelay: b.delay,
            }}
          />
        ))}
      </div>

      {/* Festival-specific top corner accents */}
      {theme.motif === 'christmas' && (
        <>
          <div aria-hidden="true" className="no-print fixed top-0 left-0 z-[45] pointer-events-none opacity-80 hidden sm:block">
            <ChristmasHollyCorner />
          </div>
          <div aria-hidden="true" className="no-print fixed top-0 right-0 z-[45] pointer-events-none opacity-80 hidden sm:block -scale-x-100">
            <ChristmasHollyCorner />
          </div>
          <div aria-hidden="true" className="no-print xmas-santa-track fixed top-[58px] left-0 right-0 h-14 z-[35] pointer-events-none overflow-hidden hidden md:block">
            <div className={`xmas-santa-sleigh inline-block ${variant === 'dark' ? 'opacity-45' : 'opacity-28'}`}>
              <SantaSleighSvg />
            </div>
          </div>
        </>
      )}

      {theme.motif === 'tricolor' && (
        <>
          <div aria-hidden="true" className="no-print fixed top-0 left-0 z-[45] pointer-events-none hidden sm:block">
            <TricolorSwagCorner />
          </div>
          <div aria-hidden="true" className="no-print fixed top-0 right-0 z-[45] pointer-events-none hidden sm:block -scale-x-100">
            <TricolorSwagCorner />
          </div>
        </>
      )}

      {theme.motif === 'lanterns' && (
        <>
          <div aria-hidden="true" className="no-print fixed top-1 right-6 z-[40] pointer-events-none opacity-75 hidden md:block">
            <LanternCorner accent={theme.accent} gold={theme.goldAccent} />
          </div>
        </>
      )}

      {/* Drifting particles */}
      {theme.particleStyle !== 'none' && (
        <div
          aria-hidden="true"
          className="no-print xmas-snow-container fixed inset-0 overflow-hidden pointer-events-none z-[40]"
        >
          {PARTICLES.map((p, idx) => {
            const pColor =
              theme.particleStyle === 'snow'
                ? variant === 'dark'
                  ? '#FEF3C7'
                  : theme.accentSecondary
                : [theme.goldAccent, theme.accent, theme.accentSecondary][idx % 3];

            return (
              <span
                key={idx}
                className="xmas-snowflake absolute -top-6 select-none flex items-center justify-center"
                style={{
                  left: p.left,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  opacity: p.opacity,
                  color: pColor,
                  animationDuration: p.duration,
                  animationDelay: p.delay,
                  ['--xmas-drift' as string]: p.drift,
                }}
              >
                {theme.particleStyle === 'snow' && <Snowflake className="w-full h-full" />}
                {theme.particleStyle === 'sparkles' && <Sparkles className="w-full h-full" />}
                {theme.particleStyle === 'hearts' && <Heart className="w-full h-full fill-current" />}
                {theme.particleStyle === 'confetti' && (
                  <span
                    className="block w-full h-1.5 rounded-xs"
                    style={{ backgroundColor: pColor }}
                  />
                )}
                {theme.particleStyle === 'petals' && (
                  <span
                    className="block w-full h-full rounded-full"
                    style={{ backgroundColor: pColor, borderRadius: '60% 20% 60% 20%' }}
                  />
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* Discreet bottom-right motif (desktop only, never blocks UI) */}
      <div
        aria-hidden="true"
        className={`no-print fixed bottom-1 right-2 z-[32] pointer-events-none hidden lg:block ${
          variant === 'dark' ? 'opacity-65' : 'opacity-55'
        }`}
      >
        {theme.motif === 'christmas' && <ChristmasTreeCorner />}
        {theme.motif === 'pongal' && <PongalPotCorner />}
        {theme.motif === 'diyas' && <DiyaCorner />}
        {theme.motif === 'fireworks' && <FireworksCorner color={theme.accent} />}
        {theme.motif === 'petals' && (
          <span className="text-4xl opacity-80">{theme.badgeEmoji}</span>
        )}
        {theme.motif === 'wellness' && (
          <span className="text-4xl opacity-75">{theme.badgeEmoji}</span>
        )}
      </div>
    </>
  );
});

interface PortalGreetingPillProps {
  theme: PortalThemeConfig;
  variant?: 'light' | 'dark';
}

export const PortalGreetingPill = memo(function PortalGreetingPill({
  theme,
  variant = 'light',
}: PortalGreetingPillProps) {
  if (theme.id === 'default') return null;

  return (
    <span
      className="no-print hidden xl:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border shadow-xs"
      style={
        variant === 'dark'
          ? {
              background: `linear-gradient(90deg, ${theme.accent}CC, ${theme.sidebarFrom}EE)`,
              borderColor: `${theme.goldAccent}66`,
              color: '#FEF3C7',
            }
          : {
              background: `linear-gradient(90deg, ${theme.lightCanvas}, #FFFFFF)`,
              borderColor: `${theme.accent}44`,
              color: theme.sidebarFrom,
            }
      }
      title={`${theme.name} theme active on Super Admin, Admin & Clinic portals (User & Review portals unchanged)`}
    >
      <span aria-hidden="true">{theme.badgeEmoji}</span>
      <span>{theme.shortGreeting}</span>
    </span>
  );
});
