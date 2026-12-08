import { isPreviewSizeId, PREVIEW_SIZES, type PreviewSizeId } from '../image/previewSizes'

/**
 * User interface preferences: theme, accent color and preview size. Pure logic only, so it
 * can be tested without a browser. The page applies the result in theme.ts.
 */

export type ThemeChoice = 'system' | 'light' | 'dark'
export type ColorMode = 'light' | 'dark'

/** Ask when each photo opens, or always use one preview size. */
export type PreviewSizeSetting = 'ask' | PreviewSizeId

export interface UserSettings {
  readonly theme: ThemeChoice
  /** One accent per mode, so a light accent never lands on a light page. */
  readonly accent: Readonly<Record<ColorMode, string>>
  readonly previewSize: PreviewSizeSetting
}

/**
 * Key in localStorage. index.html reads the same key before the page draws,
 * so change both together (a test checks that they match).
 */
export const USER_SETTINGS_KEY = 'photo-effects.user-settings'

export const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export const DEFAULT_ACCENT: Readonly<Record<ColorMode, string>> = { light: '#000000', dark: '#ffffff' }

export const DEFAULT_USER_SETTINGS: UserSettings = { theme: 'system', accent: DEFAULT_ACCENT, previewSize: 'ask' }

export const PREVIEW_SIZE_SETTING_CHOICES: readonly { value: PreviewSizeSetting; label: string; hint: string }[] = [
  { value: 'ask', label: 'Ask', hint: 'Ask how to preview each photo when it opens.' },
  ...PREVIEW_SIZES.map((o) => ({
    value: o.id,
    label: o.id === 'full' ? 'Full' : o.label,
    hint: `${o.maxSide === null ? 'The photo at its own size' : `Longest side ${o.maxSide} px`}. ${o.description}`,
  })),
]

function isPreviewSizeSetting(value: unknown): value is PreviewSizeSetting {
  return value === 'ask' || isPreviewSizeId(value)
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i

function isThemeChoice(value: unknown): value is ThemeChoice {
  return THEME_CHOICES.some((c) => c.value === value)
}

function cleanColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value.toLowerCase() : fallback
}

/** Build valid settings from saved text. Anything missing or bad gets its default. */
export function parseUserSettings(saved: string | null): UserSettings {
  let raw: unknown = null
  try {
    raw = saved === null ? null : JSON.parse(saved)
  } catch {
    raw = null
  }
  const source = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const accent = source.accent !== null && typeof source.accent === 'object' ? (source.accent as Record<string, unknown>) : {}
  return {
    theme: isThemeChoice(source.theme) ? source.theme : DEFAULT_USER_SETTINGS.theme,
    accent: {
      light: cleanColor(accent.light, DEFAULT_ACCENT.light),
      dark: cleanColor(accent.dark, DEFAULT_ACCENT.dark),
    },
    previewSize: isPreviewSizeSetting(source.previewSize) ? source.previewSize : DEFAULT_USER_SETTINGS.previewSize,
  }
}

/** The mode actually shown: the user's pick, or the system's when they chose System. */
export function resolveMode(theme: ThemeChoice, systemPrefersDark: boolean): ColorMode {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light'
  return theme
}

/** Change one mode's accent. An invalid color leaves the settings unchanged. */
export function withAccent(settings: UserSettings, mode: ColorMode, color: string): UserSettings {
  if (!HEX_COLOR.test(color)) return settings
  return { ...settings, accent: { ...settings.accent, [mode]: color.toLowerCase() } }
}

/** WCAG relative luminance of a #rrggbb color, 0 (black) to 1 (white). */
export function relativeLuminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** Black or white, whichever reads better on top of the given color. */
export function textOn(hex: string): '#000000' | '#ffffff' {
  const l = relativeLuminance(hex)
  // Compare contrast against white (1.05 / (l + 0.05)) and black ((l + 0.05) / 0.05).
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#ffffff'
}
