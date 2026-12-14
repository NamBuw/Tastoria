import { Platform, type TextStyle } from 'react-native';

/**
 * "Mỹ Vị" — Warm, clean, high-contrast everyday Vietnamese kitchen palette, light and dark.
 * Light: sand canvas (#EFE5D8), cream cards (#FBF8F1), espresso ink (#1C1917), plum app bar (#7A1E2B),
 * espresso navigation (#3B2A20), warm terracotta accent (#B53827), and fresh herb green (#23633A).
 * Dark ("bếp buổi tối"): roasted-espresso canvas (#17120F) and cards (#241D18), cream ink (#F4EDE4), a deeper
 * plum bar (#5C1722), a cream active tab, and lighter terracotta (#F0876F) and herb (#7BCB97) that carry dark
 * ink on top (onAccent, onLime, onFresh). No colour can be both readable as text on a dark ground and hold white
 * text, so the "on" tokens flip instead. Every text pair is ≥ 4.5:1 and every icon/border pair ≥ 3:1 in both
 * palettes; __tests__/theme.test.tsx checks them.
 */
export type Palette = {
  bg: string;
  /** App bar (top band on tab screens). */
  brand: string;
  onBrand: string;
  /** Coral dot after the "Mỹ Vị" wordmark on dark grounds. */
  brandDot: string;
  /** Active tab / segment fill. */
  espresso: string;
  onEspresso: string;
  /** Avatar and secondary warm-brown ink. */
  beige: string;
  /** Auth screen backdrop gradient (top → bottom). */
  authTop: string;
  authBottom: string;
  /** Text input outline on auth cards. */
  inputLine: string;
  surface: string;
  surfaceCard: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  border: string;
  hairline: string;
  borderDashed: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  accentDisplay: string;
  editorialSurface: string;
  onEditorial: string;
  lime: string;
  limeSurface: string;
  onLime: string;
  storySurface: string;
  onStory: string;
  onStoryMuted: string;
  herb: string;
  herbSoft: string;
  info: string;
  infoSoft: string;
  warn: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  okSoft: string;
  focus: string;
  focusOnEditorial: string;
  /** Warm orange light around the chat composer. */
  glow: string;
  tray: string;
  trayGrain: string;
  trayRim: string;
  dish: string;
  glaze: string;
  rice: string;
  shadow: string;
  fresh: { tuoi: string; dung_som: string; dung_ngay: string; kiem_tra: string; chua_ro: string };
  freshSoft: { tuoi: string; dung_som: string; dung_ngay: string; kiem_tra: string; chua_ro: string };
  /** Icon on a filled freshness colour (the "Dùng ngay" arrow on Hôm nay). */
  onFresh: string;
  macro: { kcal: string; protein: string; carb: string; fat: string; fiber: string };
  macroChart: { carb: string; protein: string; lipid: string; fiber: string };
  macroSoft: { fat: string };
  overlay: string;
};

export const light: Palette = {
  bg: '#EFE5D8',
  brand: '#7A1E2B',
  onBrand: '#FFFFFF',
  brandDot: '#F9A18B',
  espresso: '#3B2A20',
  onEspresso: '#FFFFFF',
  beige: '#86694A',
  authTop: '#EADBC8',
  authBottom: '#E2CCB4',
  inputLine: '#CBC3B6',
  surface: '#FBF8F1',
  surfaceCard: '#FBF8F1',
  surfaceAlt: '#EAE0D0',
  text: '#1C1917',
  muted: '#57534E',
  border: '#8A8178',
  hairline: '#E0D4C2',
  borderDashed: '#9B9289',
  accent: '#B53827',
  onAccent: '#FFFFFF',
  accentSoft: '#FBECE9',
  accentDisplay: '#8F291B',
  editorialSurface: '#1C1917',
  onEditorial: '#FFFFFF',
  lime: '#23633A',
  limeSurface: '#E6F4EC',
  onLime: '#FFFFFF',
  storySurface: '#1C1917',
  onStory: '#FFFFFF',
  onStoryMuted: '#D6CFC7',
  herb: '#23633A',
  herbSoft: '#E6F4EC',
  info: '#1D4ED8',
  infoSoft: '#EFF6FF',
  warn: '#92400E',
  warnSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  okSoft: '#E6F4EC',
  focus: '#B53827',
  focusOnEditorial: '#86EFAC',
  glow: '#E0693F',
  tray: '#5A432B',
  trayGrain: '#4A3622',
  trayRim: '#D6CFC7',
  dish: '#FFFFFF',
  glaze: '#1D4ED8',
  rice: '#FFFFFF',
  shadow: 'transparent',
  fresh: { tuoi: '#23633A', dung_som: '#A14A07', dung_ngay: '#B91C1C', kiem_tra: '#57534E', chua_ro: '#57534E' },
  freshSoft: { tuoi: '#E6F4EC', dung_som: '#FEF3C7', dung_ngay: '#FEE2E2', kiem_tra: '#F3EFE9', chua_ro: '#F3EFE9' },
  onFresh: '#FFFFFF',
  macro: { kcal: '#B53827', protein: '#B53827', carb: '#8F4D00', fat: '#23633A', fiber: '#3D6B0B' },
  macroChart: { carb: '#D97706', protein: '#B53827', lipid: '#23633A', fiber: '#3D6B0B' },
  macroSoft: { fat: '#E6F4EC' },
  overlay: 'rgba(28, 25, 23, 0.48)',
};

export const dark: Palette = {
  bg: '#17120F',
  brand: '#5C1722',
  onBrand: '#FFFFFF',
  brandDot: '#F9A18B',
  espresso: '#EBDDCB',
  onEspresso: '#1C1917',
  beige: '#86694A',
  authTop: '#2A201A',
  authBottom: '#1F1813',
  inputLine: '#5E544A',
  surface: '#241D18',
  surfaceCard: '#241D18',
  surfaceAlt: '#31281F',
  text: '#F4EDE4',
  muted: '#C4B8AA',
  border: '#8F8479',
  hairline: '#3A3028',
  borderDashed: '#7C7166',
  accent: '#F0876F',
  onAccent: '#1C1210',
  accentSoft: '#3F231D',
  accentDisplay: '#F6A28E',
  editorialSurface: '#0F0B09',
  onEditorial: '#FFFFFF',
  lime: '#7BCB97',
  limeSurface: '#1C3224',
  onLime: '#0E2116',
  storySurface: '#0F0B09',
  onStory: '#FFFFFF',
  onStoryMuted: '#D6CFC7',
  herb: '#7BCB97',
  herbSoft: '#1C3224',
  info: '#9DB8FF',
  infoSoft: '#1D2740',
  warn: '#F2B45A',
  warnSoft: '#3A2A12',
  danger: '#FF8A80',
  dangerSoft: '#3D1C1A',
  okSoft: '#1C3224',
  focus: '#F0876F',
  focusOnEditorial: '#86EFAC',
  glow: '#F0876F',
  tray: '#5A432B',
  trayGrain: '#4A3622',
  trayRim: '#8F8479',
  dish: '#241D18',
  glaze: '#9DB8FF',
  rice: '#F4EDE4',
  shadow: 'transparent',
  fresh: { tuoi: '#7BCB97', dung_som: '#F2B45A', dung_ngay: '#FF8A80', kiem_tra: '#C4B8AA', chua_ro: '#C4B8AA' },
  freshSoft: { tuoi: '#1C3224', dung_som: '#3A2A12', dung_ngay: '#3D1C1A', kiem_tra: '#2E2620', chua_ro: '#2E2620' },
  onFresh: '#17120F',
  macro: { kcal: '#F0876F', protein: '#F0876F', carb: '#F2B45A', fat: '#7BCB97', fiber: '#A9D46B' },
  macroChart: { carb: '#F59E0B', protein: '#F0876F', lipid: '#6CC08A', fiber: '#A3CF62' },
  macroSoft: { fat: '#1C3224' },
  overlay: 'rgba(0, 0, 0, 0.6)',
};

/** Dark ink for counts on the coral `brandDot` badge; the badge keeps one colour in both themes. */
export const BADGE_INK = '#3B2A20';

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 9999 } as const;
export const TOUCH = 48;

export const font = {
  displayMedium: 'Newsreader_600SemiBold',
  displaySemibold: 'Newsreader_700Bold',
} as const;

/**
 * UI & body typography in clean geometric `BeVietnamPro` across all controls, forms, and tabular
 * numerals; editorial display titles and brand wordmarks use `Newsreader_700Bold` (`FONT.display`).
 * Each weight maps to a bundled TTF file so iOS, Android, and web render identically without relying
 * on synthetic `fontWeight`.
 */
const androidFontFix: Partial<TextStyle> = Platform.OS === 'android' ? { includeFontPadding: false } : {};

export const FONT = {
  regular: { fontFamily: 'BeVietnamPro_400Regular', ...androidFontFix },
  medium: { fontFamily: 'BeVietnamPro_500Medium', ...androidFontFix },
  semibold: { fontFamily: 'BeVietnamPro_600SemiBold', ...androidFontFix },
  bold: { fontFamily: 'BeVietnamPro_700Bold', ...androidFontFix },
  display: { fontFamily: 'Newsreader_700Bold' },
} satisfies Record<string, TextStyle>;

/** 6-step modular type scale with balanced Vietnamese line heights. */
export const TYPE = {
  caption: { fontSize: 12, lineHeight: 16 },
  small: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 22 },
  title: { fontSize: 17, lineHeight: 23 },
  h2: { fontSize: 20, lineHeight: 26 },
  h1: { fontSize: 28, lineHeight: 35 },
  heroNumber: { fontSize: 32, lineHeight: 38 },
} as const;

/** Soft surface elevation in light mode (dark mode stays crisp flat + hairline). */
export const SHADOW = {
  card: '0px 2px 10px rgba(59, 42, 32, 0.05)',
  hero: '0px 8px 24px rgba(59, 42, 32, 0.09)',
  modal: '0px 20px 50px rgba(28, 20, 15, 0.24)',
} as const;

export const size = { xs: 12, sm: 14, md: 16, sub: 18, lg: 20, xl: 24, display: 30, huge: 36 } as const;
