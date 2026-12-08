import { useEffect, useMemo, useRef, useState } from 'react'
import { groupByCategory, matchesSearch } from '../effects/categories'
import type { EffectDefinition } from '../effects/types'
import { Icon } from './Icon'

interface Props {
  open: boolean
  effects: readonly EffectDefinition[]
  isAdded: (effectId: string) => boolean
  onAdd: (effectId: string) => void
  onClose: () => void
}

/**
 * Card grid of every effect, grouped by each effect's own category. Opens as a
 * modal over the viewer; picking a card adds that effect as a layer.
 */
export function AddEffectMenu({ open, effects, isAdded, onAdd, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      bodyRef.current?.scrollTo({ top: 0 })
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const categories = useMemo(
    () => groupByCategory(effects.filter((e) => matchesSearch(e, query))),
    [effects, query],
  )

  const close = () => {
    setQuery('')
    onClose()
  }

  const jumpTo = (key: string) =>
    document.getElementById(`add-effect-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <dialog
      ref={dialogRef}
      className="add-effect-menu"
      aria-labelledby="add-effect-title"
      onClose={close}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="menu-frame">
        <header className="menu-header">
          <h2 id="add-effect-title">Add effect</h2>
          <input
            type="search"
            className="menu-search"
            placeholder="Search effects"
            aria-label="Search effects"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </header>

        {categories.length > 1 && (
          <nav className="category-chips" aria-label="Effect categories">
            {categories.map((c) => (
              <button key={c.key} type="button" className="chip" onClick={() => jumpTo(c.key)}>
                {c.name}
              </button>
            ))}
          </nav>
        )}

        <div className="menu-body" ref={bodyRef}>
          {categories.length === 0 && <p className="empty-note">No effects match “{query.trim()}”.</p>}
          {categories.map((c) => (
            <section key={c.key} id={`add-effect-${c.key}`} className="effect-category" aria-labelledby={`add-effect-${c.key}-title`}>
              <h3 id={`add-effect-${c.key}-title`}>{c.name}</h3>
              <div className="effect-cards">
                {c.effects.map((effect) => {
                  const added = isAdded(effect.id)
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      className="effect-card"
                      disabled={added}
                      onClick={() => onAdd(effect.id)}
                    >
                      {/* Reserved for a static sample image of the effect (coming in a later commit). */}
                      <span className="effect-sample" aria-hidden="true">
                        <span>{effect.name.charAt(0)}</span>
                      </span>
                      <span className="effect-card-text">
                        <span className="effect-card-name">
                          {effect.name}
                          {added && <span className="badge">Added</span>}
                        </span>
                        <span className="effect-card-description">{effect.description}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  )
}
