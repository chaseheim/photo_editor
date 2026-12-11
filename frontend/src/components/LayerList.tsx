import { requireEffect } from '../effects/registry'
import type { LayerState, MaskTarget } from '../state/project'
import type { SelectedCell } from './CellControls'
import { Icon } from './Icon'
import { LayerControls, type LayerChange } from './LayerControls'

interface Props {
  /** Bottom to top, as stored. Shown top first, like most image editors. */
  layers: readonly LayerState[]
  openId: string | null
  onToggleOpen: (effectId: string) => void
  onChange: (effectId: string, change: LayerChange) => void
  onMove: (effectId: string, direction: 'up' | 'down') => void
  onRemove: (effectId: string) => void
  onOpenAreas: (effectId: string, target: MaskTarget) => void
  onExportLayer: (effectId: string) => void
  exportDisabled: boolean
  /** The GridFX cell selected on the photo. */
  selectedCell: SelectedCell | null
  onSelectCell: (cell: SelectedCell | null) => void
}

/** The added layers. Each row expands to show that layer's controls. */
export function LayerList({ layers, openId, onToggleOpen, onChange, onMove, onRemove, onOpenAreas, onExportLayer, exportDisabled, selectedCell, onSelectCell }: Props) {
  if (layers.length === 0) {
    return <p className="empty-note">No effects yet. Use Add effect to put one on your photo.</p>
  }
  const topIndex = layers.length - 1
  return (
    <ul className="layer-list">
      {[...layers].reverse().map((layer) => {
        const effect = requireEffect(layer.effectId)
        const index = layers.indexOf(layer)
        const open = openId === layer.effectId
        const bodyId = `layer-${effect.id}-body`
        const areaCount = layer.mask.areas.length
        const source = effect.sourceMask
        const sourceCount = layer.sourceMask.areas.length
        return (
          <li key={layer.effectId} className={`layer${open ? ' is-open' : ''}${layer.enabled ? '' : ' is-hidden'}`}>
            <div className="layer-row">
              <button
                type="button"
                className="icon-button"
                aria-label={layer.enabled ? `Hide ${effect.name}` : `Show ${effect.name}`}
                title={layer.enabled ? 'Hide layer' : 'Show layer'}
                onClick={() => onChange(layer.effectId, { enabled: !layer.enabled })}
              >
                <Icon name={layer.enabled ? 'eye' : 'eyeOff'} />
              </button>
              <button
                type="button"
                className="layer-name"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => onToggleOpen(layer.effectId)}
              >
                <Icon name="chevron" />
                <span>{effect.name}</span>
              </button>
              <button
                type="button"
                className={`icon-button area-button${areaCount > 0 ? ' has-areas' : ''}`}
                aria-label={areaCount > 0 ? `Areas of ${effect.name} (${areaCount})` : `Areas of ${effect.name}`}
                title={areaCount > 0 ? `Areas (${areaCount})` : 'Areas: limit where this layer shows'}
                onClick={() => onOpenAreas(layer.effectId, 'mask')}
              >
                <Icon name="areas" />
                {areaCount > 0 && (
                  <span className="area-count" aria-hidden="true">
                    {areaCount}
                  </span>
                )}
              </button>
              {source && (
                <button
                  type="button"
                  className={`icon-button area-button${sourceCount > 0 ? ' has-areas' : ''}`}
                  aria-label={
                    sourceCount > 0 ? `${source.label} of ${effect.name} (${sourceCount})` : `${source.label} of ${effect.name}`
                  }
                  title={sourceCount > 0 ? `${source.label} (${sourceCount})` : `${source.label}: ${source.hint}`}
                  onClick={() => onOpenAreas(layer.effectId, 'sourceMask')}
                >
                  <Icon name="source" />
                  {sourceCount > 0 && (
                    <span className="area-count" aria-hidden="true">
                      {sourceCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${effect.name} up`}
                title="Move up"
                disabled={index === topIndex}
                onClick={() => onMove(layer.effectId, 'up')}
              >
                <Icon name="up" />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${effect.name} down`}
                title="Move down"
                disabled={index === 0}
                onClick={() => onMove(layer.effectId, 'down')}
              >
                <Icon name="down" />
              </button>
              <button
                type="button"
                className="icon-button danger"
                aria-label={`Remove ${effect.name}`}
                title="Remove layer"
                onClick={() => onRemove(layer.effectId)}
              >
                <Icon name="close" />
              </button>
            </div>
            {open && (
              <div className="layer-body" id={bodyId}>
                <LayerControls
                  effect={effect}
                  layer={layer}
                  onChange={(change) => onChange(layer.effectId, change)}
                  onExportLayer={() => onExportLayer(layer.effectId)}
                  exportDisabled={exportDisabled}
                  selectedCell={selectedCell}
                  onSelectCell={onSelectCell}
                />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
