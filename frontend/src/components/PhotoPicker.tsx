import { useRef, useState } from 'react'
import { ACCEPT_ATTRIBUTE, FORMATS_LABEL, MAX_FILE_MB } from '../image/validateFile'
import { Icon } from './Icon'

const TOOLTIP = `Choose a photo, or drop one on this button. ${FORMATS_LABEL}, up to ${MAX_FILE_MB} MB. Your photo never leaves your device.`

interface Props {
  onFile: (file: File) => void
  disabled: boolean
}

/**
 * Button that opens the file chooser and also accepts a dropped file. The
 * accepted formats and size limit are in its tooltip. The photo stays on this
 * device.
 */
export function PhotoPicker({ onFile, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  return (
    <>
      <button
        type="button"
        className={`tool-button${dragging ? ' is-dragging' : ''}`}
        title={TOOLTIP}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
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
        <Icon name="upload" />
        Upload image
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
    </>
  )
}
