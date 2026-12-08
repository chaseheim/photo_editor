import { BLEND_MODE_LABELS, BLEND_MODES, isBlendMode } from '../engine/blend'
import { defaultSettings, isSettingVisible, sanitizeValue } from '../effects/settings'
import type { EffectDefinition } from '../effects/types'
import type { LayerState } from '../state/project'
import { SettingControl } from './SettingControl'

export type LayerChange = Partial<Omit<LayerState, 'effectId'>>

interface Props {
  effect: EffectDefinition
  layer: LayerState
  onChange: (change: LayerChange) => void
  onExportLayer: () => void
  exportDisabled: boolean
}

/** Blend controls and auto-built settings for one layer. No per-effect UI code. */
export function LayerControls({ effect, layer, onChange, onExportLayer, exportDisabled }: Props) {
  const idPrefix = `layer-${effect.id}`
  return (
    <div className="layer-controls">
      <p className="effect-description">{effect.description}</p>
      <div className="setting">
        <label htmlFor={`${idPrefix}-opacity`}>
          Opacity<output>{Math.round(layer.opacity * 100)}%</output>
        </label>
        <input
          id={`${idPrefix}-opacity`}
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(layer.opacity * 100)}
          onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })}
        />
      </div>
      <div className="setting">
        <label htmlFor={`${idPrefix}-blend`}>Blend mode</label>
        <select
          id={`${idPrefix}-blend`}
          value={layer.blendMode}
          onChange={(e) => {
            if (isBlendMode(e.target.value)) onChange({ blendMode: e.target.value })
          }}
        >
          {BLEND_MODES.map((m) => (
            <option key={m} value={m}>
              {BLEND_MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </div>

      {effect.settings
        .filter((def) => isSettingVisible(def, layer.settings))
        .map((def) => (
          <SettingControl
            key={def.key}
            def={def}
            idPrefix={idPrefix}
            value={layer.settings[def.key] ?? def.default}
            onChange={(value) => onChange({ settings: { ...layer.settings, [def.key]: sanitizeValue(def, value) } })}
          />
        ))}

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
