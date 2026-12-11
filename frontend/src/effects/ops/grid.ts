/**
 * Grid layout for GridFX: a number of cells of one shape that cover the
 * photo. Columns fill the width exactly; rows keep the cell shape, and any
 * extra height is cut evenly from the top and bottom rows. Everything is
 * worked out from the photo's shape alone, so the preview and the export get
 * the same grid.
 */

/** Most cells a grid can have. */
export const MAX_CELLS = 400

/**
 * How far (as a share of one cell) rows may be stretched or squashed so they
 * fit the height exactly. Hides rounding in preview sizes, and avoids
 * slivers of a row at the top and bottom.
 */
const ROW_FIT_TOLERANCE = 0.02

export interface GridLayout {
  readonly cols: number
  readonly rows: number
  /** Cell height as a share of the photo height. Cell width is 1 / cols of the width. */
  readonly cellHeight: number
  /** Top edge of the first row as a share of the photo height. Zero or below. */
  readonly top: number
}

/** Pixel bounds of one cell, end exclusive. */
export interface CellRect {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/**
 * Cell shape as width over height, from the stored setting (a power of two,
 * so the slider is even on both sides of square).
 */
export function aspectFromSetting(log2: number): number {
  return 2 ** log2
}

/** Rows needed for this many columns of cells with this shape. */
function rowsFor(cols: number, photoWidth: number, photoHeight: number, aspect: number): number {
  const exact = (photoHeight * aspect * cols) / photoWidth
  const nearest = Math.max(1, Math.round(exact))
  return Math.abs(exact - nearest) <= ROW_FIT_TOLERANCE ? nearest : Math.max(1, Math.ceil(exact))
}

export function layoutFor(cols: number, photoWidth: number, photoHeight: number, aspect: number): GridLayout {
  const rows = rowsFor(cols, photoWidth, photoHeight, aspect)
  const exact = (photoHeight * aspect * cols) / photoWidth
  // Rows that (nearly) fit are stretched to fit exactly; otherwise they keep the shape and overhang.
  const cellHeight = Math.abs(exact - rows) <= ROW_FIT_TOLERANCE ? 1 / rows : 1 / exact
  return { cols, rows, cellHeight, top: (1 - rows * cellHeight) / 2 }
}

/** Each grid this shape allows, fewest cells first, up to MAX_CELLS (always at least one). */
export function gridOptions(photoWidth: number, photoHeight: number, aspect: number): GridLayout[] {
  const options: GridLayout[] = []
  for (let cols = 1; cols <= MAX_CELLS; cols++) {
    const layout = layoutFor(cols, photoWidth, photoHeight, aspect)
    if (layout.cols * layout.rows > MAX_CELLS && options.length > 0) break
    options.push(layout)
  }
  return options
}

export function cellCount(layout: GridLayout): number {
  return layout.cols * layout.rows
}

/** The grid with the cell count nearest to `wanted`; on a tie, the smaller one. */
export function layoutNearest(photoWidth: number, photoHeight: number, aspect: number, wanted: number): GridLayout {
  const options = gridOptions(photoWidth, photoHeight, aspect)
  let best = options[0]
  for (const option of options) {
    if (Math.abs(cellCount(option) - wanted) < Math.abs(cellCount(best) - wanted)) best = option
  }
  return best
}

/**
 * The cell count to keep after the count slider moves from `previous` to
 * `wanted`. Snaps to a count this shape allows, and always moves at least one
 * step in the slider's direction so slow drags don't get stuck.
 */
export function snapCellCount(photoWidth: number, photoHeight: number, aspect: number, wanted: number, previous: number): number {
  const counts = gridOptions(photoWidth, photoHeight, aspect).map(cellCount)
  const nearest = cellCount(layoutNearest(photoWidth, photoHeight, aspect, wanted))
  if (wanted > previous && nearest <= previous) return counts.find((c) => c > previous) ?? nearest
  if (wanted < previous && nearest >= previous) return counts.findLast((c) => c < previous) ?? nearest
  return nearest
}

/** Pixel bounds of a cell in an image of this size, clipped to the image. Empty cells have x0 >= x1 or y0 >= y1. */
export function cellRect(layout: GridLayout, col: number, row: number, width: number, height: number): CellRect {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)))
  return {
    x0: clamp((col / layout.cols) * width, width),
    x1: clamp(((col + 1) / layout.cols) * width, width),
    y0: clamp((layout.top + row * layout.cellHeight) * height, height),
    y1: clamp((layout.top + (row + 1) * layout.cellHeight) * height, height),
  }
}

/** Common shapes the shape slider snaps to, width over height. */
const COMMON_RATIOS: readonly (readonly [number, number])[] = [
  [1, 1],
  [5, 4],
  [4, 3],
  [3, 2],
  [16, 9],
  [2, 1],
  [3, 1],
  [4, 1],
]

/** How close (in the setting's log2 units) the slider must be to a common shape to snap to it. */
const SNAP_DISTANCE = 0.03

/** The common ratio a setting value sits on, as [width, height], if any. */
function commonRatio(log2: number): readonly [number, number] | null {
  for (const [w, h] of COMMON_RATIOS) {
    if (Math.abs(log2 - Math.log2(w / h)) < 0.005) return [w, h]
    if (Math.abs(log2 - Math.log2(h / w)) < 0.005) return [h, w]
  }
  return null
}

/** Move a shape setting onto a nearby common ratio. Values are rounded to the setting's 0.01 step. */
export function snapAspectSetting(log2: number): number {
  for (const [w, h] of COMMON_RATIOS) {
    for (const value of [Math.log2(w / h), Math.log2(h / w)]) {
      if (Math.abs(log2 - value) <= SNAP_DISTANCE) return Math.round(value * 100) / 100
    }
  }
  return log2
}

/** Text for a shape setting: "1:1", "16:9", "2:3", or "1.85:1" between common ratios. */
export function formatAspectSetting(log2: number): string {
  const common = commonRatio(log2)
  if (common) return `${common[0]}:${common[1]}`
  const ratio = aspectFromSetting(log2)
  return ratio >= 1 ? `${ratio.toFixed(2)}:1` : `1:${(1 / ratio).toFixed(2)}`
}

/** A cell's bounds as fractions of the photo (0..1), clipped to the photo. */
export interface CellBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function cellBounds(layout: GridLayout, col: number, row: number): CellBounds {
  const y0 = Math.max(0, layout.top + row * layout.cellHeight)
  const y1 = Math.min(1, layout.top + (row + 1) * layout.cellHeight)
  return { x: col / layout.cols, y: y0, width: 1 / layout.cols, height: Math.max(0, y1 - y0) }
}

/** The cell under a point given as fractions of the photo, or null outside it. */
export function cellAt(layout: GridLayout, x: number, y: number): { col: number; row: number } | null {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null
  const col = Math.min(layout.cols - 1, Math.floor(x * layout.cols))
  const row = Math.min(layout.rows - 1, Math.max(0, Math.floor((y - layout.top) / layout.cellHeight)))
  return { col, row }
}
