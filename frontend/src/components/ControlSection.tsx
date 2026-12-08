import type { CSSProperties, ReactNode } from 'react'
import type { SettingIcon } from '../effects/icons'
import { SETTING_ICON_COMPONENTS } from './settingIcons'

function SectionIcon({ icon }: { icon: SettingIcon }) {
  const Glyph = SETTING_ICON_COMPONENTS[icon]
  return <Glyph className="control-icon" size={16} strokeWidth={2} aria-hidden="true" />
}

interface SectionProps {
  icon: SettingIcon
  label: string
  /** Id of the element the header label names (an input), if any. */
  htmlFor?: string
  /** Id for the header text, so a group can point aria-labelledby at it. */
  labelId?: string
  /** Shown on the right of the header, such as a slider's value. */
  aside?: ReactNode
  children: ReactNode
}

/** An outlined control section: icon and name in the header, control below. */
export function ControlSection({ icon, label, htmlFor, labelId, aside, children }: SectionProps) {
  return (
    <div className="control-section">
      <div className="control-header">
        <SectionIcon icon={icon} />
        {htmlFor ? (
          <label htmlFor={htmlFor} id={labelId} className="control-label">
            {label}
          </label>
        ) : (
          <span id={labelId} className="control-label">
            {label}
          </span>
        )}
        {aside !== undefined && <span className="control-aside">{aside}</span>}
      </div>
      <div className="control-body">{children}</div>
    </div>
  )
}

interface RowProps {
  icon: SettingIcon
  label: string
  htmlFor: string
  /** The control on the right, such as an Enable checkbox. */
  children: ReactNode
}

/** A one-row section with no body, for on/off switches and colors. */
export function ControlRow({ icon, label, htmlFor, children }: RowProps) {
  return (
    <div className="control-section control-row">
      <div className="control-header">
        <SectionIcon icon={icon} />
        <label htmlFor={htmlFor} className="control-label">
          {label}
        </label>
        <span className="control-aside">{children}</span>
      </div>
    </div>
  )
}

interface SliderProps {
  id: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
}

/** A range input styled as a bar: a gradient fill up to a grip handle. */
export function Slider({ id, min, max, step, value, onChange }: SliderProps) {
  const fill = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
  const style = { '--fill': fill } as CSSProperties
  return (
    <input
      id={id}
      className="slider"
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      style={style}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}
