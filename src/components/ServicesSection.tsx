import { useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Language, ServiceCategory } from '../data/clinicData';
import { ClinicMediaConfig, ManagedService } from '../data/defaultCmsConfig';
import { UITranslations } from '../data/translations';
import { resolveServiceImage } from './PhysioLoader';

interface ServicesSectionProps {
  lang: Language;
  t: UITranslations;
  services: ManagedService[];
  media?: ClinicMediaConfig;
  selectedServiceId: string;
  onSelectService: (serviceId: string) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function ServicesSection({
  lang,
  t,
  services,
  media,
  selectedServiceId,
  onSelectService,
}: ServicesSectionProps) {
  const [filter, setFilter] = useState<ServiceCategory>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activeServices = services.filter((s) => s.active !== false);
  const filteredServices =
    filter === 'all'
      ? activeServices
      : activeServices.filter((s) => s.category === filter);

  return (
    <section
      id="services"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-12"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#5B21B6] tracking-wide mb-2">
            {t.services.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#23084E] text-balance mb-3">
            {t.services.heading}
          </h2>
          <p className="text-sm sm:text-base text-[#4D3F68] leading-relaxed">
            {t.services.subheading}
          </p>
        </div>

        {/* Interactive Filter Tabs with Shared Layout Spring Surface */}
        <div
          role="tablist"
          aria-label="Filter Orthopedic Services"
          className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1.5 bg-[#F3EEFC] border border-[#E5DDF5] rounded-2xl w-full sm:w-auto self-start lg:self-auto"
        >
          {(
            [
              { id: 'all', label: t.services.filters.all },
              { id: 'spine', label: t.services.filters.spine },
              { id: 'limbs', label: t.services.filters.limbs },
              { id: 'fracture', label: t.services.filters.fracture },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`relative px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-[#23084E]' : 'text-[#4D3F68] hover:text-[#23084E]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="servicesFilterTabBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-white rounded-xl shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </motion.div>

      {/* Asymmetric Editorial Bento Grid with Velvet Royal Violet Featured Card */}
      <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <AnimatePresence mode="popLayout">
          {filteredServices.map((service, index) => {
            const resolvedImg = resolveServiceImage(service, media);
            const isFeaturedWithPhoto = Boolean(resolvedImg && filter === 'all');
            const isFractureDark = service.id === 'post-fracture-rehab';
            const isSelected = service.id === selectedServiceId;

            return (
              <motion.article
                key={service.id}
                layout
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{
                  duration: 0.35,
                  delay: Math.min(index * 0.04, 0.2),
                  ease: EASE_OUT,
                }}
                whileHover={{ y: -4 }}
                className={`group rounded-3xl border transition-all duration-150 overflow-hidden flex flex-col justify-between ${
                  isFeaturedWithPhoto ? 'md:col-span-2 lg:col-span-2' : ''
                } ${
                  isFractureDark
                    ? 'bg-gradient-to-br from-[#23084E] via-[#2C0C5E] to-[#3B0F7A] text-white border-[#3B0F7A] shadow-lg shadow-[#23084E]/15'
                    : isSelected
                    ? 'bg-white border-[#5B21B6] ring-1 ring-[#5B21B6] shadow-md shadow-[#5B21B6]/10'
                    : 'bg-white border-[#E5DDF5] hover:border-[#7C3AED] hover:shadow-md hover:shadow-[#23084E]/6'
                }`}
              >
                <div
                  className={`flex flex-col ${
                    isFeaturedWithPhoto ? 'sm:grid sm:grid-cols-12 h-full' : 'h-full'
                  }`}
                >
                  {isFeaturedWithPhoto && resolvedImg && (
                    <div className="sm:col-span-5 relative min-h-[220px] sm:min-h-full bg-[#F3EEFC] overflow-hidden">
                      {!failedImages[service.id + resolvedImg] ? (
                        <img
                          src={resolvedImg}
                          alt={service.title[lang]}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [service.id + resolvedImg]: true,
                            }))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-6 bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white font-display text-lg font-semibold">
                          {service.number}. {service.title[lang]}
                        </div>
                      )}
                    </div>
                  )}

                  <div
                    className={`p-6 sm:p-7 flex flex-col justify-between flex-1 ${
                      isFeaturedWithPhoto ? 'sm:col-span-7' : ''
                    }`}
                  >
                    <div>
                      <div
                        className={`flex items-center justify-between gap-3 text-xs mb-3 ${
                          isFractureDark ? 'text-purple-200' : 'text-[#4D3F68]'
                        }`}
                      >
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            isFractureDark ? 'text-purple-200' : 'text-[#5B21B6]'
                          }`}
                        >
                          {service.number}.
                        </span>
                        <span className="truncate font-mono text-[11px]">
                          {service.recoveryWindow[lang]}
                        </span>
                      </div>

                      <h3
                        className={`font-display text-xl font-bold mb-1.5 ${
                          isFractureDark ? 'text-white' : 'text-[#23084E]'
                        }`}
                      >
                        {service.title[lang]}
                      </h3>

                      <p
                        className={`text-xs font-medium mb-4 ${
                          isFractureDark ? 'text-purple-200' : 'text-[#5B21B6]'
                        }`}
                      >
                        {service.subtitle[lang]}
                      </p>

                      <p
                        className={`text-sm leading-relaxed mb-5 ${
                          isFractureDark ? 'text-purple-100' : 'text-[#4D3F68]'
                        }`}
                      >
                        {service.description[lang]}
                      </p>

                      <ul className="space-y-1.5 mb-6">
                        {service.modalities.map((m, i) => (
                          <li
                            key={i}
                            className={`flex items-center gap-2 text-xs ${
                              isFractureDark ? 'text-purple-50' : 'text-[#170F26]'
                            }`}
                          >
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isFractureDark ? 'text-purple-300' : 'text-[#5B21B6]'
                              }`}
                            />
                            <span>{m[lang]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className={`pt-4 border-t flex items-center justify-between ${
                        isFractureDark ? 'border-white/15' : 'border-[#E5DDF5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectService(service.id)}
                        className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 py-1 ${
                          isFractureDark
                            ? 'text-white hover:text-purple-200'
                            : 'text-[#5B21B6] hover:text-[#23084E]'
                        }`}
                      >
                        {t.services.selectForBooking}
                        <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </motion.div>
    </section>
  );
}
