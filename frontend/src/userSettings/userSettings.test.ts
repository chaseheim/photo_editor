import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ACCENT,
  DEFAULT_USER_SETTINGS,
  parseUserSettings,
  PREVIEW_SIZE_SETTING_CHOICES,
  relativeLuminance,
  resolveMode,
  textOn,
  USER_SETTINGS_KEY,
  withAccent,
} from './userSettings'
import indexHtml from '../../index.html?raw'

describe('parseUserSettings', () => {
  it('uses defaults when nothing is saved', () => {
    expect(parseUserSettings(null)).toEqual(DEFAULT_USER_SETTINGS)
  })
  it('asks for a preview size by default, and keeps settings saved before it existed', () => {
    expect(DEFAULT_USER_SETTINGS.previewSize).toBe('ask')
    const old = JSON.stringify({ theme: 'light', accent: { light: '#112233', dark: '#ffffff' } })
    expect(parseUserSettings(old).previewSize).toBe('ask')
  })
  it('offers Ask plus every preview size in User Settings', () => {
    expect(PREVIEW_SIZE_SETTING_CHOICES.map((c) => c.value)).toEqual(['ask', 'fast', 'standard', 'detailed', 'high', 'full'])
  })
  it('defaults to System, white accent in dark mode and black in light mode', () => {
    expect(DEFAULT_USER_SETTINGS.theme).toBe('system')
    expect(DEFAULT_ACCENT).toEqual({ dark: '#ffffff', light: '#000000' })
  })
  it('keeps valid saved values', () => {
    const saved = JSON.stringify({ theme: 'dark', accent: { light: '#112233', dark: '#AABBCC' }, previewSize: 'high' })
    expect(parseUserSettings(saved)).toEqual({
      theme: 'dark',
      accent: { light: '#112233', dark: '#aabbcc' },
      previewSize: 'high',
    })
  })
  it('replaces bad values one by one', () => {
    const saved = JSON.stringify({ theme: 'purple', accent: { light: 'red', dark: '#123456' }, previewSize: 'huge' })
    expect(parseUserSettings(saved)).toEqual({
      theme: 'system',
      accent: { light: '#000000', dark: '#123456' },
      previewSize: 'ask',
    })
  })
  it('survives broken JSON and wrong shapes', () => {
    expect(parseUserSettings('{not json')).toEqual(DEFAULT_USER_SETTINGS)
    expect(parseUserSettings('42')).toEqual(DEFAULT_USER_SETTINGS)
    expect(parseUserSettings('{"accent":null}')).toEqual(DEFAULT_USER_SETTINGS)
  })
})

describe('resolveMode', () => {
  it('follows the system only when the theme is System', () => {
    expect(resolveMode('system', true)).toBe('dark')
    expect(resolveMode('system', false)).toBe('light')
    expect(resolveMode('light', true)).toBe('light')
    expect(resolveMode('dark', false)).toBe('dark')
  })
})

describe('withAccent', () => {
  it('changes only the given mode', () => {
    const next = withAccent(DEFAULT_USER_SETTINGS, 'dark', '#FF8800')
    expect(next.accent).toEqual({ light: '#000000', dark: '#ff8800' })
  })
  it('ignores invalid colors', () => {
    expect(withAccent(DEFAULT_USER_SETTINGS, 'light', 'blue')).toBe(DEFAULT_USER_SETTINGS)
  })
})

describe('text on the accent', () => {
  it('measures luminance', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1)
  })
  it('picks black on light accents and white on dark ones', () => {
    expect(textOn('#ffffff')).toBe('#000000')
    expect(textOn('#ffd400')).toBe('#000000')
    expect(textOn('#000000')).toBe('#ffffff')
    expect(textOn('#1f4fbf')).toBe('#ffffff')
  })
})

describe('index.html pre-paint script', () => {
  it('reads the same storage key as the app', () => {
    expect(indexHtml).toContain(`'${USER_SETTINGS_KEY}'`)
  })
})
