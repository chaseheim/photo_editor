import {
  DEFAULT_ACCENT,
  THEME_CHOICES,
  withAccent,
  type ColorMode,
  type ThemeChoice,
  type UserSettings,
} from '../userSettings/userSettings'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { RadioGroup } from './RadioGroup'

interface Props {
  open: boolean
  onClose: () => void
  settings: UserSettings
  onChange: (settings: UserSettings) => void
  /** The mode shown right now; the accent picker edits this mode's accent. */
  mode: ColorMode
}

/** User Settings window: theme (System, Light, Dark) and the accent color. */
export function UserSettingsMenu({ open, onClose, settings, onChange, mode }: Props) {
  const accent = settings.accent[mode]
  const isDefaultAccent = accent === DEFAULT_ACCENT[mode]

  return (
    <Modal open={open} onClose={onClose} labelledBy="user-settings-title" className="user-settings-menu">
      <header className="menu-header">
        <h2 id="user-settings-title">User settings</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="menu-body user-settings-body">
        <section className="user-setting" aria-labelledby="user-setting-theme">
          <h3 id="user-setting-theme">Theme</h3>
          <RadioGroup<ThemeChoice>
            name="user-setting-theme"
            labelledBy="user-setting-theme"
            options={THEME_CHOICES}
            value={settings.theme}
            onChange={(theme) => onChange({ ...settings, theme })}
          />
        </section>

        <section className="user-setting" aria-labelledby="user-setting-accent">
          <h3 id="user-setting-accent">Accent color</h3>
          <p className="empty-note">
            Used for highlights such as slider fills and focus rings. Each mode keeps its own accent; this changes the{' '}
            {mode} mode accent.
          </p>
          <div className="accent-row">
            <input
              id="user-setting-accent-color"
              type="color"
              value={accent}
              aria-label={`Accent color for ${mode} mode`}
              onChange={(e) => onChange(withAccent(settings, mode, e.target.value))}
            />
            <code className="accent-value">{accent}</code>
            <button
              type="button"
              disabled={isDefaultAccent}
              onClick={() => onChange(withAccent(settings, mode, DEFAULT_ACCENT[mode]))}
            >
              Reset to default
            </button>
          </div>
        </section>
      </div>
    </Modal>
  )
}
