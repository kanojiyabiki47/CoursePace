export type ThemeId =
  | 'daylight'
  | 'midnight'
  | 'paper'
  | 'royal'
  | 'nordic'
  | 'obsidian'
  | 'sunset'
  | 'aurora_night'
  | 'glacier_slate'
  | 'matcha_zen'
  | 'sandstone'
  | 'velvet_indigo'
  | 'espresso_noir'
  | 'cyber_ocean';

export type FontStyleId =
  | 'modern'
  | 'editorial'
  | 'geometric'
  | 'grotesk'
  | 'athletic'
  | 'atelier'
  | 'studio_mono';

export type GlassModeId =
  | 'frosted'
  | 'crystal'
  | 'liquid'
  | 'solid'
  | 'prism_edge'
  | 'velvet'
  | 'smoked';

export type AnimatedBgStyleId =
  | 'aurora'
  | 'mesh'
  | 'orbits'
  | 'waves'
  | 'prism'
  | 'nebula'
  | 'ribbons'
  | 'caustics'
  | 'pulse_rings'
  | 'starfield'
  | 'horizon';

export type BgPatternId =
  | 'grid'
  | 'dots'
  | 'diagonal'
  | 'clean'
  | 'crosshatch'
  | 'blueprint'
  | 'isometric'
  | 'grain';

export type TextToneId = 'auto' | 'crisp' | 'slate' | 'warm';
export type AccentColorId =
  | 'theme'
  | 'cobalt'
  | 'emerald'
  | 'indigo'
  | 'teal'
  | 'amber'
  | 'rose'
  | 'cobalt_cyan'
  | 'indigo_rose'
  | 'emerald_teal'
  | 'tri_aurora'
  | 'tri_sunset'
  | 'tri_ocean';
export type CardRadiusId = 'compact' | 'balanced' | 'soft';
export type AnimationIntensityId = 'calm' | 'dynamic' | 'intense';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  description: string;
  isDark: boolean;
  swatchBg: string;
  swatchAccent: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'daylight',
    label: 'Frosted Cobalt',
    description: 'Frosted slate glass with crisp cobalt clarity',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #EEF2F7 0%, #DBEAFE 100%)',
    swatchAccent: '#2563EB',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep slate dark mode for late-night study',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #080D1A 0%, #172554 100%)',
    swatchAccent: '#38BDF8',
  },
  {
    id: 'nordic',
    label: 'Nordic Mist',
    description: 'Dual glacier mint & ice blue glass',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #E8F3F1 0%, #E0F2FE 100%)',
    swatchAccent: '#0D9488',
  },
  {
    id: 'sunset',
    label: 'Sunset Silk',
    description: 'Apricot, rose & lavender tri-tone canvas',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #FFF1EB 0%, #FDE2E4 52%, #EDE9FE 100%)',
    swatchAccent: '#C2410C',
  },
  {
    id: 'obsidian',
    label: 'Obsidian Plum',
    description: 'Velvet dark plum with indigo & rose glow',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #0D0A1A 0%, #2E1065 55%, #4C0519 100%)',
    swatchAccent: '#A78BFA',
  },
  {
    id: 'aurora_night',
    label: 'Aurora Night',
    description: 'Deep ocean pine with emerald & sky northern lights',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #041216 0%, #064E3B 52%, #0C4A6E 100%)',
    swatchAccent: '#34D399',
  },
  {
    id: 'paper',
    label: 'Warm Paper',
    description: 'Soft cream reading paper with forest teal',
    isDark: false,
    swatchBg: '#F5F3EE',
    swatchAccent: '#0F766E',
  },
  {
    id: 'royal',
    label: 'Royal Ink',
    description: 'High-contrast crisp monochrome with deep indigo',
    isDark: false,
    swatchBg: '#F4F4F5',
    swatchAccent: '#4338CA',
  },
  {
    id: 'glacier_slate',
    label: 'Glacier Slate',
    description: 'Alpine ice slate with refractive sky luminance',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #EAF0F6 0%, #CEE4F7 100%)',
    swatchAccent: '#0284C7',
  },
  {
    id: 'matcha_zen',
    label: 'Matcha Zen',
    description: 'Botanical studio sage with soft bamboo tint',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #EDF3EC 0%, #D9E9D5 100%)',
    swatchAccent: '#15803D',
  },
  {
    id: 'sandstone',
    label: 'Warm Sandstone',
    description: 'Sunlit limestone warmth with burnt amber ink',
    isDark: false,
    swatchBg: 'linear-gradient(135deg, #F6EFE6 0%, #EFE0CC 100%)',
    swatchAccent: '#B45309',
  },
  {
    id: 'velvet_indigo',
    label: 'Velvet Indigo',
    description: 'Deep nocturnal sapphire with violet highlights',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #080B1E 0%, #1E1B4B 60%, #312E81 100%)',
    swatchAccent: '#818CF8',
  },
  {
    id: 'espresso_noir',
    label: 'Espresso Noir',
    description: 'Warm roasted noir with soft copper-gold glow',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #110C09 0%, #291B12 58%, #3D2414 100%)',
    swatchAccent: '#F59E0B',
  },
  {
    id: 'cyber_ocean',
    label: 'Cyber Ocean',
    description: 'Pelagic dark trench with cyan bioluminescence',
    isDark: true,
    swatchBg: 'linear-gradient(135deg, #031117 0%, #062836 55%, #083344 100%)',
    swatchAccent: '#22D3EE',
  },
];

export interface AccentOption {
  id: AccentColorId;
  label: string;
  mixTag: 'Solid' | '2-Color' | '3-Color';
  swatch: string;
  lightAccent: string;
  lightHover: string;
  lightText: string;
  lightGrad: string;
  darkAccent: string;
  darkHover: string;
  darkText: string;
  darkGrad: string;
  softRgb: string;
  secondaryRgb: string;
  tertiaryRgb: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  {
    id: 'theme',
    label: 'Theme Default',
    mixTag: '2-Color',
    swatch: 'linear-gradient(135deg, #2563EB 0%, #0EA5E9 100%)',
    lightAccent: '',
    lightHover: '',
    lightText: '',
    lightGrad: '',
    darkAccent: '',
    darkHover: '',
    darkText: '',
    darkGrad: '',
    softRgb: '',
    secondaryRgb: '',
    tertiaryRgb: '',
  },
  {
    id: 'cobalt_cyan',
    label: 'Cobalt × Cyan',
    mixTag: '2-Color',
    swatch: 'linear-gradient(135deg, #2563EB 0%, #0891B2 100%)',
    lightAccent: '#1D4ED8',
    lightHover: '#1E40AF',
    lightText: '#1D4ED8',
    lightGrad: 'linear-gradient(135deg, #2563EB 0%, #0891B2 100%)',
    darkAccent: '#1D4ED8',
    darkHover: '#1E40AF',
    darkText: '#38BDF8',
    darkGrad: 'linear-gradient(135deg, #2563EB 0%, #0284C7 100%)',
    softRgb: '37, 99, 235',
    secondaryRgb: '8, 145, 178',
    tertiaryRgb: '56, 189, 248',
  },
  {
    id: 'indigo_rose',
    label: 'Indigo × Rose',
    mixTag: '2-Color',
    swatch: 'linear-gradient(135deg, #4338CA 0%, #BE185D 100%)',
    lightAccent: '#4338CA',
    lightHover: '#3730A3',
    lightText: '#4338CA',
    lightGrad: 'linear-gradient(135deg, #4338CA 0%, #BE185D 100%)',
    darkAccent: '#4338CA',
    darkHover: '#3730A3',
    darkText: '#C084FC',
    darkGrad: 'linear-gradient(135deg, #4F46E5 0%, #BE185D 100%)',
    softRgb: '67, 56, 202',
    secondaryRgb: '190, 24, 93',
    tertiaryRgb: '168, 85, 247',
  },
  {
    id: 'emerald_teal',
    label: 'Emerald × Teal',
    mixTag: '2-Color',
    swatch: 'linear-gradient(135deg, #047857 0%, #0F766E 100%)',
    lightAccent: '#047857',
    lightHover: '#065F46',
    lightText: '#047857',
    lightGrad: 'linear-gradient(135deg, #047857 0%, #0284C7 100%)',
    darkAccent: '#047857',
    darkHover: '#065F46',
    darkText: '#34D399',
    darkGrad: 'linear-gradient(135deg, #047857 0%, #0369A1 100%)',
    softRgb: '4, 120, 87',
    secondaryRgb: '14, 116, 144',
    tertiaryRgb: '16, 185, 129',
  },
  {
    id: 'tri_aurora',
    label: 'Aurora Tri-Blend',
    mixTag: '3-Color',
    swatch: 'linear-gradient(135deg, #2563EB 0%, #6D28D9 50%, #0891B2 100%)',
    lightAccent: '#3730A3',
    lightHover: '#312E81',
    lightText: '#4338CA',
    lightGrad: 'linear-gradient(135deg, #2563EB 0%, #6D28D9 52%, #0891B2 100%)',
    darkAccent: '#4338CA',
    darkHover: '#3730A3',
    darkText: '#7DD3FC',
    darkGrad: 'linear-gradient(135deg, #2563EB 0%, #6D28D9 52%, #0E7490 100%)',
    softRgb: '37, 99, 235',
    secondaryRgb: '109, 40, 217',
    tertiaryRgb: '6, 182, 212',
  },
  {
    id: 'tri_sunset',
    label: 'Sunset Tri-Blend',
    mixTag: '3-Color',
    swatch: 'linear-gradient(135deg, #C2410C 0%, #BE185D 50%, #6D28D9 100%)',
    lightAccent: '#BE185D',
    lightHover: '#9D174D',
    lightText: '#BE185D',
    lightGrad: 'linear-gradient(135deg, #C2410C 0%, #BE185D 50%, #6D28D9 100%)',
    darkAccent: '#BE185D',
    darkHover: '#9D174D',
    darkText: '#F472B6',
    darkGrad: 'linear-gradient(135deg, #C2410C 0%, #BE185D 50%, #6D28D9 100%)',
    softRgb: '194, 65, 12',
    secondaryRgb: '190, 24, 93',
    tertiaryRgb: '109, 40, 217',
  },
  {
    id: 'tri_ocean',
    label: 'Oceanic Tri-Blend',
    mixTag: '3-Color',
    swatch: 'linear-gradient(135deg, #047857 0%, #0369A1 50%, #4338CA 100%)',
    lightAccent: '#0369A1',
    lightHover: '#075985',
    lightText: '#0369A1',
    lightGrad: 'linear-gradient(135deg, #047857 0%, #0369A1 50%, #4338CA 100%)',
    darkAccent: '#0369A1',
    darkHover: '#075985',
    darkText: '#2DD4BF',
    darkGrad: 'linear-gradient(135deg, #047857 0%, #0369A1 50%, #4338CA 100%)',
    softRgb: '4, 120, 87',
    secondaryRgb: '3, 105, 161',
    tertiaryRgb: '67, 56, 202',
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    mixTag: 'Solid',
    swatch: '#2563EB',
    lightAccent: '#2563EB',
    lightHover: '#1D4ED8',
    lightText: '#1D4ED8',
    lightGrad: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
    darkAccent: '#2563EB',
    darkHover: '#1D4ED8',
    darkText: '#60A5FA',
    darkGrad: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
    softRgb: '37, 99, 235',
    secondaryRgb: '29, 78, 216',
    tertiaryRgb: '96, 165, 250',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    mixTag: 'Solid',
    swatch: '#047857',
    lightAccent: '#059669',
    lightHover: '#047857',
    lightText: '#047857',
    lightGrad: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
    darkAccent: '#047857',
    darkHover: '#065F46',
    darkText: '#34D399',
    darkGrad: 'linear-gradient(135deg, #047857 0%, #065F46 100%)',
    softRgb: '5, 150, 105',
    secondaryRgb: '4, 120, 87',
    tertiaryRgb: '52, 211, 153',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    mixTag: 'Solid',
    swatch: '#4338CA',
    lightAccent: '#4338CA',
    lightHover: '#3730A3',
    lightText: '#4338CA',
    lightGrad: 'linear-gradient(135deg, #4338CA 0%, #3730A3 100%)',
    darkAccent: '#4F46E5',
    darkHover: '#4338CA',
    darkText: '#A5B4FC',
    darkGrad: 'linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)',
    softRgb: '67, 56, 202',
    secondaryRgb: '79, 70, 229',
    tertiaryRgb: '129, 140, 248',
  },
  {
    id: 'teal',
    label: 'Ocean Teal',
    mixTag: 'Solid',
    swatch: '#0F766E',
    lightAccent: '#0F766E',
    lightHover: '#115E59',
    lightText: '#0F766E',
    lightGrad: 'linear-gradient(135deg, #0F766E 0%, #115E59 100%)',
    darkAccent: '#0F766E',
    darkHover: '#115E59',
    darkText: '#2DD4BF',
    darkGrad: 'linear-gradient(135deg, #0F766E 0%, #115E59 100%)',
    softRgb: '15, 118, 110',
    secondaryRgb: '17, 94, 89',
    tertiaryRgb: '45, 212, 191',
  },
  {
    id: 'amber',
    label: 'Amber',
    mixTag: 'Solid',
    swatch: '#B45309',
    lightAccent: '#B45309',
    lightHover: '#92400E',
    lightText: '#B45309',
    lightGrad: 'linear-gradient(135deg, #B45309 0%, #92400E 100%)',
    darkAccent: '#B45309',
    darkHover: '#92400E',
    darkText: '#FBBF24',
    darkGrad: 'linear-gradient(135deg, #B45309 0%, #92400E 100%)',
    softRgb: '180, 83, 9',
    secondaryRgb: '217, 119, 6',
    tertiaryRgb: '251, 191, 36',
  },
  {
    id: 'rose',
    label: 'Rose',
    mixTag: 'Solid',
    swatch: '#BE123C',
    lightAccent: '#BE123C',
    lightHover: '#9F1239',
    lightText: '#BE123C',
    lightGrad: 'linear-gradient(135deg, #BE123C 0%, #9F1239 100%)',
    darkAccent: '#BE123C',
    darkHover: '#9F1239',
    darkText: '#FB7185',
    darkGrad: 'linear-gradient(135deg, #BE123C 0%, #9F1239 100%)',
    softRgb: '190, 18, 60',
    secondaryRgb: '225, 29, 72',
    tertiaryRgb: '251, 113, 133',
  },
];

export const TEXT_TONE_OPTIONS: {
  id: TextToneId;
  label: string;
  lightPrimary: string;
  lightMuted: string;
  darkPrimary: string;
  darkMuted: string;
}[] = [
  {
    id: 'auto',
    label: 'Theme Default',
    lightPrimary: '',
    lightMuted: '',
    darkPrimary: '',
    darkMuted: '',
  },
  {
    id: 'crisp',
    label: 'Pure High Contrast',
    lightPrimary: '#09090B',
    lightMuted: '#3F3F46',
    darkPrimary: '#FFFFFF',
    darkMuted: '#CBD5E1',
  },
  {
    id: 'slate',
    label: 'Cool Slate Ink',
    lightPrimary: '#1E293B',
    lightMuted: '#475569',
    darkPrimary: '#E2E8F0',
    darkMuted: '#94A3B8',
  },
  {
    id: 'warm',
    label: 'Warm Espresso',
    lightPrimary: '#292524',
    lightMuted: '#57534E',
    darkPrimary: '#F5F5F4',
    darkMuted: '#A8A29E',
  },
];

export const ANIMATED_BG_OPTIONS: {
  id: AnimatedBgStyleId;
  label: string;
  detail: string;
}[] = [
  { id: 'aurora', label: 'Aurora', detail: 'Flowing northern wash' },
  { id: 'mesh', label: 'Prism Mesh', detail: 'Multi-point organic blend' },
  { id: 'orbits', label: 'Orbits', detail: 'Rotating orbital arcs' },
  { id: 'waves', label: 'Waves', detail: 'Harmonic horizon drift' },
  { id: 'prism', label: 'Silk Glow', detail: 'Diagonal glass sheen' },
  { id: 'nebula', label: 'Nebula Drift', detail: 'Cosmic depth & star glints' },
  { id: 'ribbons', label: 'Silk Ribbons', detail: 'Sweeping layered waves' },
  { id: 'caustics', label: 'Liquid Caustics', detail: 'Refracted glass water light' },
  { id: 'pulse_rings', label: 'Pulse Rings', detail: 'Concentric calm resonance' },
  { id: 'starfield', label: 'Deep Starfield', detail: 'Layered nocturnal parallax' },
  { id: 'horizon', label: 'Horizon Glow', detail: 'Atmospheric twilight bands' },
];

export const BG_PATTERN_OPTIONS: {
  id: BgPatternId;
  label: string;
  detail: string;
}[] = [
  { id: 'dots', label: 'Soft Dots', detail: 'Tactile micro-grid points' },
  { id: 'grid', label: 'Draft Grid', detail: 'Precision architectural lines' },
  { id: 'diagonal', label: 'Fine Weave', detail: 'Subtle 45° hairline mesh' },
  { id: 'crosshatch', label: 'Crosshatch', detail: 'Orthogonal linen micro-mesh' },
  { id: 'blueprint', label: 'Blueprint', detail: 'Dual-scale engineering graph' },
  { id: 'isometric', label: 'Isometric', detail: '60° spatial lattice diamond' },
  { id: 'grain', label: 'Studio Aura', detail: 'Layered micro-stipple & halo' },
  { id: 'clean', label: 'Pure Canvas', detail: 'Uninterrupted gradient wash' },
];

export const GLASS_MODE_OPTIONS: {
  id: GlassModeId;
  label: string;
  detail: string;
}[] = [
  { id: 'frosted', label: 'Frosted', detail: 'Balanced matte blur' },
  { id: 'crystal', label: 'Crystal', detail: 'Deep high-clarity refraction' },
  { id: 'liquid', label: 'Liquid', detail: 'Specular edge & fluid rim' },
  { id: 'prism_edge', label: 'Prism Rim', detail: 'Iridescent refractive highlight' },
  { id: 'velvet', label: 'Velvet Satin', detail: 'Ultra-soft low-glare matte' },
  { id: 'smoked', label: 'Smoked Tint', detail: 'Rich deep architectural mineral' },
  { id: 'solid', label: 'Solid', detail: 'Crisp zero-blur cards' },
];

export const FONT_STYLE_OPTIONS: {
  id: FontStyleId;
  label: string;
  specimen: string;
  pairing: string;
}[] = [
  { id: 'modern', label: 'Modern', specimen: 'Aa', pairing: 'Bricolage + Jakarta' },
  { id: 'editorial', label: 'Serif', specimen: 'Aa', pairing: 'Fraunces + Source Serif' },
  { id: 'geometric', label: 'Studio', specimen: 'Aa', pairing: 'Outfit + DM Sans' },
  { id: 'grotesk', label: 'Expressive', specimen: 'Aa', pairing: 'Syne + Manrope' },
  { id: 'athletic', label: 'Swiss', specimen: 'Aa', pairing: 'Archivo + Public Sans' },
  { id: 'atelier', label: 'Atelier', specimen: 'Aa', pairing: 'Cormorant + Lora' },
  { id: 'studio_mono', label: 'Technical', specimen: '01', pairing: 'IBM Plex Mono + Jakarta' },
];

export const CARD_RADIUS_OPTIONS: {
  id: CardRadiusId;
  label: string;
  detail: string;
}[] = [
  { id: 'compact', label: 'Sharp', detail: '12px' },
  { id: 'balanced', label: 'Balanced', detail: '20px' },
  { id: 'soft', label: 'Soft', detail: '28px' },
];

export const ANIMATION_INTENSITY_OPTIONS: {
  id: AnimationIntensityId;
  label: string;
  detail: string;
}[] = [
  { id: 'calm', label: 'Calm', detail: 'Gentle parallax' },
  { id: 'dynamic', label: 'Dynamic', detail: 'Crisp physics' },
  { id: 'intense', label: 'Intense', detail: 'Deep 3D & beams' },
];

export interface StudioPreset {
  id: string;
  label: string;
  subtitle: string;
  swatch: string;
  patch: Partial<StylePreferences>;
}

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: 'apple_frost',
    label: 'Apple Glass',
    subtitle: 'Frosted Cobalt · Liquid · Clean',
    swatch: 'linear-gradient(135deg, #EEF2F7 0%, #2563EB 100%)',
    patch: {
      theme: 'daylight',
      glassMode: 'liquid',
      surfaceOpacity: 78,
      animatedBackground: true,
      animatedBgStyle: 'aurora',
      bgPattern: 'dots',
      accentColor: 'cobalt_cyan',
      fontStyle: 'modern',
      cardRadius: 'balanced',
    },
  },
  {
    id: 'obsidian_studio',
    label: 'Obsidian Studio',
    subtitle: 'Deep Plum · Crystal · Orbits',
    swatch: 'linear-gradient(135deg, #171126 0%, #BE185D 100%)',
    patch: {
      theme: 'obsidian',
      glassMode: 'crystal',
      surfaceOpacity: 74,
      animatedBackground: true,
      animatedBgStyle: 'orbits',
      bgPattern: 'grid',
      accentColor: 'indigo_rose',
      fontStyle: 'geometric',
      cardRadius: 'soft',
    },
  },
  {
    id: 'aurora_flow',
    label: 'Aurora Flow',
    subtitle: 'Northern Pine · Mesh · Tri-Blend',
    swatch: 'linear-gradient(135deg, #041216 0%, #059669 55%, #0284C7 100%)',
    patch: {
      theme: 'aurora_night',
      glassMode: 'liquid',
      surfaceOpacity: 76,
      animatedBackground: true,
      animatedBgStyle: 'mesh',
      bgPattern: 'diagonal',
      accentColor: 'tri_ocean',
      fontStyle: 'modern',
      cardRadius: 'balanced',
    },
  },
  {
    id: 'editorial_paper',
    label: 'Warm Editorial',
    subtitle: 'Reading Paper · Serif · Soft',
    swatch: 'linear-gradient(135deg, #F3EFE6 0%, #0F766E 100%)',
    patch: {
      theme: 'paper',
      glassMode: 'frosted',
      surfaceOpacity: 92,
      animatedBackground: true,
      animatedBgStyle: 'waves',
      bgPattern: 'clean',
      accentColor: 'emerald_teal',
      fontStyle: 'editorial',
      cardRadius: 'balanced',
    },
  },
  {
    id: 'nordic_glacier',
    label: 'Nordic Glacier',
    subtitle: 'Glacier Slate · Prism Rim · Swiss',
    swatch: 'linear-gradient(135deg, #EAF0F6 0%, #0284C7 100%)',
    patch: {
      theme: 'glacier_slate',
      glassMode: 'prism_edge',
      surfaceOpacity: 78,
      animatedBackground: true,
      animatedBgStyle: 'caustics',
      bgPattern: 'isometric',
      accentColor: 'cobalt_cyan',
      fontStyle: 'athletic',
      cardRadius: 'balanced',
    },
  },
  {
    id: 'cyber_biolum',
    label: 'Cyber Biolum',
    subtitle: 'Cyber Ocean · Starfield · Tech',
    swatch: 'linear-gradient(135deg, #031117 0%, #0891B2 60%, #22D3EE 100%)',
    patch: {
      theme: 'cyber_ocean',
      glassMode: 'liquid',
      surfaceOpacity: 72,
      animatedBackground: true,
      animatedBgStyle: 'starfield',
      bgPattern: 'blueprint',
      accentColor: 'tri_ocean',
      fontStyle: 'studio_mono',
      cardRadius: 'compact',
    },
  },
  {
    id: 'espresso_atelier',
    label: 'Espresso Atelier',
    subtitle: 'Espresso Noir · Smoked · Atelier',
    swatch: 'linear-gradient(135deg, #110C09 0%, #B45309 65%, #F59E0B 100%)',
    patch: {
      theme: 'espresso_noir',
      glassMode: 'smoked',
      surfaceOpacity: 82,
      animatedBackground: true,
      animatedBgStyle: 'horizon',
      bgPattern: 'crosshatch',
      accentColor: 'amber',
      fontStyle: 'atelier',
      cardRadius: 'soft',
    },
  },
  {
    id: 'matcha_studio',
    label: 'Matcha Calm',
    subtitle: 'Matcha Zen · Velvet · Expressive',
    swatch: 'linear-gradient(135deg, #EDF3EC 0%, #15803D 100%)',
    patch: {
      theme: 'matcha_zen',
      glassMode: 'velvet',
      surfaceOpacity: 84,
      animatedBackground: true,
      animatedBgStyle: 'pulse_rings',
      bgPattern: 'grain',
      accentColor: 'emerald_teal',
      fontStyle: 'grotesk',
      cardRadius: 'soft',
    },
  },
];

export interface StylePreferences {
  theme: ThemeId;
  fontStyle: FontStyleId;
  glassMode: GlassModeId;
  surfaceOpacity: number;
  animatedBackground: boolean;
  animatedBgStyle: AnimatedBgStyleId;
  bgPattern: BgPatternId;
  textTone: TextToneId;
  accentColor: AccentColorId;
  cardRadius: CardRadiusId;
  animationIntensity: AnimationIntensityId;
  reduceMotion: boolean;
}

export const DEFAULT_STYLE_PREFERENCES: StylePreferences = {
  theme: 'daylight',
  fontStyle: 'modern',
  glassMode: 'frosted',
  surfaceOpacity: 82,
  animatedBackground: true,
  animatedBgStyle: 'aurora',
  bgPattern: 'dots',
  textTone: 'auto',
  accentColor: 'theme',
  cardRadius: 'balanced',
  animationIntensity: 'intense',
  reduceMotion: false,
};

const DARK_THEME_IDS = new Set<ThemeId>([
  'midnight',
  'obsidian',
  'aurora_night',
  'velvet_indigo',
  'espresso_noir',
  'cyber_ocean',
]);

export function isValidThemeId(val: string): val is ThemeId {
  return THEME_OPTIONS.some((t) => t.id === val);
}

export function isValidFontStyleId(val: string): val is FontStyleId {
  return FONT_STYLE_OPTIONS.some((f) => f.id === val);
}

export function isValidGlassMode(val: string): val is GlassModeId {
  return GLASS_MODE_OPTIONS.some((g) => g.id === val);
}

export function isValidAnimatedBgStyle(val: string): val is AnimatedBgStyleId {
  return ANIMATED_BG_OPTIONS.some((a) => a.id === val);
}

export function isValidBgPattern(val: string): val is BgPatternId {
  return BG_PATTERN_OPTIONS.some((p) => p.id === val);
}

export function isValidTextTone(val: string): val is TextToneId {
  return TEXT_TONE_OPTIONS.some((t) => t.id === val);
}

export function isValidAccentColor(val: string): val is AccentColorId {
  return ACCENT_OPTIONS.some((a) => a.id === val);
}

export function isValidCardRadius(val: string): val is CardRadiusId {
  return CARD_RADIUS_OPTIONS.some((r) => r.id === val);
}

export function isValidAnimationIntensity(val: string): val is AnimationIntensityId {
  return ANIMATION_INTENSITY_OPTIONS.some((a) => a.id === val);
}

export function isDarkTheme(theme: ThemeId): boolean {
  return DARK_THEME_IDS.has(theme);
}

export function clampSurfaceOpacity(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_STYLE_PREFERENCES.surfaceOpacity;
  return Math.max(50, Math.min(100, Math.round(num)));
}

export function parseStoredPreferences(raw: string | null): StylePreferences {
  if (!raw) return DEFAULT_STYLE_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<StylePreferences>;
    return {
      theme: parsed.theme && isValidThemeId(parsed.theme) ? parsed.theme : 'daylight',
      fontStyle:
        parsed.fontStyle && isValidFontStyleId(parsed.fontStyle) ? parsed.fontStyle : 'modern',
      glassMode:
        parsed.glassMode && isValidGlassMode(parsed.glassMode) ? parsed.glassMode : 'frosted',
      surfaceOpacity:
        parsed.surfaceOpacity !== undefined
          ? clampSurfaceOpacity(parsed.surfaceOpacity)
          : DEFAULT_STYLE_PREFERENCES.surfaceOpacity,
      animatedBackground:
        typeof parsed.animatedBackground === 'boolean'
          ? parsed.animatedBackground
          : DEFAULT_STYLE_PREFERENCES.animatedBackground,
      animatedBgStyle:
        parsed.animatedBgStyle && isValidAnimatedBgStyle(parsed.animatedBgStyle)
          ? parsed.animatedBgStyle
          : 'aurora',
      bgPattern:
        parsed.bgPattern && isValidBgPattern(parsed.bgPattern) ? parsed.bgPattern : 'dots',
      textTone: parsed.textTone && isValidTextTone(parsed.textTone) ? parsed.textTone : 'auto',
      accentColor:
        parsed.accentColor && isValidAccentColor(parsed.accentColor) ? parsed.accentColor : 'theme',
      cardRadius:
        parsed.cardRadius && isValidCardRadius(parsed.cardRadius)
          ? parsed.cardRadius
          : 'balanced',
      animationIntensity:
        parsed.animationIntensity && isValidAnimationIntensity(parsed.animationIntensity)
          ? parsed.animationIntensity
          : DEFAULT_STYLE_PREFERENCES.animationIntensity,
      reduceMotion: typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : false,
    };
  } catch {
    return DEFAULT_STYLE_PREFERENCES;
  }
}
