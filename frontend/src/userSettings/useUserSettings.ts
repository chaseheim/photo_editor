import { useEffect, useState } from 'react'
import { applyTheme } from './theme'
import { parseUserSettings, resolveMode, USER_SETTINGS_KEY, type ColorMode, type UserSettings } from './userSettings'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function load(): UserSettings {
  try {
    return parseUserSettings(localStorage.getItem(USER_SETTINGS_KEY))
  } catch {
    // Storage can be blocked (private mode, strict settings). Use defaults.
    return parseUserSettings(null)
  }
}

/**
 * The user's theme and accent, remembered in this browser between visits and
 * applied to the page. Also returns the mode currently shown, which follows
 * the system setting live when the theme is System.
 */
export function useUserSettings() {
  const [settings, setSettings] = useState<UserSettings>(load)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches)

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY)
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyTheme(settings, systemDark)
    try {
      localStorage.setItem(USER_SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // Not saving is harmless; the choice still applies for this visit.
    }
  }, [settings, systemDark])

  const mode: ColorMode = resolveMode(settings.theme, systemDark)
  return [settings, setSettings, mode] as const
}
