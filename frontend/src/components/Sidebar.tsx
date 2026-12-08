import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { clampSplit, KEYBOARD_STEP_PX, type SidebarLayout } from '../layout/split'
import { SidebarSection } from './SidebarSection'

interface Props {
  layout: SidebarLayout
  onLayoutChange: (change: Partial<SidebarLayout>) => void
  controls: ReactNode
  layers: ReactNode
  layerCount: number
  /** Header buttons for the Layers section, such as Add effect. */
  layerActions?: ReactNode
}

const DIVIDER_PX = 8

/**
 * The left column: a Controls section above a Layers section. When both are
 * open, the divider between them can be dragged (or moved with the arrow
 * keys) to share the height. Either section can be collapsed to its header.
 */
export function Sidebar({ layout, onLayoutChange, controls, layers, layerCount, layerActions }: Props) {
  const splitRef = useRef<HTMLDivElement>(null)
  const [columnPx, setColumnPx] = useState(0)
  const drag = useRef<{ startY: number; startTop: number } | null>(null)

  useEffect(() => {
    const el = splitRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setColumnPx(entry.contentRect.height))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const bothOpen = layout.controlsOpen && layout.layersOpen
  // Section headers take part of the height too; the clamp keeps room for them.
  const topPx = columnPx > 0 ? clampSplit(layout.topPx, columnPx, DIVIDER_PX) : layout.topPx
  const setTop = (px: number) => onLayoutChange({ topPx: clampSplit(px, columnPx, DIVIDER_PX) })

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, startTop: topPx }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setTop(drag.current.startTop + e.clientY - drag.current.startY)
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowUp: -KEYBOARD_STEP_PX,
      ArrowDown: KEYBOARD_STEP_PX,
      Home: -columnPx,
      End: columnPx,
    }
    const move = moves[e.key]
    if (move === undefined) return
    e.preventDefault()
    setTop(topPx + move)
  }

  const modeClass = bothOpen ? 'is-split' : layout.controlsOpen ? 'is-controls-only' : layout.layersOpen ? 'is-layers-only' : ''
  const style = { '--controls-height': `${topPx}px` } as CSSProperties

  return (
    <div className={`sidebar-split ${modeClass}`} ref={splitRef} style={style}>
      <SidebarSection
        id="controls"
        title="Controls"
        className="section-controls"
        open={layout.controlsOpen}
        onToggle={() => onLayoutChange({ controlsOpen: !layout.controlsOpen })}
      >
        {controls}
      </SidebarSection>
      {bothOpen && (
        <div
          className="sidebar-divider"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize Controls and Layers"
          aria-controls="controls-body layers-body"
          aria-valuemin={0}
          aria-valuemax={Math.round(columnPx)}
          aria-valuenow={Math.round(topPx)}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        />
      )}
      <SidebarSection
        id="layers"
        title="Layers"
        className="section-layers"
        badge={layerCount}
        actions={layerActions}
        open={layout.layersOpen}
        onToggle={() => onLayoutChange({ layersOpen: !layout.layersOpen })}
      >
        {layers}
      </SidebarSection>
    </div>
  )
}
