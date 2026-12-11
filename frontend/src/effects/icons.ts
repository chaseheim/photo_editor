/**
 * Icon names a setting can use in its section header. They are plain strings
 * so effect definitions stay free of UI code (they also run in the worker).
 * The UI maps each name to a Lucide icon in components/settingIcons.ts.
 */
export const SETTING_ICONS = [
  'a-large-small',
  'aperture',
  'arrow-down-to-line',
  'arrow-left-right',
  'arrow-up-to-line',
  'binary',
  'blend',
  'chevron-right',
  'chevrons-right',
  'circle-dot',
  'compass',
  'contrast',
  'crosshair',
  'dices',
  'droplet',
  'droplets',
  'feather',
  'focus',
  'grid-3x3',
  'group',
  'image',
  'layers',
  'move',
  'move-horizontal',
  'paint-bucket',
  'palette',
  'pen-line',
  'percent',
  'printer',
  'ratio',
  'rotate-cw',
  'rows-3',
  'scaling',
  'scan-line',
  'shapes',
  'sparkles',
  'square-dashed',
  'square-plus',
  'spline',
  'sun',
  'sun-dim',
  'sun-moon',
  'type',
  'unfold-vertical',
  'waves',
  'wind',
  'zap',
] as const

export type SettingIcon = (typeof SETTING_ICONS)[number]

export function isSettingIcon(value: unknown): value is SettingIcon {
  return typeof value === 'string' && (SETTING_ICONS as readonly string[]).includes(value)
}
