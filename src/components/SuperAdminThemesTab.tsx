import { FormEvent, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  BUILT_IN_PORTAL_THEMES,
  PortalThemeConfig,
  PortalThemeSettings,
  resolvePortalThemeSettings,
  THEME_COLOR_MOODS,
  ThemeMotif,
  ThemeParticleStyle,
} from '../lib/portalThemes';

interface SuperAdminThemesTabProps {
  cms: ClinicCmsConfig;
  saving: boolean;
  onSaveThemeSettings: (next: PortalThemeSettings, toastMessage: string) => Promise<void>;
}

const MOTIF_OPTIONS: { id: ThemeMotif; label: string }[] = [
  { id: 'none', label: 'Clean (Garland Only)' },
  { id: 'christmas', label: 'Christmas (Santa, Tree & Holly)' },
  { id: 'pongal', label: 'Pongal (Pot, Sugarcane & Sun)' },
  { id: 'diyas', label: 'Diyas / Lamps (Diwali & Pooja)' },
  { id: 'fireworks', label: 'Fireworks (New Year)' },
  { id: 'tricolor', label: 'Tricolor Ribbons (National Days)' },
  { id: 'lanterns', label: 'Lanterns (Eid & Night Festivals)' },
  { id: 'petals', label: 'Floral Corner Accent' },
  { id: 'wellness', label: 'Health & Wellness' },
];

const PARTICLE_OPTIONS: { id: ThemeParticleStyle; label: string }[] = [
  { id: 'none', label: 'No Falling Items' },
  { id: 'snow', label: 'Gentle Snowflakes' },
  { id: 'confetti', label: 'Celebration Confetti' },
  { id: 'sparkles', label: 'Golden Sparkles' },
  { id: 'petals', label: 'Marigold / Flower Petals' },
  { id: 'hearts', label: 'Floating Hearts' },
];

const EMOJI_PRESETS = ['🎉', '🎄', '🎆', '🌾', '🪔', '🇮🇳', '🎨', '🌸', '🌙', '🌺', '💙', '⭐', '🎊', '🩺'];

function buildGarlandFromColors(from: string, accent: string, gold: string, accent2: string): string {
  return `linear-gradient(90deg, ${from} 0%, ${accent} 30%, ${gold} 55%, ${accent2} 80%, ${from} 100%)`;
}

function emptyCustomTheme(): PortalThemeConfig {
  const mood = THEME_COLOR_MOODS[2];
  return {
    id: '',
    name: '',
    shortGreeting: '',
    badgeEmoji: '🎉',
    description: '',
    seasonHint: 'Custom',
    builtIn: false,
    sidebarFrom: mood.sidebarFrom,
    sidebarTo: mood.sidebarTo,
    lightCanvas: mood.lightCanvas,
    darkCanvas: mood.darkCanvas,
    darkCard: mood.darkCard,
    accent: mood.accent,
    accentSecondary: mood.accentSecondary,
    goldAccent: mood.goldAccent,
    garlandGradient: buildGarlandFromColors(
      mood.sidebarFrom,
      mood.accent,
      mood.goldAccent,
      mood.accentSecondary
    ),
    lightBulbColors: [mood.goldAccent, mood.accent, mood.accentSecondary, '#FFFFFF'],
    motif: 'fireworks',
    particleStyle: 'sparkles',
  };
}

export function SuperAdminThemesTab({
  cms,
  saving,
  onSaveThemeSettings,
}: SuperAdminThemesTabProps) {
  const settings = useMemo(
    () => resolvePortalThemeSettings(cms.features),
    [cms.features]
  );

  const allThemes = useMemo(
    () => [...BUILT_IN_PORTAL_THEMES, ...settings.customThemes],
    [settings.customThemes]
  );

  const activeTheme =
    allThemes.find((t) => t.id === settings.activeThemeId) || BUILT_IN_PORTAL_THEMES[0];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PortalThemeConfig>(() => emptyCustomTheme());
  const [activateOnSave, setActivateOnSave] = useState(true);

  const applyTheme = (theme: PortalThemeConfig) => {
    void onSaveThemeSettings(
      {
        ...settings,
        activeThemeId: theme.id,
      },
      theme.id === 'default'
        ? 'Default Classic theme restored across Super Admin, Admin & Clinic portals.'
        : `${theme.badgeEmoji} ${theme.name} theme applied across Super Admin, Admin & Clinic portals!`
    );
  };

  const toggleDecorations = () => {
    const nextDec = !settings.showDecorations;
    void onSaveThemeSettings(
      {
        ...settings,
        showDecorations: nextDec,
      },
      nextDec
        ? 'Festival decorations turned ON for all 3 staff portals.'
        : 'Festival decorations hidden (colors remain active).'
    );
  };

  const applyMoodPreset = (moodIdx: number) => {
    const mood = THEME_COLOR_MOODS[moodIdx];
    if (!mood) return;
    setForm((prev) => ({
      ...prev,
      sidebarFrom: mood.sidebarFrom,
      sidebarTo: mood.sidebarTo,
      lightCanvas: mood.lightCanvas,
      darkCanvas: mood.darkCanvas,
      darkCard: mood.darkCard,
      accent: mood.accent,
      accentSecondary: mood.accentSecondary,
      goldAccent: mood.goldAccent,
      garlandGradient: buildGarlandFromColors(
        mood.sidebarFrom,
        mood.accent,
        mood.goldAccent,
        mood.accentSecondary
      ),
      lightBulbColors: [mood.goldAccent, mood.accent, mood.accentSecondary, '#F8FAFC'],
    }));
  };

  const randomizeFestivePalette = () => {
    const idx = Math.floor(Math.random() * THEME_COLOR_MOODS.length);
    applyMoodPreset(idx);
  };

  const handleSaveCustomTheme = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (cleanName.length < 2) return;
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);
    const id = editingId || `custom_${slug || 'theme'}_${Date.now().toString(36).slice(-4)}`;

    const builtTheme: PortalThemeConfig = {
      ...form,
      id,
      name: cleanName.slice(0, 48),
      shortGreeting: (form.shortGreeting || `Happy ${cleanName}`).trim().slice(0, 48),
      badgeEmoji: (form.badgeEmoji || '🎉').trim().slice(0, 8),
      description: (form.description || `Custom ${cleanName} portal celebration theme.`).trim().slice(0, 140),
      seasonHint: (form.seasonHint || 'Custom').trim().slice(0, 24),
      builtIn: false,
      garlandGradient: buildGarlandFromColors(
        form.sidebarFrom,
        form.accent,
        form.goldAccent,
        form.accentSecondary
      ),
      lightBulbColors: [form.goldAccent, form.accent, form.accentSecondary, '#F8FAFC'],
    };

    const nextCustom = editingId
      ? settings.customThemes.map((t) => (t.id === editingId ? builtTheme : t))
      : [builtTheme, ...settings.customThemes].slice(0, 20);

    await onSaveThemeSettings(
      {
        ...settings,
        customThemes: nextCustom,
        activeThemeId: activateOnSave ? builtTheme.id : settings.activeThemeId,
      },
      editingId
        ? `Updated custom theme "${builtTheme.name}".`
        : `Created custom theme "${builtTheme.name}"${activateOnSave ? ' and applied it live!' : '!'}`
    );

    setEditingId(null);
    setForm(emptyCustomTheme());
  };

  const handleDeleteCustom = (id: string, name: string) => {
    const nextCustom = settings.customThemes.filter((t) => t.id !== id);
    const nextActive = settings.activeThemeId === id ? 'default' : settings.activeThemeId;
    void onSaveThemeSettings(
      {
        ...settings,
        customThemes: nextCustom,
        activeThemeId: nextActive,
      },
      `Removed custom theme "${name}".`
    );
  };

  return (
    <div className="space-y-6">
      {/* Live Active Theme Control Banner */}
      <div
        className="rounded-2xl p-6 border border-white/15 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{
          background: `linear-gradient(120deg, ${activeTheme.sidebarFrom}, ${activeTheme.sidebarTo})`,
        }}
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            <Palette className="w-3.5 h-3.5" />
            Live Across Super Admin · Admin · Clinic Portals (User &amp; Review Portals Untouched)
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <span>{activeTheme.badgeEmoji}</span>
            <span>Active Theme: {activeTheme.name}</span>
          </h2>
          <p className="text-xs text-white/80 max-w-2xl">
            {activeTheme.description} Click any festival card below to switch all three portals in
            one click, or generate your own custom festival theme. Saved to cloud so every publish
            keeps your selection.
          </p>
          <div
            className="h-1.5 w-full max-w-sm rounded-full mt-2"
            style={{ background: activeTheme.garlandGradient }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTheme.id !== 'default' && (
            <button
              type="button"
              disabled={saving}
              onClick={toggleDecorations}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white transition"
            >
              {settings.showDecorations ? 'Hide Decorations' : 'Show Decorations'}
            </button>
          )}
          <button
            type="button"
            disabled={saving || activeTheme.id === 'default'}
            onClick={() => applyTheme(BUILT_IN_PORTAL_THEMES[0])}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-45 text-[#1F0B42] text-xs font-extrabold transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Default Theme
          </button>
        </div>
      </div>

      {/* Built-in Festival & Holiday Theme Gallery */}
      <div className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              Festival &amp; Holiday Themes ({allThemes.length})
            </h3>
            <p className="text-[11px] text-purple-200/75">
              Click any card to change Super Admin, Admin &amp; Clinic portals instantly.
            </p>
          </div>
          {saving && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Syncing theme...
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {allThemes.map((t) => {
            const isActive = t.id === settings.activeThemeId;
            return (
              <div
                key={t.id}
                className={`rounded-2xl overflow-hidden border transition flex flex-col ${
                  isActive
                    ? 'border-amber-300 ring-2 ring-amber-300/40 bg-[#0F0824]'
                    : 'border-white/10 hover:border-white/30 bg-[#0F0824]'
                }`}
              >
                {/* Mini Theme Preview Strip */}
                <div
                  className="h-14 relative px-3 py-2 flex items-center justify-between"
                  style={{
                    background: `linear-gradient(120deg, ${t.sidebarFrom}, ${t.sidebarTo})`,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1"
                    style={{ background: t.garlandGradient }}
                  />
                  <span className="text-2xl drop-shadow">{t.badgeEmoji}</span>
                  <div className="flex items-center gap-1">
                    {[t.sidebarFrom, t.accent, t.goldAccent, t.accentSecondary].map((c, idx) => (
                      <span
                        key={idx}
                        className="w-3.5 h-3.5 rounded-full border border-white/40"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                {/* Details */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold text-white truncate">{t.name}</h4>
                      <span className="text-[10px] font-mono text-amber-300 shrink-0">
                        {t.seasonHint}
                      </span>
                    </div>
                    <p className="text-[11px] text-purple-200/75 line-clamp-2 leading-snug">
                      {t.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => applyTheme(t)}
                      className={`flex-1 py-2 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition ${
                        isActive
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                          : 'bg-white/10 hover:bg-amber-400 hover:text-[#1F0B42] text-white'
                      }`}
                    >
                      {isActive && <Check className="w-3.5 h-3.5" />}
                      {isActive ? 'Active Now' : 'Apply Theme'}
                    </button>
                    {!t.builtIn && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(t.id);
                            setForm({ ...t });
                            setActivateOnSave(isActive);
                          }}
                          title="Edit custom theme"
                          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-200"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(t.id, t.name)}
                          title="Delete custom theme"
                          className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Festival & Theme Generator */}
      <form
        onSubmit={(e) => void handleSaveCustomTheme(e)}
        className="rounded-2xl bg-[#180E38] border border-white/10 p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-300" />
              {editingId ? 'Edit Custom Festival Theme' : 'Create / Generate New Festival Theme'}
            </h3>
            <p className="text-[11px] text-purple-200/75">
              Design any festival, clinic anniversary, or special holiday theme in seconds.
            </p>
          </div>
          <button
            type="button"
            onClick={randomizeFestivePalette}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-amber-300"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Randomize Palette
          </button>
        </div>

        {/* Quick Color Mood Generator Buttons */}
        <div className="flex flex-wrap gap-2">
          {THEME_COLOR_MOODS.map((m, idx) => (
            <button
              key={m.label}
              type="button"
              onClick={() => applyMoodPreset(idx)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0F0824] border border-white/15 hover:border-amber-300/60 text-[11px] font-bold text-white transition"
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-white/30"
                style={{ background: `linear-gradient(135deg, ${m.sidebarFrom}, ${m.accent})` }}
              />
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Fields */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                maxLength={48}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Festival Name (e.g. Clinic Anniversary)"
                className="sm:col-span-2 px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
              />
              <input
                type="text"
                maxLength={24}
                value={form.seasonHint}
                onChange={(e) => setForm({ ...form, seasonHint: e.target.value })}
                placeholder="Month / Date"
                className="px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-amber-300 font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                maxLength={48}
                value={form.shortGreeting}
                onChange={(e) => setForm({ ...form, shortGreeting: e.target.value })}
                placeholder="Header Greeting (e.g. Happy Anniversary!)"
                className="sm:col-span-2 px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
              />
              <input
                type="text"
                maxLength={8}
                value={form.badgeEmoji}
                onChange={(e) => setForm({ ...form, badgeEmoji: e.target.value })}
                placeholder="Emoji"
                className="px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-sm text-center text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {EMOJI_PRESETS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setForm({ ...form, badgeEmoji: em })}
                  className={`w-8 h-8 rounded-lg text-base flex items-center justify-center border ${
                    form.badgeEmoji === em
                      ? 'bg-amber-400/25 border-amber-300'
                      : 'bg-[#0F0824] border-white/10 hover:border-white/30'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>

            <input
              type="text"
              maxLength={140}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Short description of this festival theme..."
              className="w-full px-3 py-2.5 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-[11px] font-bold text-purple-200">
                <span>Decoration Motif</span>
                <select
                  value={form.motif}
                  onChange={(e) => setForm({ ...form, motif: e.target.value as ThemeMotif })}
                  className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                >
                  {MOTIF_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[11px] font-bold text-purple-200">
                <span>Floating Particles</span>
                <select
                  value={form.particleStyle}
                  onChange={(e) =>
                    setForm({ ...form, particleStyle: e.target.value as ThemeParticleStyle })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#0F0824] border border-white/15 text-xs text-white"
                >
                  {PARTICLE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Color Pickers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  ['sidebarFrom', 'Sidebar Top'],
                  ['sidebarTo', 'Sidebar Bottom'],
                  ['accent', 'Accent Color'],
                  ['goldAccent', 'Gold Highlight'],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex flex-col gap-1 p-2 rounded-xl bg-[#0F0824] border border-white/10 text-[10px] font-bold text-purple-200"
                >
                  <span>{label}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={form[field]}
                      onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <span className="font-mono text-[10px] text-white">{form[field]}</span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Live Dual Preview */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0F0824] border border-white/10 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                Live Preview (All 3 Portals)
              </p>

              {/* Light Portal Mock */}
              <div className="rounded-xl overflow-hidden border border-white/15 flex h-24">
                <div
                  className="w-16 p-2 flex flex-col justify-between text-white text-[10px]"
                  style={{
                    background: `linear-gradient(180deg, ${form.sidebarFrom}, ${form.sidebarTo})`,
                  }}
                >
                  <span className="text-lg">{form.badgeEmoji || '🎉'}</span>
                  <div
                    className="h-3 rounded"
                    style={{ backgroundColor: form.accent }}
                  />
                </div>
                <div className="flex-1 p-2.5 flex flex-col justify-between" style={{ backgroundColor: form.lightCanvas }}>
                  <div
                    className="h-1 rounded-full"
                    style={{
                      background: buildGarlandFromColors(
                        form.sidebarFrom,
                        form.accent,
                        form.goldAccent,
                        form.accentSecondary
                      ),
                    }}
                  />
                  <div className="text-[11px] font-extrabold" style={{ color: form.sidebarFrom }}>
                    {form.badgeEmoji} {form.shortGreeting || `Happy ${form.name || 'Festival'}`}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    Admin &amp; Clinic Portal preview
                  </div>
                </div>
              </div>

              {/* Dark Super Admin Mock */}
              <div
                className="rounded-xl overflow-hidden border border-white/15 p-3 space-y-1.5"
                style={{ backgroundColor: form.darkCanvas }}
              >
                <div
                  className="h-1 rounded-full"
                  style={{
                    background: buildGarlandFromColors(
                      form.sidebarFrom,
                      form.accent,
                      form.goldAccent,
                      form.accentSecondary
                    ),
                  }}
                />
                <div className="flex items-center justify-between text-[11px] font-bold text-white">
                  <span>{form.badgeEmoji} {form.name || 'New Festival Theme'}</span>
                  <span className="px-2 py-0.5 rounded-full text-[9px]" style={{ backgroundColor: form.accent }}>
                    Super Admin
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-purple-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activateOnSave}
                  onChange={(e) => setActivateOnSave(e.target.checked)}
                />
                <span>Apply immediately across Super Admin, Admin &amp; Clinic portals</span>
              </label>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-[#1F0B42] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  {editingId ? 'Save Changes' : 'Create Festival Theme'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setForm(emptyCustomTheme());
                    }}
                    className="px-3 py-2.5 rounded-xl bg-white/10 text-xs font-bold"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
