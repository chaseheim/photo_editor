import { useState } from 'react'
import {
  DEFAULT_PREVIEW_SIZE,
  formatBytes,
  formatMegapixels,
  type PreviewSizeChoice,
  type PreviewSizeId,
} from '../image/previewSizes'
import { Icon, type IconName } from './Icon'
import { Modal } from './Modal'

const OPTION_ICONS: Readonly<Record<PreviewSizeId, IconName>> = {
  fast: 'zap',
  standard: 'image',
  detailed: 'zoomIn',
  high: 'scan',
  full: 'expand',
}

interface Props {
  open: boolean
  /** `open` when a new photo is being opened, `change` for the photo already open. */
  purpose: 'open' | 'change'
  photo: { name: string; width: number; height: number }
  choices: readonly PreviewSizeChoice[]
  /** Selected when the dialog opens. */
  initial: PreviewSizeId
  onConfirm: (id: PreviewSizeId, remember: boolean) => void
  onCancel: () => void
}

/**
 * Asks how big the live preview of a photo should be. Each option shows the
 * preview size for this photo, the memory one effect layer takes, and any
 * warning. Options this browser can't draw are disabled with the reason.
 */
export function PreviewSizeDialog({ open, purpose, photo, choices, initial, onConfirm, onCancel }: Props) {
  const [selected, setSelected] = useState<PreviewSizeId>(initial)
  const [remember, setRemember] = useState(false)
  const reset = () => {
    setSelected(initial)
    setRemember(false)
  }

  return (
    <Modal open={open} onClose={onCancel} labelledBy="preview-size-title" className="preview-size-dialog" onOpen={reset}>
      <header className="menu-header">
        <h2 id="preview-size-title">How should this photo be previewed?</h2>
        <button type="button" className="icon-button" aria-label="Cancel" onClick={onCancel}>
          <Icon name="close" />
        </button>
      </header>

      <form
        className="menu-body preview-size-body"
        onSubmit={(e) => {
          e.preventDefault()
          onConfirm(selected, remember)
        }}
      >
        <p className="empty-note preview-size-photo">
          {photo.name}, {photo.width} × {photo.height} ({formatMegapixels(photo.width, photo.height)}). Exports are
          always full size; this only changes what you edit on screen.
        </p>

        <div className="preview-size-options" role="radiogroup" aria-labelledby="preview-size-title">
          {choices.map((c) => {
            const id = c.option.id
            const disabled = c.disabledReason !== null
            return (
              <label key={id} className={`size-option${disabled ? ' is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="preview-size"
                  value={id}
                  checked={selected === id}
                  disabled={disabled}
                  onChange={() => setSelected(id)}
                />
                <span className="control-header">
                  <Icon name={OPTION_ICONS[id]} />
                  <span className="control-label size-option-name">
                    {c.option.label}
                    {id === DEFAULT_PREVIEW_SIZE && <span className="size-option-tag">Default</span>}
                  </span>
                  <span className="control-aside">
                    {c.width} × {c.height} · {formatBytes(c.bytesPerLayer)} per effect
                  </span>
                </span>
                <span className="size-option-text">
                  <span className="size-option-description">{c.option.description}</span>
                  {c.warning && (
                    <span className="size-option-warning">
                      <Icon name="warning" />
                      <span>{c.warning}</span>
                    </span>
                  )}
                  {c.disabledReason && <span className="size-option-disabled">{c.disabledReason}</span>}
                </span>
              </label>
            )
          })}
        </div>

        <div className="control-section control-row">
          <label className="control-header remember-choice">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span className="control-label">Remember my choice</span>
            <span className="control-aside">You can change it in User settings</span>
          </label>
        </div>

        <div className="dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            {purpose === 'open' ? 'Open photo' : 'Apply'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
