import { useState } from 'react'
import { areaNames, MAX_AREAS, MAX_SOFTNESS, SHAPE_NAMES, type AreaMask, type AreaMode, type AreaShapeKind } from '../areas/geometry'
import { ControlSection, Slider } from './ControlSection'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { RadioGroup } from './RadioGroup'

const MODE_OPTIONS = [
  { value: 'include', label: 'Include', hint: 'The effect shows inside this area.' },
  { value: 'exclude', label: 'Exclude', hint: 'The effect is cut away inside this area.' },
] as const satisfies readonly { value: AreaMode; label: string; hint: string }[]

const SHAPES: readonly AreaShapeKind[] = ['box', 'ellipse', 'freeform']

const SHAPE_HINTS: Readonly<Record<AreaShapeKind, string>> = {
  box: 'Drag to draw a box. Hold Shift for a square.',
  ellipse: 'Drag to draw an oval. Hold Shift for a circle.',
  freeform: 'Drag to draw any outline. It closes when you let go.',
}

interface Props {
  open: boolean
  /** Name of the layer's effect, for the title. */
  layerName: string
  mask: AreaMask
  /** Drawing needs a photo on screen. */
  canDraw: boolean
  onClose: () => void
  onAdd: (shape: AreaShapeKind, mode: AreaMode) => void
  onEdit: (areaId: string) => void
  onDelete: (areaId: string) => void
  onSoftnessChange: (softness: number) => void
}

/**
 * Lists a layer's areas and starts drawing new ones. Drawing and editing
 * happen on the photo itself, so picking a shape or Edit closes this window.
 */
export function AreasModal({ open, layerName, mask, canDraw, onClose, onAdd, onEdit, onDelete, onSoftnessChange }: Props) {
  const [mode, setMode] = useState<AreaMode>('include')
  const names = areaNames(mask.areas)
  const full = mask.areas.length >= MAX_AREAS
  const drawNote = !canDraw ? 'Open a photo to draw areas.' : full ? `A layer can have up to ${MAX_AREAS} areas.` : null

  return (
    <Modal open={open} onClose={onClose} labelledBy="areas-title" className="areas-menu">
      <header className="menu-header">
        <h2 id="areas-title">Areas: {layerName}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="menu-body areas-body">
        {mask.areas.length === 0 ? (
          <p className="empty-note">No areas yet, so the effect covers the whole photo.</p>
        ) : (
          <ul className="area-list" aria-label="Areas">
            {mask.areas.map((area) => {
              const name = names.get(area.id) ?? SHAPE_NAMES[area.shape.kind]
              const include = area.mode === 'include'
              return (
                <li key={area.id} className="area-item">
                  <span
                    className={`area-mode ${include ? 'is-include' : 'is-exclude'}`}
                    title={include ? 'Include: the effect shows here' : 'Exclude: the effect is cut away here'}
                  >
                    <Icon name={include ? 'plus' : 'minus'} />
                    <span className="visually-hidden">{include ? 'Include' : 'Exclude'}</span>
                  </span>
                  <Icon name={area.shape.kind} />
                  <span className="area-name">{name}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move or resize ${name}`}
                    title="Move or resize"
                    disabled={!canDraw}
                    onClick={() => onEdit(area.id)}
                  >
                    <Icon name="edit" />
                  </button>
                  <button
                    type="button"
                    className="icon-button danger"
                    aria-label={`Delete ${name}`}
                    title="Delete area"
                    onClick={() => onDelete(area.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {mask.areas.length > 0 && (
          <ControlSection
            icon="feather"
            label="Edge softness"
            htmlFor="areas-softness"
            aside={<output>{mask.softness} px</output>}
          >
            <Slider
              id="areas-softness"
              min={0}
              max={MAX_SOFTNESS}
              step={1}
              value={mask.softness}
              onChange={onSoftnessChange}
            />
          </ControlSection>
        )}

        <section className="area-add" aria-labelledby="areas-add-title">
          <h3 id="areas-add-title">Add area</h3>
          <RadioGroup<AreaMode> name="areas-mode" label="Include or exclude" options={MODE_OPTIONS} value={mode} onChange={setMode} />
          <div className="area-shapes">
            {SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                className="tool-button"
                title={SHAPE_HINTS[shape]}
                disabled={drawNote !== null}
                onClick={() => onAdd(shape, mode)}
              >
                <Icon name={shape} />
                {SHAPE_NAMES[shape]}
              </button>
            ))}
          </div>
          {drawNote && <p className="empty-note">{drawNote}</p>}
        </section>
      </div>
    </Modal>
  )
}
