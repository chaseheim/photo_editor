import { describe, expect, it } from 'vitest'
import {
  clampSplit,
  columnWidth,
  DEFAULT_SIDEBAR_LAYOUT,
  MIN_COLUMN_PX,
  MIN_SECTION_PX,
  MIN_VIEWER_PX,
  parseSidebarLayout,
} from './split'

describe('clampSplit', () => {
  it('keeps a height that fits', () => {
    expect(clampSplit(300, 800)).toBe(300)
  })
  it('leaves room for both sections', () => {
    expect(clampSplit(10, 800)).toBe(MIN_SECTION_PX)
    expect(clampSplit(790, 800, 8)).toBe(800 - 8 - MIN_SECTION_PX)
  })
  it('splits evenly when the column is too short', () => {
    expect(clampSplit(300, 100)).toBe(50)
    expect(clampSplit(300, 0)).toBe(0)
  })
})

describe('columnWidth', () => {
  it('uses the saved share of the window', () => {
    expect(columnWidth(1 / 3, 1500)).toBe(500)
  })
  it('keeps the column and the viewer usable', () => {
    expect(columnWidth(0.05, 1500)).toBe(MIN_COLUMN_PX)
    expect(columnWidth(0.95, 1500)).toBe(1500 - MIN_VIEWER_PX)
    expect(columnWidth(0.5, 400)).toBe(MIN_COLUMN_PX)
  })
})

describe('parseSidebarLayout', () => {
  it('reads a saved layout', () => {
    const saved = { topPx: 400, controlsOpen: false, layersOpen: true, columnFraction: 0.4 }
    expect(parseSidebarLayout(JSON.stringify(saved))).toEqual(saved)
  })
  it('falls back to defaults for missing or bad data', () => {
    expect(parseSidebarLayout(null)).toEqual(DEFAULT_SIDEBAR_LAYOUT)
    expect(parseSidebarLayout('not json')).toEqual(DEFAULT_SIDEBAR_LAYOUT)
    expect(parseSidebarLayout('{"topPx":-5,"controlsOpen":"no","columnFraction":3}')).toEqual(DEFAULT_SIDEBAR_LAYOUT)
  })
})
