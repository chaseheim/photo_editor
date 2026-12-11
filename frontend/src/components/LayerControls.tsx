import { BLEND_MODE_LABELS, BLEND_MODES, type BlendMode } from '../engine/blend'
import { defaultSettings, isSettingVisible, sanitizeValue } from '../effects/settings'
import type { EffectDefinition } from '../effects/types'
import type { LayerState } from '../state/project'
import { CellControls, type SelectedCell } from './CellControls'
import { ControlSection, Slider } from './ControlSection'
import { RadioGroup } from './RadioGroup'
import { SettingControl } from './SettingControl'

const BLEND_OPTIONS = BLEND_MODES.map((m) => ({ value: m, label: BLEND_MODE_LABELS[m] }))

export type LayerChange = Partial<Omit<LayerState, 'effectId'>>

interface Props {
  effect: EffectDefinition
  layer: LayerState
  onChange: (change: LayerChange) => void
  onExportLayer: () => void
  exportDisabled: boolean
  /** The grid cell selected on the photo, for effects that use cells. */
  selectedCell: SelectedCell | null
  onSelectCell: (cell: SelectedCell | null) => void
}

/** Blend controls and auto-built settings for one layer. No per-effect UI code. */
export function LayerControls({ effect, layer, onChange, onExportLayer, exportDisabled, selectedCell, onSelectCell }: Props) {
  const idPrefix = `layer-${effect.id}`
  const opacityPct = Math.round(layer.opacity * 100)
  return (
    <div className="layer-controls">
      <p className="effect-description">{effect.description}</p>
      <ControlSection icon="blend" label="Opacity" htmlFor={`${idPrefix}-opacity`} aside={<output>{opacityPct}%</output>}>
        <Slider
          id={`${idPrefix}-opacity`}
          min={0}
          max={100}
          step={1}
          value={opacityPct}
          onChange={(pct) => onChange({ opacity: pct / 100 })}
        />
      </ControlSection>
      <ControlSection icon="layers" label="Blend mode" labelId={`${idPrefix}-blend-label`}>
        <RadioGroup<BlendMode>
          name={`${idPrefix}-blend`}
          labelledBy={`${idPrefix}-blend-label`}
          options={BLEND_OPTIONS}
          value={layer.blendMode}
          onChange={(blendMode) => onChange({ blendMode })}
        />
      </ControlSection>

      {effect.settings
        .filter((def) => isSettingVisible(def, layer.settings, effect.settings))
        .map((def) => (
          <SettingControl
            key={def.key}
            def={def}
            idPrefix={idPrefix}
            value={layer.settings[def.key] ?? def.default}
            onChange={(value) => onChange({ settings: { ...layer.settings, [def.key]: sanitizeValue(def, value) } })}
          />
        ))}

      {effect.usesCells && (
        <CellControls
          settings={layer.settings}
          cells={layer.cells}
          cell={selectedCell}
          onChange={(cells) => onChange({ cells })}
          onDeselect={() => onSelectCell(null)}
        />
      )}

      <div className="layer-actions">
        <button type="button" onClick={() => onChange({ settings: defaultSettings(effect) })}>
          Reset settings
        </button>
        <button type="button" onClick={onExportLayer} disabled={exportDisabled}>
          Export layer (PNG)
        </button>
      </div>
    </div>
  )
}
