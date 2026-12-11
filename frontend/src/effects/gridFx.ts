import { LruCache } from '../engine/cache'
import { createPixelBuffer, type PixelBuffer } from '../engine/pixels'
import { cellKey } from './cells'
import {
  MAX_CELLS,
  aspectFromSetting,
  cellRect,
  formatAspectSetting,
  layoutNearest,
  snapAspectSetting,
  snapCellCount,
  type CellRect,
  type GridLayout,
} from './ops/grid'
import { hashNoise } from './ops/halftone'
import { checkStop } from './ops/stop'
import { defaultSettings, sanitizeSettings, settingsKey } from './settings'
import type { CellOverrides, EffectDefinition, PhotoSize, SettingDef, SettingValue, SettingsValues } from './types'

/** What a cell shows: an effect and its settings, or nothing. */
export interface CellChoice {
  readonly effect: EffectDefinition
  readonly settings: SettingsValues
}

/** Random streams per cell, so each decision gets its own number. */
const STREAM_PICK = 0
const STREAM_EFFECT = 1
/** Settings take the streams from here on, one per setting. */
const STREAM_SETTINGS = 2

/**
 * Extra photo around each cell handed to its effect, as a share of the
 * cell's longer side, so blurs and shifts near the cell's edges have real
 * pixels to work with. Trimmed off afterwards.
 */
const CELL_MARGIN = 0.15

/** Cell results kept between renders, so changing one cell re-renders only that cell. */
const cellCache = new LruCache<PixelBuffer>({
  maxEntries: 2048,
  maxWeight: 128 * 1024 * 1024,
  weigh: (p) => p.data.byteLength,
})
/** An id for each photo copy (full, preview, draft) the cell cache has seen. */
const inputIds = new WeakMap<Uint8ClampedArray, number>()
let nextInputId = 1

function inputId(input: PixelBuffer): number {
  let id = inputIds.get(input.data)
  if (id === undefined) {
    id = nextInputId++
    inputIds.set(input.data, id)
  }
  return id
}

/** Random value for one cell and stream, the same in the preview and the export. */
function cellRandom(col: number, row: number, seed: number, stream: number): number {
  return hashNoise(col * 7919 + stream, row, seed * 131 + stream)
}

/** A random valid value for a setting, from a number in [0, 1). */
function randomValue(def: SettingDef, r: number): SettingValue {
  switch (def.kind) {
    case 'range': {
      const steps = Math.floor((def.max - def.min) / def.step)
      return def.min + Math.min(steps, Math.floor(r * (steps + 1))) * def.step
    }
    case 'toggle':
      return r < 0.5
    case 'select':
      return def.options[Math.min(def.options.length - 1, Math.floor(r * def.options.length))].value
    case 'color':
      return `#${Math.floor(r * 0x1000000).toString(16).padStart(6, '0')}`
  }
}

/**
 * What one cell shows. A cell the user changed shows their choice; the rest
 * are picked at random from the seed, each cell with its own fixed number, so
 * raising the percentage only adds cells and keeps the ones already picked.
 */
export function chooseCell(
  col: number,
  row: number,
  settings: SettingsValues,
  pool: readonly EffectDefinition[],
  cells: CellOverrides | undefined,
): CellChoice | null {
  const override = cells?.[cellKey(col, row)]
  if (override) {
    const effect = override.effectId === null ? undefined : pool.find((e) => e.id === override.effectId)
    return effect ? { effect, settings: sanitizeSettings(effect, override.settings) } : null
  }
  const seed = Number(settings.seed)
  if (pool.length === 0 || cellRandom(col, row, seed, STREAM_PICK) >= Number(settings.amount) / 100) return null
  const effect = pool[Math.min(pool.length - 1, Math.floor(cellRandom(col, row, seed, STREAM_EFFECT) * pool.length))]
  if (settings.randomSettings !== true) return { effect, settings: defaultSettings(effect) }
  const values: Record<string, SettingValue> = {}
  effect.settings.forEach((def, i) => {
    values[def.key] = randomValue(def, cellRandom(col, row, seed, STREAM_SETTINGS + i))
  })
  return { effect, settings: sanitizeSettings(effect, values) }
}

/** The grid for these settings on an image of this size. */
export function gridLayout(settings: SettingsValues, photo: PhotoSize): GridLayout {
  return layoutNearest(photo.width, photo.height, aspectFromSetting(Number(settings.aspect)), Number(settings.cells))
}

/** Copy a rectangle out of an image. */
function crop(src: PixelBuffer, r: CellRect): PixelBuffer {
  const out = createPixelBuffer(r.x1 - r.x0, r.y1 - r.y0)
  for (let y = r.y0; y < r.y1; y++) {
    const from = (y * src.width + r.x0) * 4
    out.data.set(src.data.subarray(from, from + out.width * 4), (y - r.y0) * out.width * 4)
  }
  return out
}

/** One cell's effect, rendered on the cell plus a margin and trimmed to the cell. */
function renderCell(input: PixelBuffer, cell: CellRect, choice: CellChoice, scale: number): PixelBuffer {
  const key = `${inputId(input)}|${cell.x0},${cell.y0},${cell.x1},${cell.y1}|${choice.effect.id}|${settingsKey(choice.effect, choice.settings)}`
  const cached = cellCache.get(key)
  if (cached) return cached
  checkStop()
  const margin = Math.round(CELL_MARGIN * Math.max(cell.x1 - cell.x0, cell.y1 - cell.y0))
  const padded: CellRect = {
    x0: Math.max(0, cell.x0 - margin),
    y0: Math.max(0, cell.y0 - margin),
    x1: Math.min(input.width, cell.x1 + margin),
    y1: Math.min(input.height, cell.y1 + margin),
  }
  const rendered = choice.effect.render(crop(input, padded), choice.settings, { scale })
  const out = crop(rendered, {
    x0: cell.x0 - padded.x0,
    y0: cell.y0 - padded.y0,
    x1: cell.x1 - padded.x0,
    y1: cell.y1 - padded.y0,
  })
  cellCache.set(key, out)
  return out
}

/**
 * GridFX: splits the photo into a grid and gives some of the cells a random
 * effect. The effects come from `pool`, read at render time, so effects added
 * later join in without changes here.
 */
export function createGridFxEffect(pool: () => readonly EffectDefinition[]): EffectDefinition {
  return {
    id: 'grid-fx',
    name: 'GridFX',
    description:
      'Splits the photo into a grid and gives some cells a random effect. Click a cell on the photo to choose its effect yourself.',
    category: 'glitch',
    usesCells: true,
    excludeFromGrid: true,
    settings: [
      { kind: 'range', key: 'cells', label: 'Cells', icon: 'grid-3x3', min: 1, max: MAX_CELLS, step: 1, default: 24 },
      {
        kind: 'range',
        key: 'aspect',
        label: 'Cell shape',
        icon: 'ratio',
        min: -2,
        max: 2,
        step: 0.01,
        default: 0,
        format: formatAspectSetting,
      },
      { kind: 'range', key: 'amount', label: 'Affected cells', icon: 'percent', min: 0, max: 100, step: 1, default: 30, unit: '%' },
      { kind: 'toggle', key: 'randomSettings', label: 'Random settings', icon: 'sparkles', default: false },
      { kind: 'range', key: 'seed', label: 'Seed', icon: 'dices', min: 0, max: 999, step: 1, default: 1 },
    ],
    adjustSettings(next, previous, photo) {
      const aspect = previous === null || next.aspect !== previous.aspect ? snapAspectSetting(Number(next.aspect)) : Number(next.aspect)
      if (!photo) return { ...next, aspect }
      const ratio = aspectFromSetting(aspect)
      const wanted = Number(next.cells)
      // Moving the count slider snaps in its direction; anything else (a new shape, a new photo) takes the nearest count.
      const cells =
        previous !== null && next.cells !== previous.cells
          ? snapCellCount(photo.width, photo.height, ratio, wanted, Number(previous.cells))
          : snapCellCount(photo.width, photo.height, ratio, wanted, wanted)
      return { ...next, aspect, cells }
    },
    render(input, settings, ctx) {
      const out = createPixelBuffer(input.width, input.height)
      const cellEffects = pool()
      const layout = gridLayout(settings, ctx.photo ?? input)
      for (let row = 0; row < layout.rows; row++) {
        for (let col = 0; col < layout.cols; col++) {
          const choice = chooseCell(col, row, settings, cellEffects, ctx.cells)
          if (!choice) continue
          const cell = cellRect(layout, col, row, input.width, input.height)
          if (cell.x1 <= cell.x0 || cell.y1 <= cell.y0) continue
          const pixels = renderCell(input, cell, choice, ctx.scale)
          for (let y = cell.y0; y < cell.y1; y++) {
            const from = (y - cell.y0) * pixels.width * 4
            out.data.set(pixels.data.subarray(from, from + pixels.width * 4), (y * input.width + cell.x0) * 4)
          }
        }
      }
      return out
    },
  }
}
