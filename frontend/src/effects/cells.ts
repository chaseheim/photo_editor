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

/**
 * Cell choices after the user picks what one cell shows: `random` hands the
 * cell back to the random picks, null shows nothing, an effect id shows that
 * effect. Picking the effect the cell already shows keeps its settings.
 */
export function chooseCellEffect(
  cells: CellOverrides,
  key: string,
  pick: string | null | 'random',
  current: { effectId: string; settings: CellOverride['settings'] } | null,
  defaultsFor: (effectId: string) => CellOverride['settings'],
): CellOverrides {
  const next = { ...cells }
  if (pick === 'random') {
    delete next[key]
    return next
  }
  if (pick === null) {
    next[key] = { effectId: null, settings: {} }
    return next
  }
  next[key] = { effectId: pick, settings: current?.effectId === pick ? current.settings : defaultsFor(pick) }
  return next
}

/** Cell choices after one setting of a cell's effect changes. A random cell becomes hand-picked, keeping its effect. */
export function changeCellSettings(cells: CellOverrides, key: string, effectId: string, settings: CellOverride['settings']): CellOverrides {
  return { ...cells, [key]: { effectId, settings } }
}
