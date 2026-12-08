import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

interface Props {
  /** Current column width in pixels. */
  widthPx: number
  minPx: number
  maxPx: number
  onResize: (widthPx: number) => void
}

const KEYBOARD_STEP_PX = 24

/** Vertical bar between the left column and the viewer. Drag or use arrow keys. */
export function ColumnResizer({ widthPx, minPx, maxPx, onResize }: Props) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startWidth: widthPx }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onResize(drag.current.startWidth + e.clientX - drag.current.startX)
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next: Record<string, number> = {
      ArrowLeft: widthPx - KEYBOARD_STEP_PX,
      ArrowRight: widthPx + KEYBOARD_STEP_PX,
      Home: minPx,
      End: maxPx,
    }
    if (next[e.key] === undefined) return
    e.preventDefault()
    onResize(next[e.key])
  }

  return (
    <div
      className="column-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the controls column"
      aria-valuemin={minPx}
      aria-valuemax={maxPx}
      aria-valuenow={widthPx}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    />
  )
}
