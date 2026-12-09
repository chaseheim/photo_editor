import { areaNames, MAX_AREAS, MAX_SOFTNESS, SHAPE_NAMES, type AreaMask, type AreaShapeKind } from '../areas/geometry'
import { ControlSection, Slider } from './ControlSection'
import { Icon } from './Icon'
import type { ModeHints } from './maskText'
import { Modal } from './Modal'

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
  /** What these areas are, for the title, such as "Areas" or "Slice source". */
  title: string
  /** Shown while there are no areas. */
  emptyNote: string
  modeHints: ModeHints
  mask: AreaMask
  /** Drawing needs a photo on screen. */
  canDraw: boolean
  onClose: () => void
  /** Start drawing a new area. It starts as Include; the drawing toolbar can switch it. */
  onAdd: (shape: AreaShapeKind) => void
  onEdit: (areaId: string) => void
  onDelete: (areaId: string) => void
  onSoftnessChange: (softness: number) => void
}

/**
 * Lists a layer's areas and starts drawing new ones. Drawing and editing
 * happen on the photo itself, so picking a shape or Edit closes this window.
 */
export function AreasModal({
  open,
  layerName,
  title,
  emptyNote,
  modeHints,
  mask,
  canDraw,
  onClose,
  onAdd,
  onEdit,
  onDelete,
  onSoftnessChange,
}: Props) {
  const names = areaNames(mask.areas)
  const full = mask.areas.length >= MAX_AREAS
  const drawNote = !canDraw ? 'Open a photo to draw areas.' : full ? `A layer can have up to ${MAX_AREAS} areas.` : null

  return (
    <Modal open={open} onClose={onClose} labelledBy="areas-title" className="areas-menu">
      <header className="menu-header">
        <h2 id="areas-title">
          {title}: {layerName}
        </h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="menu-body areas-body">
        <ControlSection icon="square-plus" label="Add area" labelId="areas-add-label">
          <div className="area-shapes" role="group" aria-labelledby="areas-add-label">
            {SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                className="tool-button"
                title={SHAPE_HINTS[shape]}
                disabled={drawNote !== null}
                onClick={() => onAdd(shape)}
              >
                <Icon name={shape} />
                {SHAPE_NAMES[shape]}
              </button>
            ))}
          </div>
          {drawNote && <p className="empty-note area-note">{drawNote}</p>}
        </ControlSection>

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

        <ControlSection icon="square-dashed" label="Areas" labelId="areas-list-label" aside={mask.areas.length}>
          {mask.areas.length === 0 ? (
            <p className="empty-note">{emptyNote}</p>
          ) : (
            <ul className="area-list" aria-labelledby="areas-list-label">
              {mask.areas.map((area) => {
                const name = names.get(area.id) ?? SHAPE_NAMES[area.shape.kind]
                const include = area.mode === 'include'
                return (
                  <li key={area.id} className="area-item">
                    <span
                      className="area-mode"
                      title={include ? `Include. ${modeHints.include}` : `Exclude. ${modeHints.exclude}`}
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
        </ControlSection>
      </div>
    </Modal>
  )
}
