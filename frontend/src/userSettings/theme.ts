import { resolveMode, textOn, type UserSettings } from './userSettings'

/** Apply the theme to the page: data-theme on <html>, plus the accent variables. */
export function applyTheme(settings: UserSettings, systemPrefersDark: boolean, root: HTMLElement = document.documentElement): void {
  const mode = resolveMode(settings.theme, systemPrefersDark)
  const accent = settings.accent[mode]
  root.dataset.theme = mode
  root.style.setProperty('--accent', accent)
  root.style.setProperty('--on-accent', textOn(accent))
}
