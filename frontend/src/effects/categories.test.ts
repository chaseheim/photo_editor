import { describe, expect, it } from 'vitest'
import { categoryKey, categoryTitle, groupByCategory, matchesSearch } from './categories'
import { invertEffect } from './invert'
import type { EffectDefinition } from './types'

const fx = (id: string, name: string, category: string): EffectDefinition => ({
  ...invertEffect,
  id,
  name,
  category,
  description: `${name} description`,
})

describe('groupByCategory', () => {
  it('builds sections from the effects themselves, sorted by name', () => {
    const groups = groupByCategory([
      fx('rgb-shift', 'RGB Shift', 'Stylistic'),
      fx('box-blur', 'Box Blur', 'Blur'),
      fx('glitch', 'Glitch', 'Stylistic'),
      fx('gaussian', 'Gaussian Blur', 'Blur'),
    ])
    expect(groups.map((g) => g.name)).toEqual(['Blur', 'Stylistic'])
    expect(groups[0].effects.map((e) => e.id)).toEqual(['box-blur', 'gaussian'])
    expect(groups[1].effects.map((e) => e.id)).toEqual(['glitch', 'rgb-shift'])
  })

  it('merges categories that differ only in case or spaces', () => {
    const groups = groupByCategory([fx('a', 'A', 'Color'), fx('b', 'B', ' color ')])
    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBe('Color')
    expect(groups[0].key).toBe('color')
  })

  it('title-cases headers for categories written in lowercase', () => {
    const groups = groupByCategory([fx('a', 'A', 'stylistic'), fx('b', 'B', 'light')])
    expect(groups.map((g) => g.name)).toEqual(['Light', 'Stylistic'])
  })

  it('makes keys safe for element ids', () => {
    expect(categoryKey(' Edge  Detection ')).toBe('edge-detection')
  })

  it('returns nothing for no effects', () => {
    expect(groupByCategory([])).toEqual([])
  })
})

describe('categoryTitle', () => {
  it('capitalises each word and keeps the rest as written', () => {
    expect(categoryTitle('  edge   detection ')).toBe('Edge Detection')
    expect(categoryTitle('RGB fx')).toBe('RGB Fx')
  })
})

describe('matchesSearch', () => {
  const effect = fx('glitch', 'Glitch', 'Stylistic')
  it('matches name, description and category, ignoring case', () => {
    expect(matchesSearch(effect, 'GLI')).toBe(true)
    expect(matchesSearch(effect, 'description')).toBe(true)
    expect(matchesSearch(effect, 'styl')).toBe(true)
    expect(matchesSearch(effect, 'blur')).toBe(false)
  })
  it('matches everything for an empty query', () => {
    expect(matchesSearch(effect, '  ')).toBe(true)
  })
})
