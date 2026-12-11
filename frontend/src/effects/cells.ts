import { sanitizeSettings } from './settings'
import type { CellOverride, CellOverrides, EffectDefinition } from './types'

const CELL_KEY = /^(\d{1,3}),(\d{1,3})$/

/** The key a cell's choice is saved under. */
export function cellKey(col: number, row: number): string {
  return `${col},${row}`
}

/** Column and row from a cell key, or null if it isn't one. */
export function parseCellKey(key: string): { col: number; row: number } | null {
  const match = CELL_KEY.exec(key)
  return match ? { col: Number(match[1]), row: Number(match[2]) } : null
}

/**
 * Turn untrusted saved cell choices back into valid ones. Cells naming an
 * effect that isn't offered in cells are dropped; settings are repaired.
 */
export function sanitizeCells(raw: unknown, findCellEffect: (id: string) => EffectDefinition | undefined): CellOverrides {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const cells: Record<string, CellOverride> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const pos = parseCellKey(key)
    if (!pos || value === null || typeof value !== 'object') continue
    const v = value as Record<string, unknown>
    if (v.effectId === null) {
      cells[cellKey(pos.col, pos.row)] = { effectId: null, settings: {} }
      continue
    }
    const effect = typeof v.effectId === 'string' ? findCellEffect(v.effectId) : undefined
    if (effect) cells[cellKey(pos.col, pos.row)] = { effectId: effect.id, settings: sanitizeSettings(effect, v.settings) }
  }
  return cells
}

export function hasCells(cells: CellOverrides | undefined): cells is CellOverrides {
  return cells !== undefined && Object.keys(cells).length > 0
}

/** A stable string for cell choices, used in cache keys. */
export function cellsKey(cells: CellOverrides): string {
  const sorted = (settings: CellOverride['settings']) => Object.keys(settings).sort().map((k) => [k, settings[k]])
  return JSON.stringify(Object.keys(cells).sort().map((k) => [k, cells[k].effectId, sorted(cells[k].settings)]))
}
