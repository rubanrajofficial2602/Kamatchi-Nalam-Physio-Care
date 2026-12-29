import { useState } from 'react';
import { ArrowRight, Check, Layers } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Language } from '../data/clinicData';
import { ManagedBodyZone, ManagedService } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';
import { RealHuman360Viewer } from './RealHuman360Viewer';

interface BodyPainExplorerProps {
  lang: Language;
  t: UITranslations;
  bodyZones: ManagedBodyZone[];
  services: ManagedService[];
  onSelectServiceForBooking: (serviceId: string) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function BodyPainExplorer({
  lang,
  t,
  bodyZones,
  services,
  onSelectServiceForBooking,
}: BodyPainExplorerProps) {
  const activeZones = bodyZones.filter((z) => z.active !== false);
  const activeServices = services.filter((s) => s.active !== false);

  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    activeZones[0]?.id || 'neck'
  );

  const activeZone =
    activeZones.find((z) => z.id === selectedZoneId) || activeZones[0];
  const activeService =
    activeServices.find((s) => s.id === activeZone?.serviceId) ||
    activeServices[0];

  if (!activeZone || !activeService) return null;

  const handleZoneClick = (zoneId: string) => {
    setSelectedZoneId(zoneId);
  };

  return (
    <section
      id="body-map"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#5B21B6] tracking-wide mb-2">
            {t.bodyMap.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] text-balance mb-3">
            {t.bodyMap.heading}
          </h2>
          <p className="text-base text-[#4D3F68] leading-relaxed">
            {t.bodyMap.subheading}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B21B6] whitespace-nowrap shrink-0">
          <Layers className="w-4 h-4" />
          <span>360° Real-Model Body Explorer</span>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Interactive 360° Real Female Human Viewport + Quick Zone Selector */}
        <div className="lg:col-span-6 bg-white border border-[#E5DDF5] rounded-3xl p-4 sm:p-6 flex flex-col justify-between shadow-sm shadow-[#23084E]/5">
          <RealHuman360Viewer
            lang={lang}
            zones={activeZones}
            selectedZoneId={activeZone.id}
            anteriorLabel={t.bodyMap.anteriorBtn}
            posteriorLabel={t.bodyMap.posteriorBtn}
            onSelectZone={(zoneId) => handleZoneClick(zoneId)}
          />

          <div className="mt-5 pt-4 border-t border-[#E5DDF5] flex flex-wrap gap-2">
            {activeZones.map((zone) => {
              const isSelected = zone.id === activeZone.id;
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => handleZoneClick(zone.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-[#23084E] text-white border-[#23084E] shadow-xs'
                      : 'bg-[#FAF8FF] text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6] hover:text-[#23084E]'
                  }`}
                >
                  {zone.label[lang]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Animated Royal Violet Clinical Dossier Panel */}
        <div className="lg:col-span-6 bg-gradient-to-br from-[#23084E] via-[#2B0B5E] to-[#3B0F7A] text-white rounded-3xl p-7 sm:p-10 flex flex-col justify-between overflow-hidden shadow-xl shadow-[#23084E]/15 relative">
          {/* Subtle Architectural Corner Rings */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full border border-purple-300/15"
          />

          <AnimatePresence mode="wait">
            <motion.div
              key={activeService.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="relative z-10"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-purple-200 mb-4 font-mono tabular-nums">
                <span className="text-white font-semibold">{activeService.number}</span>
                <span aria-hidden="true">·</span>
                <span>{activeZone.label[lang]}</span>
                <span aria-hidden="true">·</span>
                <span>{activeService.subtitle[lang]}</span>
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white mb-4">
                {activeService.title[lang]}
              </h3>

              <p className="text-base text-purple-100 leading-relaxed mb-8 max-w-2xl">
                {activeService.description[lang]}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-y border-white/15">
                <div>
                  <p className="text-xs font-medium text-purple-200 mb-2">
                    {t.bodyMap.recoveryLabel}
                  </p>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    {activeService.recoveryWindow[lang]}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-purple-200 mb-2">
                    {t.bodyMap.modalitiesLabel}
                  </p>
                  <ul className="space-y-2.5">
                    {activeService.modalities.map((mod, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-sm text-purple-50"
                      >
                        <Check className="w-4 h-4 text-purple-300 shrink-0 mt-0.5" />
                        <span>{mod[lang]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="relative z-10 pt-8 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-purple-200 font-mono">
              45-Min 1-on-1 Assessment
            </span>
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15 }}
              onClick={() => onSelectServiceForBooking(activeService.id)}
              className="inline-flex items-center gap-2 px-6 py-3.5 bg-white text-[#23084E] hover:bg-purple-50 text-sm font-semibold rounded-xl shadow-md transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {t.bodyMap.bookZoneCta}
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      </div>
    </section>
  );
}
