import type { SettingDef, SettingValue } from '../effects/types'
import { ControlRow, ControlSection, Slider } from './ControlSection'
import { RadioGroup } from './RadioGroup'

interface Props {
  def: SettingDef
  value: SettingValue
  onChange: (value: SettingValue) => void
  /** Unique prefix for element ids. */
  idPrefix: string
}

/** One control, chosen from the setting's kind. New effects need no UI code. */
export function SettingControl({ def, value, onChange, idPrefix }: Props) {
  const id = `${idPrefix}-${def.key}`
  switch (def.kind) {
    case 'range':
      return (
        <ControlSection
          icon={def.icon}
          label={def.label}
          htmlFor={id}
          aside={
            <output htmlFor={id}>
              {def.format ? def.format(Number(value)) : `${String(value)}${def.unit ?? ''}`}
            </output>
          }
        >
          <Slider id={id} min={def.min} max={def.max} step={def.step} value={Number(value)} onChange={onChange} />
        </ControlSection>
      )
    case 'toggle':
      return (
        <ControlRow icon={def.icon} label={def.label} htmlFor={id}>
          <label className="enable-check">
            <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
            Enable
          </label>
        </ControlRow>
      )
    case 'select':
      return (
        <ControlSection icon={def.icon} label={def.label} labelId={`${id}-label`}>
          <RadioGroup
            name={id}
            labelledBy={`${id}-label`}
            options={def.options}
            value={String(value)}
            onChange={onChange}
          />
        </ControlSection>
      )
    case 'color':
      return (
        <ControlRow icon={def.icon} label={def.label} htmlFor={id}>
          <code className="color-value">{String(value)}</code>
          <input id={id} className="color-swatch" type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} />
        </ControlRow>
      )
  }
}
