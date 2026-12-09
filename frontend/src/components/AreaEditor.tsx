import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import {
  containRect,
  clampPoint,
  dragBounds,
  finishFreeform,
  HANDLES,
  handlePosition,
  moveShape,
  resizeShape,
  squareRatio,
  type Handle,
  type ScreenRect,
} from '../areas/editing'
import {
  isShapeUsable,
  newAreaId,
  SHAPE_NAMES,
  shapeBounds,
  shapeInBounds,
  type Area,
  type AreaMode,
  type AreaShape,
  type AreaShapeKind,
  type Point,
} from '../areas/geometry'
import type { MaskTarget } from '../state/project'
import { Icon } from './Icon'
import type { ModeHints } from './maskText'
import { RadioGroup } from './RadioGroup'

/**
 * What the user is doing on the photo: drawing a new area, or adjusting one
 * (just drawn, or an existing one being moved or resized) before confirming.
 */
export type AreaSession =
  | {
      readonly phase: 'draw'
      readonly effectId: string
      readonly target: MaskTarget
      readonly kind: AreaShapeKind
      readonly mode: AreaMode
    }
  | {
      readonly phase: 'adjust'
      readonly effectId: string
      readonly target: MaskTarget
      readonly area: Area
      readonly isNew: boolean
    }

const DRAW_HINTS: Readonly<Record<AreaShapeKind, string>> = {
  box: 'Drag on the photo to draw a box. Hold Shift for a square. Esc cancels.',
  ellipse: 'Drag on the photo to draw an oval. Hold Shift for a circle. Esc cancels.',
  freeform: 'Drag on the photo to draw an outline. It closes when you let go. Esc cancels.',
}

/** Handle size on screen, in CSS pixels. */
const HANDLE_PX = 10
/** Room kept below a shape for the toolbar before it moves above instead. */
const TOOLBAR_ROOM_PX = 64

interface Props {
  session: AreaSession
  /** The photo's width / height, to line up with the preview canvas. */
  aspect: number
  /** The layer's other areas, outlined for reference. */
  others: readonly Area[]
  /** What Include and Exclude mean for the mask being edited. */
  modeHints: ModeHints
  onChange: (session: AreaSession) => void
  onConfirm: () => void
  /**
   * Delete a new area, or cancel changes to an existing one. Also called when
   * the user clicks anywhere outside the photo and the area's toolbar.
   */
  onDiscard: () => void
}

/** A drag in progress. Positions are photo fractions. */
type Drag =
  | { kind: 'draw-box'; anchor: Point; shape: AreaShape | null }
  | { kind: 'draw-free'; points: Point[] }
  | { kind: 'move'; start: Point; shape: AreaShape }
  | { kind: 'resize'; start: Point; shape: AreaShape; handle: Handle }

function ShapeOutline({ shape, rect, className }: { shape: AreaShape; rect: ScreenRect; className: string }) {
  const sx = (x: number) => x * rect.width
  const sy = (y: number) => y * rect.height
  const parts = ['area-outline-back', 'area-outline-front']
  return (
    <g className={className}>
      {parts.map((part) => {
        if (shape.kind === 'box') {
          return (
            <rect
              key={part}
              className={part}
              x={sx(shape.x)}
              y={sy(shape.y)}
              width={sx(shape.width)}
              height={sy(shape.height)}
            />
          )
        }
        if (shape.kind === 'ellipse') {
          return (
            <ellipse key={part} className={part} cx={sx(shape.cx)} cy={sy(shape.cy)} rx={sx(shape.rx)} ry={sy(shape.ry)} />
          )
        }
        return <polygon key={part} className={part} points={shape.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} />
      })}
    </g>
  )
}

/**
 * Drawing and editing areas on top of the preview. Lines up with the photo
 * as the preview canvas draws it (scaled to fit), and works in photo
 * fractions so areas land in the same place at every size.
 */
export function AreaEditor({ session, aspect, others, modeHints, onChange, onConfirm, onDiscard }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const drag = useRef<Drag | null>(null)
  /** The shape being drawn, before it becomes an area. */
  const [sketch, setSketch] = useState<AreaShape | null>(null)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Enter confirms, Escape backs out.
  const keys = useRef({ onConfirm, onDiscard, session })
  useEffect(() => {
    keys.current = { onConfirm, onDiscard, session }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        drag.current = null
        keys.current.onDiscard()
      } else if (e.key === 'Enter' && keys.current.session.phase === 'adjust') {
        // Leave Enter alone on buttons, where it already clicks them.
        if (e.target instanceof HTMLButtonElement) return
        e.preventDefault()
        keys.current.onConfirm()
      }
    }
    // A click on anything else (the sidebar, a menu, another button) drops an
    // unconfirmed area, and the click still does what it was meant to.
    const onOutside = (e: PointerEvent) => {
      const root = boxRef.current
      if (root && e.target instanceof Node && !root.contains(e.target)) {
        drag.current = null
        keys.current.onDiscard()
      }
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onOutside, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onOutside, true)
    }
  }, [])

  const rect = containRect(box.width, box.height, aspect)
  /** Shift keeps boxes square and circles round, and freeforms in proportion. */
  const ratioFor = (shape: AreaShape): number => {
    if (shape.kind !== 'freeform') return squareRatio(aspect)
    const b = shapeBounds(shape)
    return b.height > 0 && b.width > 0 ? b.width / b.height : 1
  }

  const pointAt = (e: ReactPointerEvent): Point => {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r || r.width === 0 || r.height === 0) return { x: 0, y: 0 }
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const p = pointAt(e)
    if (session.phase === 'draw') {
      const start = clampPoint(p)
      drag.current = session.kind === 'freeform' ? { kind: 'draw-free', points: [start] } : { kind: 'draw-box', anchor: start, shape: null }
    } else {
      const target = e.target as Element
      const handle = target.getAttribute('data-handle') as Handle | null
      if (handle) drag.current = { kind: 'resize', start: p, shape: session.area.shape, handle }
      else if (target.closest('[data-role="current"]')) drag.current = { kind: 'move', start: p, shape: session.area.shape }
      else return
    }
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const p = pointAt(e)
    if (d.kind === 'draw-box' && session.phase === 'draw') {
      const ratio = e.shiftKey ? squareRatio(aspect) : null
      d.shape = shapeInBounds(session.kind === 'ellipse' ? 'ellipse' : 'box', dragBounds(d.anchor, clampPoint(p), ratio))
      setSketch(d.shape)
    } else if (d.kind === 'draw-free') {
      d.points.push(clampPoint(p))
      setSketch({ kind: 'freeform', points: [...d.points] })
    } else if (session.phase === 'adjust' && (d.kind === 'move' || d.kind === 'resize')) {
      const dx = p.x - d.start.x
      const dy = p.y - d.start.y
      const shape =
        d.kind === 'move' ? moveShape(d.shape, dx, dy) : resizeShape(d.shape, d.handle, dx, dy, e.shiftKey ? ratioFor(d.shape) : null)
      onChange({ ...session, area: { ...session.area, shape } })
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!d || session.phase !== 'draw') return
    const shape =
      d.kind === 'draw-free'
        ? finishFreeform(d.points, 0.75 / Math.max(1, rect.width, rect.height))
        : d.kind === 'draw-box'
          ? d.shape
          : null
    setSketch(null)
    // A click without a drag draws nothing; keep waiting for a drag.
    if (!shape || !isShapeUsable(shape)) return
    onChange({
      phase: 'adjust',
      effectId: session.effectId,
      target: session.target,
      isNew: true,
      area: { id: newAreaId(), mode: session.mode, shape },
    })
  }

  const current = session.phase === 'adjust' ? session.area.shape : sketch
  const mode = session.phase === 'adjust' ? session.area.mode : session.mode
  const bounds = session.phase === 'adjust' ? shapeBounds(session.area.shape) : null

  // Toolbar under the shape, or above it when there's no room below.
  let toolbarStyle: CSSProperties | undefined
  if (bounds) {
    const centerX = rect.left + (bounds.x + bounds.width / 2) * rect.width
    const below = rect.top + (bounds.y + bounds.height) * rect.height + 10
    const above = rect.top + bounds.y * rect.height - 10
    const fitsBelow = below + TOOLBAR_ROOM_PX <= box.height
    toolbarStyle = {
      left: `${Math.min(Math.max(centerX, 160), Math.max(160, box.width - 160))}px`,
      top: `${fitsBelow ? below : Math.max(TOOLBAR_ROOM_PX, above)}px`,
      transform: `translate(-50%, ${fitsBelow ? '0' : '-100%'})`,
    }
  }

  return (
    <div className="area-editor" ref={boxRef}>
      <svg
        ref={svgRef}
        className={`area-canvas is-${session.phase}`}
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        viewBox={`0 0 ${rect.width} ${rect.height}`}
        role="application"
        aria-label={session.phase === 'draw' ? `Draw a ${SHAPE_NAMES[session.kind].toLowerCase()} area` : 'Adjust the area'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {others.map((a) => (
          <ShapeOutline key={a.id} shape={a.shape} rect={rect} className={`area-shape is-other is-${a.mode}`} />
        ))}
        {current && (
          <g data-role="current">
            <ShapeOutline shape={current} rect={rect} className={`area-shape is-current is-${mode}`} />
          </g>
        )}
        {bounds && (
          <g className="area-handles">
            {current?.kind === 'freeform' && (
              <rect
                className="area-bounds"
                x={bounds.x * rect.width}
                y={bounds.y * rect.height}
                width={bounds.width * rect.width}
                height={bounds.height * rect.height}
              />
            )}
            {HANDLES.map((h) => {
              const pos = handlePosition(h)
              return (
                <rect
                  key={h}
                  data-handle={h}
                  className={`area-handle handle-${h}`}
                  x={(bounds.x + pos.x * bounds.width) * rect.width - HANDLE_PX / 2}
                  y={(bounds.y + pos.y * bounds.height) * rect.height - HANDLE_PX / 2}
                  width={HANDLE_PX}
                  height={HANDLE_PX}
                />
              )
            })}
          </g>
        )}
      </svg>

      {session.phase === 'draw' && (
        <p className="area-hint" role="status">
          {DRAW_HINTS[session.kind]}
        </p>
      )}

      {session.phase === 'adjust' && (
        <div className="area-toolbar" style={toolbarStyle} role="toolbar" aria-label="Area">
          <RadioGroup<AreaMode>
            name="area-editor-mode"
            label="Include or exclude"
            options={[
              { value: 'include', label: 'Include', hint: modeHints.include },
              { value: 'exclude', label: 'Exclude', hint: modeHints.exclude },
            ]}
            value={session.area.mode}
            onChange={(m) => onChange({ ...session, area: { ...session.area, mode: m } })}
          />
          <button type="button" className="tool-button" onClick={onConfirm}>
            <Icon name="check" />
            Confirm
          </button>
          <button type="button" className="tool-button" onClick={onDiscard}>
            <Icon name={session.isNew ? 'trash' : 'close'} />
            {session.isNew ? 'Delete' : 'Cancel'}
          </button>
        </div>
      )}
    </div>
  )
}
