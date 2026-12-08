import { useState } from 'react'
import { ACCEPT_ATTRIBUTE, FORMATS_LABEL, MAX_FILE_MB } from '../image/validateFile'

interface Props {
  onFile: (file: File) => void
  disabled: boolean
}

/** File chooser with drag and drop. The photo stays on this device. */
export function PhotoPicker({ onFile, disabled }: Props) {
  const [dragging, setDragging] = useState(false)
  return (
    <div
      className={`photo-picker${dragging ? ' is-dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file && !disabled) onFile(file)
      }}
    >
      <label className="button">
        Choose a photo
        <input
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          disabled={disabled}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFile(file)
            e.target.value = ''
          }}
        />
      </label>
      <span className="hint">
        or drop one here. {FORMATS_LABEL}, up to {MAX_FILE_MB} MB. Your photo never leaves your device.
      </span>
    </div>
  )
}
