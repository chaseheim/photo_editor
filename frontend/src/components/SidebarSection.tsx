import type { ReactNode } from 'react'
import { Icon } from './Icon'

interface Props {
  id: string
  title: string
  open: boolean
  onToggle: () => void
  /** Small text after the title, such as a count. */
  badge?: ReactNode
  className?: string
  children: ReactNode
}

/** A collapsible section of the sidebar. Its body scrolls on its own. */
export function SidebarSection({ id, title, open, onToggle, badge, className, children }: Props) {
  const bodyId = `${id}-body`
  return (
    <section className={`sidebar-section${open ? ' is-open' : ''} ${className ?? ''}`} aria-labelledby={`${id}-title`}>
      <h2 className="section-title" id={`${id}-title`}>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <Icon name="chevron" />
          <span>{title}</span>
          {badge !== undefined && <span className="section-badge">{badge}</span>}
        </button>
      </h2>
      {open && (
        <div className="section-body" id={bodyId}>
          {children}
        </div>
      )}
    </section>
  )
}
