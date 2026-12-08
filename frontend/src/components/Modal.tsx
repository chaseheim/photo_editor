import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  open: boolean
  onClose: () => void
  /** Id of the heading that names the dialog. */
  labelledBy: string
  className: string
  /** Runs each time the dialog opens, e.g. to reset scroll position. */
  onOpen?: () => void
  children: ReactNode
}

/**
 * A modal window built on <dialog>: focus is trapped, Escape closes it, and a
 * click on the backdrop closes it too. Shared by the Add effect and User
 * Settings windows.
 */
export function Modal({ open, onClose, labelledBy, className, onOpen, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const onOpenRef = useRef(onOpen)
  useEffect(() => {
    onOpenRef.current = onOpen
  })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      onOpenRef.current?.()
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className={`modal ${className}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="menu-frame">{children}</div>
    </dialog>
  )
}
