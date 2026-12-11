import { describe, expect, it } from 'vitest'
import {
  MAX_CELLS,
  cellCount,
  cellRect,
  formatAspectSetting,
  gridOptions,
  layoutFor,
  layoutNearest,
  snapAspectSetting,
  snapCellCount,
} from './grid'

describe('grid layout', () => {
  it('fits square cells exactly on a 3:2 photo', () => {
    const layout = layoutFor(3, 300, 200, 1)
    expect(layout).toMatchObject({ cols: 3, rows: 2, top: 0 })
    expect(layout.cellHeight).toBeCloseTo(0.5)
  })

  it('keeps the cell shape and cuts the extra height evenly from the top and bottom rows', () => {
    // 4 columns of 100 px squares on a 400 x 250 photo: 2.5 rows, so 3 rows overhanging 25 px each side.
    const layout = layoutFor(4, 400, 250, 1)
    expect(layout.rows).toBe(3)
    expect(layout.cellHeight * 250).toBeCloseTo(100)
    expect(layout.top * 250).toBeCloseTo(-25)
    expect(cellRect(layout, 0, 0, 400, 250)).toEqual({ x0: 0, x1: 100, y0: 0, y1: 75 })
    expect(cellRect(layout, 3, 2, 400, 250)).toEqual({ x0: 300, x1: 400, y0: 175, y1: 250 })
  })

  it('stretches rows that nearly fit instead of leaving slivers', () => {
    // 3.01 rows of squares: stretched into 3 rows rather than 4 with thin ends.
    const layout = layoutFor(3, 300, 301, 1)
    expect(layout.rows).toBe(3)
    expect(layout.top).toBe(0)
  })

  it('lists the grids a shape allows, with growing counts, up to the limit', () => {
    const counts = gridOptions(300, 200, 1).map(cellCount)
    expect(counts.slice(0, 4)).toEqual([1, 4, 6, 12])
    expect(counts.every((c, i) => i === 0 || c > counts[i - 1])).toBe(true)
    expect(Math.max(...counts)).toBeLessThanOrEqual(MAX_CELLS)
  })

  it('picks the nearest count, and the same grid for a preview with a slightly rounded size', () => {
    expect(cellCount(layoutNearest(300, 200, 1, 25))).toBe(24)
    const full = layoutNearest(6000, 4000, 1, 54)
    const preview = layoutNearest(1024, 683, 1, 54)
    expect([preview.cols, preview.rows]).toEqual([full.cols, full.rows])
  })

  it('moves the count at least one step in the slider direction', () => {
    // Square cells on a 3:2 photo allow 20, 24 and 35 cells, but nothing between.
    expect(snapCellCount(300, 200, 1, 25, 24)).toBe(35)
    expect(snapCellCount(300, 200, 1, 23, 24)).toBe(20)
    expect(snapCellCount(300, 200, 1, 100, 24)).toBe(96)
    expect(snapCellCount(300, 200, 1, 400, 400)).toBeLessThanOrEqual(400)
  })

  it('gives wide cells more rows and tall cells fewer', () => {
    expect(layoutFor(4, 400, 400, 1).rows).toBe(4)
    expect(layoutFor(4, 400, 400, 2).rows).toBe(8)
    expect(layoutFor(4, 400, 400, 0.5).rows).toBe(2)
  })
})

describe('cell shape setting', () => {
  it('snaps near common ratios', () => {
    expect(snapAspectSetting(0.02)).toBe(0)
    expect(snapAspectSetting(0.6)).toBe(0.58) // 3:2
    expect(snapAspectSetting(-0.81)).toBe(-0.83) // 9:16
    expect(snapAspectSetting(0.7)).toBe(0.7)
  })

  it('shows common ratios by name and others as a decimal', () => {
    expect(formatAspectSetting(0)).toBe('1:1')
    expect(formatAspectSetting(0.58)).toBe('3:2')
    expect(formatAspectSetting(-0.83)).toBe('9:16')
    expect(formatAspectSetting(2)).toBe('4:1')
    expect(formatAspectSetting(0.7)).toBe('1.62:1')
    expect(formatAspectSetting(-0.7)).toBe('1:1.62')
  })
})
