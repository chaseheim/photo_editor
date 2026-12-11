import { chooseCellEffect, changeCellSettings, cellKey } from '../effects/cells'
import { chooseCell } from '../effects/gridFx'
import { cellEffects, requireEffect } from '../effects/registry'
import { adjustSettings, defaultSettings, isSettingVisible } from '../effects/settings'
import type { CellOverrides, SettingsValues } from '../effects/types'
import { ControlSection } from './ControlSection'
import { Icon } from './Icon'
import { RadioGroup } from './RadioGroup'
import { SettingControl } from './SettingControl'

/** The cell selected on the photo, by column and row from the top left. */
export interface SelectedCell {
  readonly col: number
  readonly row: number
}

const RANDOM = 'random'
const NONE = 'none'

interface Props {
  /** The GridFX layer's own settings, for the cell's random pick. */
  settings: SettingsValues
  cells: CellOverrides
  /** The selected cell, or null when none is. */
  cell: SelectedCell | null
  onChange: (cells: CellOverrides) => void
  onDeselect: () => void
}

/**
 * Controls for the one grid cell selected on the photo: what it shows and
 * that effect's settings. Built from the effect definitions like any layer,
 * so new effects need no code here.
 */
export function CellControls({ settings, cells, cell, onChange, onDeselect }: Props) {
  if (!cell) {
    return (
      <p className="cell-note">
        <Icon name="pointer" />
        Click a cell on the photo to choose its effect.
      </p>
    )
  }
  const pool = cellEffects()
  const key = cellKey(cell.col, cell.row)
  const override = cells[key]
  const shown = chooseCell(cell.col, cell.row, settings, pool, cells)
  const picked = override ? (override.effectId ?? NONE) : RANDOM
  const options = [
    { value: RANDOM, label: 'Random', hint: 'Let the seed and Affected cells decide, like the other cells.' },
    { value: NONE, label: 'None', hint: 'Show the photo unchanged in this cell.' },
    ...pool.map((e) => ({ value: e.id, label: e.name, hint: e.description })),
  ]
  const idPrefix = `cell-${cell.col}-${cell.row}`
  const status = override
    ? shown
      ? `${shown.effect.name}, chosen by you`
      : 'No effect, chosen by you'
    : shown
      ? `${shown.effect.name}, picked at random`
      : 'No effect, left out at random'

  const pick = (value: string) => {
    const choice = value === RANDOM ? RANDOM : value === NONE ? null : value
    const current = shown ? { effectId: shown.effect.id, settings: shown.settings } : null
    onChange(chooseCellEffect(cells, key, choice, current, (id) => defaultSettings(requireEffect(id))))
  }

  return (
    <section className="cell-controls" aria-labelledby={`${idPrefix}-title`}>
      <div className="cell-controls-header">
        <h3 id={`${idPrefix}-title`}>
          Cell: column {cell.col + 1}, row {cell.row + 1}
        </h3>
        <button type="button" className="icon-button" aria-label="Deselect cell" title="Deselect cell (Esc)" onClick={onDeselect}>
          <Icon name="close" />
        </button>
      </div>
      <p className="cell-status">{status}</p>
      <ControlSection icon="grid-3x3" label="Cell effect" labelId={`${idPrefix}-effect-label`}>
        <RadioGroup name={`${idPrefix}-effect`} labelledBy={`${idPrefix}-effect-label`} options={options} value={picked} onChange={pick} />
      </ControlSection>
      {shown &&
        shown.effect.settings
          .filter((def) => isSettingVisible(def, shown.settings, shown.effect.settings))
          .map((def) => (
            <SettingControl
              key={`${shown.effect.id}-${def.key}`}
              def={def}
              idPrefix={`${idPrefix}-${shown.effect.id}`}
              value={shown.settings[def.key] ?? def.default}
              onChange={(value) => {
                const next = adjustSettings(shown.effect, { ...shown.settings, [def.key]: value }, shown.settings, null)
                onChange(changeCellSettings(cells, key, shown.effect.id, next))
              }}
            />
          ))}
      <div className="layer-actions">
        <button type="button" disabled={!override} onClick={() => pick(RANDOM)} title="Hand this cell back to the random picks">
          Reset cell
        </button>
      </div>
    </section>
  )
}
