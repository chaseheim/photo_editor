import type { PixelBuffer } from '../engine/pixels'

/** A value a setting can hold. Kept to JSON-friendly primitives for presets. */
export type SettingValue = number | boolean | string

/**
 * Show a setting only while another setting has one of the given values, such
 * as a threshold that only one algorithm uses. Hidden settings keep their
 * values and are still passed to render().
 */
export interface VisibleWhen {
  readonly key: string
  readonly equals: SettingValue | readonly SettingValue[]
}

/** Fields every kind of setting shares. */
interface SettingBase {
  readonly key: string
  readonly label: string
  readonly visibleWhen?: VisibleWhen
}

/** A number picked with a slider. */
export interface RangeSetting extends SettingBase {
  readonly kind: 'range'
  readonly min: number
  readonly max: number
  readonly step: number
  readonly default: number
  /** Optional unit shown next to the value, such as "px" or "%". */
  readonly unit?: string
  /**
   * When true, the value is a length in full-resolution pixels. The pipeline
   * hands effects a `scale` so they can shrink it for the downscaled preview.
   */
  readonly scalesWithImage?: boolean
}

export interface ToggleSetting extends SettingBase {
  readonly kind: 'toggle'
  readonly default: boolean
}

export interface SelectSetting extends SettingBase {
  readonly kind: 'select'
  readonly options: readonly { readonly value: string; readonly label: string }[]
  readonly default: string
}

/** A color as a #rrggbb hex string. */
export interface ColorSetting extends SettingBase {
  readonly kind: 'color'
  readonly default: string
}

export type SettingDef = RangeSetting | ToggleSetting | SelectSetting | ColorSetting

/** Current values for one effect's settings, keyed by SettingDef.key. */
export type SettingsValues = Readonly<Record<string, SettingValue>>

export interface RenderContext {
  /**
   * Size of the image being rendered relative to the full-resolution photo
   * (1 for export, below 1 for the live preview). Multiply pixel-sized
   * settings by this so the preview matches the export.
   */
  readonly scale: number
}

/**
 * Everything the app needs to know about one effect. Adding an effect means
 * writing one of these and listing it in the registry; the UI, caching,
 * preview and export all work from this definition.
 */
export interface EffectDefinition {
  /** Stable id, used in saved settings. Lowercase letters, digits and dashes. */
  readonly id: string
  readonly name: string
  readonly description: string
  /**
   * Free-text group shown as a section in the Add effect menu, such as
   * "Blur", "Color" or "Stylistic". Effects with the same category (ignoring
   * case and surrounding spaces) are listed together under it. There is no
   * list of categories to update: a new value creates a new section.
   */
  readonly category: string
  readonly settings: readonly SettingDef[]
  /**
   * Turn the original photo into a new layer the same size as the input.
   * Must not modify `input`. Transparent pixels in the output let the photo
   * show through when the layer is blended.
   */
  render(input: PixelBuffer, settings: SettingsValues, ctx: RenderContext): PixelBuffer
}
