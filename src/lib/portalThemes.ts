export type ThemeMotif =
  | 'none'
  | 'christmas'
  | 'fireworks'
  | 'pongal'
  | 'diyas'
  | 'tricolor'
  | 'petals'
  | 'lanterns'
  | 'wellness';

export type ThemeParticleStyle =
  | 'none'
  | 'snow'
  | 'confetti'
  | 'sparkles'
  | 'petals'
  | 'hearts';

export interface PortalThemeConfig {
  id: string;
  name: string;
  shortGreeting: string;
  badgeEmoji: string;
  description: string;
  seasonHint: string;
  builtIn?: boolean;
  sidebarFrom: string;
  sidebarTo: string;
  lightCanvas: string;
  darkCanvas: string;
  darkCard: string;
  accent: string;
  accentSecondary: string;
  goldAccent: string;
  garlandGradient: string;
  lightBulbColors: string[];
  motif: ThemeMotif;
  particleStyle: ThemeParticleStyle;
}

export interface PortalThemeSettings {
  activeThemeId: string;
  showDecorations: boolean;
  customThemes: PortalThemeConfig[];
}

export const BUILT_IN_PORTAL_THEMES: PortalThemeConfig[] = [
  {
    id: 'default',
    name: 'Default Classic',
    shortGreeting: 'Classic Theme',
    badgeEmoji: '💜',
    description: 'Standard royal-violet clinic workspace with no seasonal decorations.',
    seasonHint: 'All Year',
    builtIn: true,
    sidebarFrom: '#23084E',
    sidebarTo: '#170536',
    lightCanvas: '#FAF8FF',
    darkCanvas: '#0F0824',
    darkCard: '#180E38',
    accent: '#5B21B6',
    accentSecondary: '#6D28D9',
    goldAccent: '#F59E0B',
    garlandGradient: 'linear-gradient(90deg, #23084E, #6D28D9, #A78BFA)',
    lightBulbColors: ['#A78BFA', '#6D28D9', '#C4B5FD', '#7C3AED'],
    motif: 'none',
    particleStyle: 'none',
  },
  {
    id: 'christmas',
    name: 'Christmas',
    shortGreeting: 'Merry Christmas',
    badgeEmoji: '🎄',
    description: 'Evergreen pine, holly crimson, warm gold, snowfall, Santa sleigh & tree.',
    seasonHint: 'December',
    builtIn: true,
    sidebarFrom: '#0D3F31',
    sidebarTo: '#061E17',
    lightCanvas: '#F4FAF7',
    darkCanvas: '#061A14',
    darkCard: '#0D2A21',
    accent: '#B91C1C',
    accentSecondary: '#0F5132',
    goldAccent: '#F59E0B',
    garlandGradient:
      'linear-gradient(90deg, #0D4F3C 0%, #B91C1C 25%, #F59E0B 50%, #0F766E 75%, #B91C1C 100%)',
    lightBulbColors: ['#F59E0B', '#DC2626', '#10B981', '#38BDF8'],
    motif: 'christmas',
    particleStyle: 'snow',
  },
  {
    id: 'new_year',
    name: 'New Year',
    shortGreeting: 'Happy New Year',
    badgeEmoji: '🎆',
    description: 'Midnight navy, champagne gold, silver shimmer, fireworks & celebration confetti.',
    seasonHint: 'Jan 1',
    builtIn: true,
    sidebarFrom: '#0F172A',
    sidebarTo: '#020617',
    lightCanvas: '#F8FAFC',
    darkCanvas: '#060B18',
    darkCard: '#111A30',
    accent: '#D97706',
    accentSecondary: '#1E3A8A',
    goldAccent: '#FCD34D',
    garlandGradient:
      'linear-gradient(90deg, #0F172A 0%, #F59E0B 30%, #FDE68A 50%, #2563EB 75%, #0F172A 100%)',
    lightBulbColors: ['#FCD34D', '#60A5FA', '#F8FAFC', '#F59E0B'],
    motif: 'fireworks',
    particleStyle: 'confetti',
  },
  {
    id: 'pongal',
    name: 'Pongal (பொங்கல்)',
    shortGreeting: 'இனிய பொங்கல் நல்வாழ்த்துக்கள்',
    badgeEmoji: '🌾',
    description: 'Harvest terracotta, turmeric gold, sugarcane green, Pongal pot & kolam motifs.',
    seasonHint: 'January',
    builtIn: true,
    sidebarFrom: '#7C2D12',
    sidebarTo: '#431407',
    lightCanvas: '#FFFBF2',
    darkCanvas: '#1D0F07',
    darkCard: '#2E1A0E',
    accent: '#B45309',
    accentSecondary: '#15803D',
    goldAccent: '#FBBF24',
    garlandGradient:
      'linear-gradient(90deg, #15803D 0%, #F59E0B 30%, #EA580C 60%, #FACC15 80%, #15803D 100%)',
    lightBulbColors: ['#FBBF24', '#EA580C', '#16A34A', '#FDE047'],
    motif: 'pongal',
    particleStyle: 'petals',
  },
  {
    id: 'tamil_new_year',
    name: 'Tamil New Year (புத்தாண்டு)',
    shortGreeting: 'இனிய தமிழ்ப் புத்தாண்டு',
    badgeEmoji: '🌼',
    description: 'Mango-leaf green, saffron gold, vermilion accents & floral petals.',
    seasonHint: 'April 14',
    builtIn: true,
    sidebarFrom: '#14532D',
    sidebarTo: '#052E16',
    lightCanvas: '#FEFCF3',
    darkCanvas: '#0B1E12',
    darkCard: '#14301E',
    accent: '#C2410C',
    accentSecondary: '#CA8A04',
    goldAccent: '#FACC15',
    garlandGradient:
      'linear-gradient(90deg, #16A34A 0%, #FACC15 35%, #DC2626 65%, #F59E0B 100%)',
    lightBulbColors: ['#FACC15', '#16A34A', '#EF4444', '#F59E0B'],
    motif: 'pongal',
    particleStyle: 'petals',
  },
  {
    id: 'diwali',
    name: 'Diwali (தீபாவளி)',
    shortGreeting: 'Happy Diwali',
    badgeEmoji: '🪔',
    description: 'Royal maroon, glowing diya gold, warm sparkles & festive oil lamp accents.',
    seasonHint: 'Oct / Nov',
    builtIn: true,
    sidebarFrom: '#4A0E4E',
    sidebarTo: '#240729',
    lightCanvas: '#FFF8F1',
    darkCanvas: '#18081C',
    darkCard: '#2B1130',
    accent: '#D97706',
    accentSecondary: '#BE123C',
    goldAccent: '#FDE047',
    garlandGradient:
      'linear-gradient(90deg, #7E22CE 0%, #F59E0B 30%, #BE123C 60%, #FDE047 85%, #7E22CE 100%)',
    lightBulbColors: ['#FDE047', '#F97316', '#E11D48', '#C084FC'],
    motif: 'diyas',
    particleStyle: 'sparkles',
  },
  {
    id: 'republic_day',
    name: 'Republic Day',
    shortGreeting: 'Happy Republic Day',
    badgeEmoji: '🇮🇳',
    description: 'Deep navy, saffron, pure white & India green ribbon accents.',
    seasonHint: 'Jan 26',
    builtIn: true,
    sidebarFrom: '#1E3A8A',
    sidebarTo: '#0F1F52',
    lightCanvas: '#F8FAFC',
    darkCanvas: '#081229',
    darkCard: '#122245',
    accent: '#EA580C',
    accentSecondary: '#15803D',
    goldAccent: '#FDBA74',
    garlandGradient:
      'linear-gradient(90deg, #FF9933 0%, #FF9933 33%, #FFFFFF 33%, #FFFFFF 66%, #138808 66%, #138808 100%)',
    lightBulbColors: ['#FF9933', '#FFFFFF', '#138808', '#3B82F6'],
    motif: 'tricolor',
    particleStyle: 'petals',
  },
  {
    id: 'independence_day',
    name: 'Independence Day',
    shortGreeting: 'Happy Independence Day',
    badgeEmoji: '🕊️',
    description: 'Classic tricolor pride with deep forest green & saffron accents.',
    seasonHint: 'Aug 15',
    builtIn: true,
    sidebarFrom: '#0F5132',
    sidebarTo: '#062C1B',
    lightCanvas: '#F7FBF8',
    darkCanvas: '#061D13',
    darkCard: '#0F2E20',
    accent: '#EA580C',
    accentSecondary: '#138808',
    goldAccent: '#FDBA74',
    garlandGradient:
      'linear-gradient(90deg, #FF9933 0%, #FF9933 33%, #FFFFFF 33%, #FFFFFF 66%, #138808 66%, #138808 100%)',
    lightBulbColors: ['#FF9933', '#F8FAFC', '#138808', '#60A5FA'],
    motif: 'tricolor',
    particleStyle: 'sparkles',
  },
  {
    id: 'holi',
    name: 'Holi Festival',
    shortGreeting: 'Happy Holi',
    badgeEmoji: '🎨',
    description: 'Joyful berry magenta, turquoise, marigold & soft color confetti.',
    seasonHint: 'March',
    builtIn: true,
    sidebarFrom: '#831843',
    sidebarTo: '#4C0D29',
    lightCanvas: '#FFF7FB',
    darkCanvas: '#1D0916',
    darkCard: '#301025',
    accent: '#DB2777',
    accentSecondary: '#0D9488',
    goldAccent: '#FACC15',
    garlandGradient:
      'linear-gradient(90deg, #EC4899 0%, #FACC15 25%, #14B8A6 50%, #8B5CF6 75%, #F97316 100%)',
    lightBulbColors: ['#EC4899', '#FACC15', '#14B8A6', '#A78BFA'],
    motif: 'petals',
    particleStyle: 'confetti',
  },
  {
    id: 'onam',
    name: 'Onam Festival',
    shortGreeting: 'Happy Onam',
    badgeEmoji: '🌸',
    description: 'Kasavu ivory-gold, palm green & floral pookalam petals.',
    seasonHint: 'Aug / Sep',
    builtIn: true,
    sidebarFrom: '#166534',
    sidebarTo: '#0A3D1F',
    lightCanvas: '#FFFEF5',
    darkCanvas: '#0B1D12',
    darkCard: '#14301E',
    accent: '#CA8A04',
    accentSecondary: '#15803D',
    goldAccent: '#FDE047',
    garlandGradient:
      'linear-gradient(90deg, #166534 0%, #FACC15 35%, #FEF08A 55%, #EA580C 80%, #166534 100%)',
    lightBulbColors: ['#FDE047', '#F97316', '#22C55E', '#FEF9C3'],
    motif: 'petals',
    particleStyle: 'petals',
  },
  {
    id: 'ayudha_pooja',
    name: 'Ayudha Pooja & Navaratri',
    shortGreeting: 'Happy Ayudha Pooja',
    badgeEmoji: '🌺',
    description: 'Warm kumkum red, turmeric yellow, banana leaf green & subtle sparkles.',
    seasonHint: 'Oct',
    builtIn: true,
    sidebarFrom: '#7F1D1D',
    sidebarTo: '#450A0A',
    lightCanvas: '#FFF9F0',
    darkCanvas: '#1C0A0A',
    darkCard: '#2E1212',
    accent: '#D97706',
    accentSecondary: '#DC2626',
    goldAccent: '#FCD34D',
    garlandGradient:
      'linear-gradient(90deg, #15803D 0%, #F59E0B 35%, #DC2626 70%, #FACC15 100%)',
    lightBulbColors: ['#FCD34D', '#EF4444', '#22C55E', '#F97316'],
    motif: 'diyas',
    particleStyle: 'petals',
  },
  {
    id: 'eid',
    name: 'Eid Mubarak',
    shortGreeting: 'Eid Mubarak',
    badgeEmoji: '🌙',
    description: 'Deep teal-emerald, crescent gold & serene lantern glow.',
    seasonHint: 'Seasonal',
    builtIn: true,
    sidebarFrom: '#064E3B',
    sidebarTo: '#022C22',
    lightCanvas: '#F3FBF8',
    darkCanvas: '#041A14',
    darkCard: '#0A2C22',
    accent: '#059669',
    accentSecondary: '#D97706',
    goldAccent: '#FCD34D',
    garlandGradient:
      'linear-gradient(90deg, #065F46 0%, #F59E0B 50%, #047857 100%)',
    lightBulbColors: ['#FCD34D', '#34D399', '#FEF3C7', '#10B981'],
    motif: 'lanterns',
    particleStyle: 'sparkles',
  },
  {
    id: 'womens_day',
    name: "Women's Day",
    shortGreeting: "Happy Women's Day",
    badgeEmoji: '🌷',
    description: 'Graceful plum, rose gold, soft blush & floating floral petals.',
    seasonHint: 'March 8',
    builtIn: true,
    sidebarFrom: '#581C87',
    sidebarTo: '#3B0764',
    lightCanvas: '#FDF6FA',
    darkCanvas: '#180824',
    darkCard: '#29103B',
    accent: '#BE185D',
    accentSecondary: '#9333EA',
    goldAccent: '#F9A8D4',
    garlandGradient:
      'linear-gradient(90deg, #7E22CE 0%, #EC4899 50%, #F472B6 75%, #7E22CE 100%)',
    lightBulbColors: ['#F472B6', '#C084FC', '#FBCFE8', '#EC4899'],
    motif: 'petals',
    particleStyle: 'hearts',
  },
  {
    id: 'world_physio_day',
    name: 'World Physio Day',
    shortGreeting: 'World Physiotherapy Day',
    badgeEmoji: '💙',
    description: 'Healing ocean teal, crisp mint & calm recovery sparkles for clinic pride.',
    seasonHint: 'Sep 8',
    builtIn: true,
    sidebarFrom: '#0F4C5C',
    sidebarTo: '#082F3A',
    lightCanvas: '#F2FAFC',
    darkCanvas: '#061B22',
    darkCard: '#0E2E38',
    accent: '#0D9488',
    accentSecondary: '#0284C7',
    goldAccent: '#67E8F9',
    garlandGradient:
      'linear-gradient(90deg, #0F766E 0%, #0EA5E9 50%, #10B981 100%)',
    lightBulbColors: ['#2DD4BF', '#38BDF8', '#6EE7B7', '#A5F3FC'],
    motif: 'wellness',
    particleStyle: 'sparkles',
  },
];

export const THEME_COLOR_MOODS = [
  {
    label: 'Evergreen & Holly',
    sidebarFrom: '#0D3F31',
    sidebarTo: '#061E17',
    lightCanvas: '#F4FAF7',
    darkCanvas: '#061A14',
    darkCard: '#0D2A21',
    accent: '#B91C1C',
    accentSecondary: '#0F5132',
    goldAccent: '#F59E0B',
  },
  {
    label: 'Harvest Terracotta',
    sidebarFrom: '#7C2D12',
    sidebarTo: '#431407',
    lightCanvas: '#FFFBF2',
    darkCanvas: '#1D0F07',
    darkCard: '#2E1A0E',
    accent: '#B45309',
    accentSecondary: '#15803D',
    goldAccent: '#FBBF24',
  },
  {
    label: 'Midnight Celebration',
    sidebarFrom: '#0F172A',
    sidebarTo: '#020617',
    lightCanvas: '#F8FAFC',
    darkCanvas: '#060B18',
    darkCard: '#111A30',
    accent: '#D97706',
    accentSecondary: '#2563EB',
    goldAccent: '#FCD34D',
  },
  {
    label: 'Royal Maroon & Gold',
    sidebarFrom: '#6D143B',
    sidebarTo: '#38091E',
    lightCanvas: '#FFF6F8',
    darkCanvas: '#1C0711',
    darkCard: '#2F0E1D',
    accent: '#D97706',
    accentSecondary: '#BE123C',
    goldAccent: '#FDE047',
  },
  {
    label: 'Healing Ocean Teal',
    sidebarFrom: '#0F4C5C',
    sidebarTo: '#082F3A',
    lightCanvas: '#F2FAFC',
    darkCanvas: '#061B22',
    darkCard: '#0E2E38',
    accent: '#0D9488',
    accentSecondary: '#0284C7',
    goldAccent: '#67E8F9',
  },
  {
    label: 'Spring Blossom Rose',
    sidebarFrom: '#831843',
    sidebarTo: '#4A0D27',
    lightCanvas: '#FFF7FA',
    darkCanvas: '#1B0711',
    darkCard: '#2C0D1D',
    accent: '#DB2777',
    accentSecondary: '#7E22CE',
    goldAccent: '#FBCFE8',
  },
] as const;

export function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim());
}

export function resolvePortalThemeSettings(features?: {
  portalThemeSettings?: Partial<PortalThemeSettings>;
  portalChristmasTheme?: boolean;
}): PortalThemeSettings {
  const raw = features?.portalThemeSettings;
  const customThemes = Array.isArray(raw?.customThemes)
    ? raw.customThemes.filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
    : [];

  let activeThemeId = 'christmas';
  if (typeof raw?.activeThemeId === 'string' && raw.activeThemeId.trim()) {
    activeThemeId = raw.activeThemeId.trim();
  } else if (features?.portalChristmasTheme === false) {
    activeThemeId = 'default';
  }

  return {
    activeThemeId,
    showDecorations: raw?.showDecorations !== false,
    customThemes,
  };
}

export function getAllPortalThemes(features?: {
  portalThemeSettings?: Partial<PortalThemeSettings>;
  portalChristmasTheme?: boolean;
}): PortalThemeConfig[] {
  const settings = resolvePortalThemeSettings(features);
  return [...BUILT_IN_PORTAL_THEMES, ...settings.customThemes];
}

export function getActivePortalTheme(features?: {
  portalThemeSettings?: Partial<PortalThemeSettings>;
  portalChristmasTheme?: boolean;
}): { theme: PortalThemeConfig; showDecorations: boolean; isDefault: boolean } {
  const settings = resolvePortalThemeSettings(features);
  const all = [...BUILT_IN_PORTAL_THEMES, ...settings.customThemes];
  const found =
    all.find((t) => t.id === settings.activeThemeId) || BUILT_IN_PORTAL_THEMES[0];
  return {
    theme: found,
    showDecorations: settings.showDecorations && found.id !== 'default',
    isDefault: found.id === 'default',
  };
}

export function buildThemeCssVars(theme: PortalThemeConfig): Record<string, string> {
  return {
    '--pt-sidebar-from': theme.sidebarFrom,
    '--pt-sidebar-to': theme.sidebarTo,
    '--pt-light-canvas': theme.lightCanvas,
    '--pt-dark-canvas': theme.darkCanvas,
    '--pt-dark-card': theme.darkCard,
    '--pt-accent': theme.accent,
    '--pt-accent-2': theme.accentSecondary,
    '--pt-gold': theme.goldAccent,
    '--pt-garland': theme.garlandGradient,
  };
}
