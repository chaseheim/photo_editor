import type { SettingDef, SettingValue } from '../effects/types'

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
        <div className="setting">
          <label htmlFor={id}>
            {def.label}
            <output htmlFor={id}>
              {String(value)}
              {def.unit ?? ''}
            </output>
          </label>
          <input
            id={id}
            type="range"
            min={def.min}
            max={def.max}
            step={def.step}
            value={Number(value)}
            onChange={(e) => onChange(Number(e.target.value))}
          />
        </div>
      )
    case 'toggle':
      return (
        <div className="setting setting-inline">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <label htmlFor={id}>{def.label}</label>
        </div>
      )
    case 'select':
      return (
        <div className="setting">
          <label htmlFor={id}>{def.label}</label>
          <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {def.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )
    case 'color':
      return (
        <div className="setting setting-inline">
          <input id={id} type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} />
          <label htmlFor={id}>{def.label}</label>
        </div>
      )
  }
}
