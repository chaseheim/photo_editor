/** Smallest height, in pixels, either sidebar section can be dragged to. */
export const MIN_SECTION_PX = 96

/** How far one arrow key press moves the divider. */
export const KEYBOARD_STEP_PX = 24

/**
 * Keep the top section's height inside the column, leaving at least
 * MIN_SECTION_PX for each section. If the column is too short for both, the
 * top section gets half.
 */
export function clampSplit(topPx: number, columnPx: number, dividerPx = 0): number {
  const available = Math.max(0, columnPx - dividerPx)
  if (available < MIN_SECTION_PX * 2) return Math.round(available / 2)
  return Math.round(Math.min(Math.max(topPx, MIN_SECTION_PX), available - MIN_SECTION_PX))
}

/** Narrowest the left column can be dragged to, and the least the viewer keeps. */
export const MIN_COLUMN_PX = 280
export const MIN_VIEWER_PX = 320

/**
 * Turn the saved column share of the window into a width in pixels that
 * leaves room for the viewer. On a window too narrow for both, the column
 * gets its minimum and the viewer what is left.
 */
export function columnWidth(fraction: number, windowPx: number): number {
  const max = Math.max(MIN_COLUMN_PX, windowPx - MIN_VIEWER_PX)
  return Math.round(Math.min(Math.max(fraction * windowPx, MIN_COLUMN_PX), max))
}

/** Saved sidebar layout, kept in localStorage between visits. */
export interface SidebarLayout {
  /** Height of the Controls section when both sections are open. */
  readonly topPx: number
  readonly controlsOpen: boolean
  readonly layersOpen: boolean
  /** Width of the left column as a share of the window. */
  readonly columnFraction: number
}

export const DEFAULT_SIDEBAR_LAYOUT: SidebarLayout = {
  topPx: 260,
  controlsOpen: true,
  layersOpen: true,
  columnFraction: 1 / 3,
}

/** Read a saved layout, falling back to defaults for anything missing or wrong. */
export function parseSidebarLayout(raw: string | null): SidebarLayout {
  let data: unknown = null
  try {
    data = raw === null ? null : JSON.parse(raw)
  } catch {
    data = null
  }
  if (data === null || typeof data !== 'object') return DEFAULT_SIDEBAR_LAYOUT
  const r = data as Record<string, unknown>
  const d = DEFAULT_SIDEBAR_LAYOUT
  return {
    topPx: typeof r.topPx === 'number' && Number.isFinite(r.topPx) && r.topPx > 0 ? r.topPx : d.topPx,
    controlsOpen: typeof r.controlsOpen === 'boolean' ? r.controlsOpen : d.controlsOpen,
    layersOpen: typeof r.layersOpen === 'boolean' ? r.layersOpen : d.layersOpen,
    columnFraction:
      typeof r.columnFraction === 'number' && r.columnFraction > 0 && r.columnFraction < 1
        ? r.columnFraction
        : d.columnFraction,
  }
}
