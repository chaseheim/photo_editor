interface Option<T extends string> {
  readonly value: T
  readonly label: string
  /** Longer explanation, shown as a tooltip. */
  readonly hint?: string
}

interface Props<T extends string> {
  /** Shared name for the radio inputs; must be unique on the page. */
  name: string
  /** Accessible name for the group: give a label, or the id of a visible heading. */
  label?: string
  labelledBy?: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
}

/**
 * A grid of buttons that act as one choice. They are real radio inputs, so
 * arrow keys and screen readers work; the chosen one looks pressed in.
 */
export function RadioGroup<T extends string>({ name, label, labelledBy, options, value, onChange }: Props<T>) {
  return (
    <div className="radio-group" role="radiogroup" aria-label={label} aria-labelledby={labelledBy}>
      {options.map((o) => (
        <label key={o.value} className="radio-button" title={o.hint}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  )
}
