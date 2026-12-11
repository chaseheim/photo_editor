import { asciiArtEffect } from './asciiArt'
import { chromaShiftEffect } from './chromaShift'
import { chromaticAberrationEffect } from './chromaticAberration'
import { contrastEffect } from './contrast'
import { edgeDetectEffect } from './edgeDetect'
import { gaussianBlurEffect } from './gaussianBlur'
import { createGridFxEffect } from './gridFx'
import { invertEffect } from './invert'
import { sliceShiftEffect } from './sliceShift'
import { vintageHalftoneEffect } from './vintageHalftone'
import type { EffectDefinition } from './types'

/**
 * Every effect the app offers, in the order they appear in the UI (and stack,
 * bottom to top). To add an effect, import it here and add it to this list.
 */
export const EFFECTS: readonly EffectDefinition[] = [invertEffect, contrastEffect, gaussianBlurEffect, edgeDetectEffect, vintageHalftoneEffect, asciiArtEffect, chromaShiftEffect, sliceShiftEffect, createGridFxEffect(cellEffects), chromaticAberrationEffect]

const byId = new Map(EFFECTS.map((e) => [e.id, e]))

/**
 * Effects GridFX can put in a cell: every effect except those that work on a
 * grid themselves or opt out. Read when GridFX renders, so new effects join
 * in automatically.
 */
export function cellEffects(): readonly EffectDefinition[] {
  return EFFECTS.filter((e) => !e.usesCells && !e.excludeFromGrid)
}

/** An effect that can go in a GridFX cell, by id. */
export function getCellEffect(id: string): EffectDefinition | undefined {
  const effect = byId.get(id)
  return effect && !effect.usesCells && !effect.excludeFromGrid ? effect : undefined
}

export function getEffect(id: string): EffectDefinition | undefined {
  return byId.get(id)
}

export function requireEffect(id: string): EffectDefinition {
  const effect = byId.get(id)
  if (!effect) throw new Error(`Unknown effect "${id}"`)
  return effect
}
