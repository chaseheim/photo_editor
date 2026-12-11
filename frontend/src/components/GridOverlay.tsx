import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { containRect } from '../areas/editing'
import { cellKey } from '../effects/cells'
import { cellAt, cellBounds, type GridLayout } from '../effects/ops/grid'
import type { CellOverrides } from '../effects/types'
import type { SelectedCell } from './CellControls'

interface Props {
  layout: GridLayout
  /** The photo's width / height, to line up with the preview canvas. */
  aspect: number
  cells: CellOverrides
  selected: SelectedCell | null
  onSelect: (cell: SelectedCell | null) => void
}

/** Size of the marker on hand-picked cells, in CSS pixels. */
const MARK_PX = 4

/**
 * GridFX's grid drawn over the preview while its layer is open: thin lines,
 * a marker on hand-picked cells, and the selected cell outlined with the
 * rest dimmed. Clicking a cell selects it; clicking it again or pressing Esc
 * deselects. Only on screen, so it never reaches an export.
 */
export function GridOverlay({ layout, aspect, cells, selected, onSelect }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onSelectRef.current = onSelect
  })
  const hasSelection = selected !== null
  useEffect(() => {
    if (!hasSelection) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      onSelectRef.current(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasSelection])

  const rect = containRect(box.width, box.height, aspect)
  const sx = (x: number) => x * rect.width
  const sy = (y: number) => y * rect.height

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    const hit = cellAt(layout, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
    if (!hit) return
    e.preventDefault()
    onSelect(selected && selected.col === hit.col && selected.row === hit.row ? null : hit)
  }

  // Grid lines: inner column edges, and row edges that fall inside the photo.
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = []
  for (let c = 1; c < layout.cols; c++) lines.push({ x1: sx(c / layout.cols), y1: 0, x2: sx(c / layout.cols), y2: rect.height })
  for (let r = 1; r < layout.rows; r++) {
    const y = layout.top + r * layout.cellHeight
    if (y > 0 && y < 1) lines.push({ x1: 0, y1: sy(y), x2: rect.width, y2: sy(y) })
  }
  const marked = Object.keys(cells)
    .map((key) => key.split(',').map(Number))
    .filter(([c, r]) => c < layout.cols && r < layout.rows)
  const sel = selected ? cellBounds(layout, selected.col, selected.row) : null
  const selRect = sel && { x: sx(sel.x), y: sy(sel.y), w: sx(sel.width), h: sy(sel.height) }

  return (
    <div className="grid-overlay" ref={boxRef}>
      <svg
        className="grid-canvas"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        viewBox={`0 0 ${rect.width} ${rect.height}`}
        role="img"
        aria-label={
          selected
            ? `Grid of ${layout.cols} by ${layout.rows} cells. Column ${selected.col + 1}, row ${selected.row + 1} is selected.`
            : `Grid of ${layout.cols} by ${layout.rows} cells. Click a cell to select it.`
        }
        onPointerDown={onPointerDown}
      >
        {selRect && (
          <path
            className="grid-dim"
            fillRule="evenodd"
            d={`M0 0H${rect.width}V${rect.height}H0Z M${selRect.x} ${selRect.y}h${selRect.w}v${selRect.h}h${-selRect.w}Z`}
          />
        )}
        {(['grid-line-back', 'grid-line-front'] as const).map((cls) => (
          <g key={cls} className={cls}>
            {lines.map((l, i) => (
              <line key={i} {...l} />
            ))}
          </g>
        ))}
        {marked.map(([c, r]) => {
          const b = cellBounds(layout, c, r)
          if (b.height <= 0) return null
          return <circle key={cellKey(c, r)} className="grid-mark" cx={sx(b.x) + MARK_PX * 2} cy={sy(b.y) + MARK_PX * 2} r={MARK_PX} />
        })}
        {selRect && (
          <g className="grid-selected">
            <rect className="grid-selected-back" x={selRect.x} y={selRect.y} width={selRect.w} height={selRect.h} />
            <rect className="grid-selected-front" x={selRect.x} y={selRect.y} width={selRect.w} height={selRect.h} />
          </g>
        )}
      </svg>
    </div>
  )
}
