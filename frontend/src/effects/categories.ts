import type { EffectDefinition } from './types'

/** One section of the Add effect menu. */
export interface EffectCategory {
  /** Normalised category, for React keys and element ids. */
  readonly key: string
  /** Header text: the first effect's spelling of the category, title-cased. */
  readonly name: string
  /** Sorted by name. */
  readonly effects: readonly EffectDefinition[]
}

/** Category names match ignoring case and surrounding spaces. */
export function categoryKey(category: string): string {
  return category.trim().toLowerCase().replace(/\s+/g, '-')
}

/**
 * Header text for a category: each word starts with a capital letter, the
 * rest is kept as written, so "stylistic" shows as "Stylistic" and "RGB fx"
 * as "RGB Fx".
 */
export function categoryTitle(category: string): string {
  return category
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/**
 * Group effects into menu sections from their own `category` field, so a new
 * category needs no change anywhere else. Sections are sorted by name.
 */
export function groupByCategory(effects: readonly EffectDefinition[]): EffectCategory[] {
  const groups = new Map<string, { name: string; effects: EffectDefinition[] }>()
  for (const effect of effects) {
    const key = categoryKey(effect.category)
    const group = groups.get(key)
    if (group) group.effects.push(effect)
    else groups.set(key, { name: categoryTitle(effect.category), effects: [effect] })
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, name: g.name, effects: [...g.effects].sort(byName) }))
    .sort(byName)
}

/** Case-insensitive match on an effect's name, description or category. */
export function matchesSearch(effect: EffectDefinition, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (q === '') return true
  return [effect.name, effect.description, effect.category].some((text) => text.toLowerCase().includes(q))
}
