import { BLEND_MODE_LABELS, BLEND_MODES, isBlendMode } from '../engine/blend'
import { defaultSettings, sanitizeValue } from '../effects/settings'
import type { EffectDefinition } from '../effects/types'
import type { LayerState } from '../state/project'
import { SettingControl } from './SettingControl'

interface Props {
  effect: EffectDefinition
  layer: LayerState
  onChange: (change: Partial<Omit<LayerState, 'effectId'>>) => void
  onExportLayer: () => void
  exportDisabled: boolean
}

/** Toggle, blend controls and auto-built settings for one effect. */
export function EffectPanel({ effect, layer, onChange, onExportLayer, exportDisabled }: Props) {
  const idPrefix = `effect-${effect.id}`
  return (
    <section className={`effect-panel${layer.enabled ? ' is-on' : ''}`} aria-labelledby={`${idPrefix}-title`}>
      <header className="effect-header">
        <label className="effect-toggle">
          <input type="checkbox" checked={layer.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
          <span id={`${idPrefix}-title`}>{effect.name}</span>
        </label>
      </header>
      <p className="effect-description">{effect.description}</p>

      <fieldset disabled={!layer.enabled}>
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

        {effect.settings.map((def) => (
          <SettingControl
            key={def.key}
            def={def}
            idPrefix={idPrefix}
            value={layer.settings[def.key] ?? def.default}
            onChange={(value) => onChange({ settings: { ...layer.settings, [def.key]: sanitizeValue(def, value) } })}
          />
        ))}

        <div className="effect-actions">
          <button type="button" onClick={() => onChange({ settings: defaultSettings(effect) })}>
            Reset settings
          </button>
          <button type="button" onClick={onExportLayer} disabled={exportDisabled}>
            Export layer (PNG)
          </button>
        </div>
      </fieldset>
    </section>
  )
}
