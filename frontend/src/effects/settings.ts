import { isSettingIcon } from './icons'
import type { EffectDefinition, PhotoSize, SettingDef, SettingValue, SettingsValues } from './types'

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export function defaultSettings(effect: EffectDefinition): SettingsValues {
  const values: Record<string, SettingValue> = {}
  for (const def of effect.settings) values[def.key] = def.default
  return values
}

/** Snap a number to the setting's step and clamp it into its range. */
function sanitizeRange(def: Extract<SettingDef, { kind: 'range' }>, raw: number): number {
  const clamped = Math.min(def.max, Math.max(def.min, raw))
  const steps = Math.round((clamped - def.min) / def.step)
  const snapped = def.min + steps * def.step
  // Round away floating point noise such as 0.30000000000000004.
  return Math.min(def.max, Number(snapped.toFixed(10)))
}

/** Return a valid value for one setting, falling back to its default. */
export function sanitizeValue(def: SettingDef, raw: unknown): SettingValue {
  switch (def.kind) {
    case 'range':
      return typeof raw === 'number' && Number.isFinite(raw) ? sanitizeRange(def, raw) : def.default
    case 'toggle':
      return typeof raw === 'boolean' ? raw : def.default
    case 'select':
      return typeof raw === 'string' && def.options.some((o) => o.value === raw) ? raw : def.default
    case 'color':
      return typeof raw === 'string' && HEX_COLOR.test(raw) ? raw.toLowerCase() : def.default
  }
}

/**
 * Build a complete, valid settings object from untrusted input (a saved
 * preset, a URL, or a UI change). Unknown keys are dropped, missing or bad
 * values get defaults.
 */
export function sanitizeSettings(effect: EffectDefinition, raw: unknown): SettingsValues {
  const source = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const values: Record<string, SettingValue> = {}
  for (const def of effect.settings) values[def.key] = sanitizeValue(def, source[def.key])
  return values
}

/**
 * Settings after a change, with the effect's linked settings fixed (see
 * EffectDefinition.adjustSettings) and every value made valid.
 */
export function adjustSettings(
  effect: EffectDefinition,
  next: SettingsValues,
  previous: SettingsValues | null,
  photo: PhotoSize | null,
): SettingsValues {
  const clean = sanitizeSettings(effect, next)
  return effect.adjustSettings ? sanitizeSettings(effect, effect.adjustSettings(clean, previous, photo)) : clean
}

/**
 * Whether a setting's control should be shown for the current values. Pass
 * the effect's settings as `all` to also hide a setting whose controlling
 * setting is itself hidden, such as a color that belongs to a fill choice
 * that only shows while a toggle is on.
 */
export function isSettingVisible(def: SettingDef, values: SettingsValues, all?: readonly SettingDef[], depth = 0): boolean {
  if (!def.visibleWhen) return true
  const { key, equals } = def.visibleWhen
  const current = values[key]
  const matches = Array.isArray(equals) ? equals.includes(current) : equals === current
  if (!matches || !all || depth > all.length) return matches
  const parent = all.find((d) => d.key === key)
  return parent ? isSettingVisible(parent, values, all, depth + 1) : matches
}

/** A stable string for a settings object, used as a cache key. */
export function settingsKey(effect: EffectDefinition, values: SettingsValues): string {
  return JSON.stringify(effect.settings.map((def) => values[def.key]))
}

/** Problems with an effect definition, so mistakes fail loudly in tests. */
export function validateEffectDefinition(effect: EffectDefinition): string[] {
  const problems: string[] = []
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(effect.id)) problems.push(`invalid id "${effect.id}"`)
  if (effect.name.trim() === '') problems.push('missing name')
  if (effect.category.trim() === '') problems.push('missing category')
  const seen = new Set<string>()
  for (const def of effect.settings) {
    if (seen.has(def.key)) problems.push(`duplicate setting key "${def.key}"`)
    seen.add(def.key)
    if (!isSettingIcon(def.icon)) problems.push(`${def.key}: unknown icon "${String(def.icon)}"`)
    if (def.kind === 'range') {
      if (!(def.min < def.max)) problems.push(`${def.key}: min must be below max`)
      if (!(def.step > 0)) problems.push(`${def.key}: step must be positive`)
      if (def.default < def.min || def.default > def.max) problems.push(`${def.key}: default out of range`)
    }
    if (def.kind === 'select') {
      if (def.options.length === 0) problems.push(`${def.key}: no options`)
      if (!def.options.some((o) => o.value === def.default)) problems.push(`${def.key}: default is not an option`)
    }
    if (def.visibleWhen) {
      const target = def.visibleWhen.key
      if (target === def.key) problems.push(`${def.key}: visibleWhen points at itself`)
      else if (!effect.settings.some((other) => other.key === target)) {
        problems.push(`${def.key}: visibleWhen points at unknown setting "${target}"`)
      }
    }
    if (def.kind === 'color' && !HEX_COLOR.test(def.default)) problems.push(`${def.key}: default is not #rrggbb`)
  }
  return problems
}
