import type { PixelBuffer } from '../engine/pixels'
import type { SettingIcon } from './icons'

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
  /** Short name shown in the setting's section header. */
  readonly label: string
  /** Icon shown before the label in the section header. */
  readonly icon: SettingIcon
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
  /** Text shown for the value instead of the number and unit, such as a ratio "3:2". */
  readonly format?: (value: number) => string
}

export interface ToggleSetting extends SettingBase {
  readonly kind: 'toggle'
  readonly default: boolean
}

/** One choice of a select setting. */
export interface SelectOption {
  readonly value: string
  /** Short button text, one or two words. */
  readonly label: string
  /** Longer explanation, shown as a tooltip. */
  readonly hint?: string
}

/** One of a few choices, shown as a grid of radio buttons. */
export interface SelectSetting extends SettingBase {
  readonly kind: 'select'
  readonly options: readonly SelectOption[]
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
  /**
   * Size of the full-resolution photo. Effects whose layout depends on the
   * photo's shape use it, so rounding in preview sizes can't change it.
   * Absent outside the pipeline; use the input's size then.
   */
  readonly photo?: PhotoSize
  /**
   * Where the effect may take material from, for effects that declare
   * `sourceMask`: one coverage value (0..1) per pixel of the input, row by
   * row. Absent when the layer has no source areas, meaning the whole photo.
   */
  readonly sourceMask?: Float32Array
  /**
   * The layer's per-cell choices, for effects that declare `usesCells`.
   * Absent when the layer has none.
   */
  readonly cells?: CellOverrides
}

/**
 * One grid cell the user changed by hand: the effect it shows (null for
 * none) and that effect's settings.
 */
export interface CellOverride {
  readonly effectId: string | null
  readonly settings: SettingsValues
}

/** Cell choices keyed by "column,row", counted from 0 at the top left. */
export type CellOverrides = Readonly<Record<string, CellOverride>>

/** The photo, for effects whose settings depend on its shape. */
export interface PhotoSize {
  readonly width: number
  readonly height: number
}

/**
 * Text for an effect's source mask: a second set of areas on the layer that
 * says where the effect takes its material from, rather than where the layer
 * shows. Only effects that declare one offer it in the UI.
 */
export interface SourceMaskInfo {
  /** Button and window title, such as "Slice source". */
  readonly label: string
  /** Tooltip for the layer's source button when no areas are drawn. */
  readonly hint: string
  /** Shown in the window while there are no areas. */
  readonly emptyNote: string
  /** What Include and Exclude mean for this effect, shown as tooltips. */
  readonly includeHint: string
  readonly excludeHint: string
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
  /** Set by effects that take material from part of the photo. See SourceMaskInfo. */
  readonly sourceMask?: SourceMaskInfo
  /** Set by effects that let the user change single grid cells (GridFX). See CellOverride. */
  readonly usesCells?: boolean
  /** Keep this effect out of GridFX's cells. Effects that use cells are always kept out. */
  readonly excludeFromGrid?: boolean
  /**
   * Fix settings that depend on each other after one changes, such as a cell
   * count that has to follow a cell shape. Gets the new values, the values
   * before the change (null when the layer is new or the photo changed) and
   * the photo (null before one is open). Returns the values to keep.
   */
  adjustSettings?(next: SettingsValues, previous: SettingsValues | null, photo: PhotoSize | null): SettingsValues
  /**
   * Turn the original photo into a new layer the same size as the input.
   * Must not modify `input`. Transparent pixels in the output let the photo
   * show through when the layer is blended.
   */
  render(input: PixelBuffer, settings: SettingsValues, ctx: RenderContext): PixelBuffer
}
