import { describe, expect, it, vi } from 'vitest'
import { invertEffect } from '../effects/invert'
import type { EffectDefinition } from '../effects/types'

const sourced: EffectDefinition = {
  ...invertEffect,
  id: 'sourced',
  sourceMask: {
    label: 'Slice source',
    hint: 'where slices come from',
    emptyNote: 'Slices can come from anywhere.',
    includeHint: 'Slices come from here.',
    excludeHint: 'No slices come from here.',
  },
}

vi.mock('../effects/registry', () => ({
  requireEffect: (id: string) => (id === 'sourced' ? sourced : invertEffect),
}))

const { maskText } = await import('./maskText')

describe('maskText', () => {
  it('uses the effect wording for source areas', () => {
    expect(maskText('sourced', 'sourceMask')).toEqual({
      title: 'Slice source',
      emptyNote: 'Slices can come from anywhere.',
      modeHints: { include: 'Slices come from here.', exclude: 'No slices come from here.' },
    })
  })

  it('uses the usual Areas wording for layer areas and for effects without a source', () => {
    expect(maskText('sourced', 'mask').title).toBe('Areas')
    expect(maskText('invert', 'sourceMask').title).toBe('Areas')
  })
})
