import { asciiArtEffect } from './asciiArt'
import { contrastEffect } from './contrast'
import { edgeDetectEffect } from './edgeDetect'
import { gaussianBlurEffect } from './gaussianBlur'
import { invertEffect } from './invert'
import { vintageHalftoneEffect } from './vintageHalftone'
import type { EffectDefinition } from './types'

/**
 * Every effect the app offers, in the order they appear in the UI (and stack,
 * bottom to top). To add an effect, import it here and add it to this list.
 */
export const EFFECTS: readonly EffectDefinition[] = [invertEffect, contrastEffect, gaussianBlurEffect, edgeDetectEffect, vintageHalftoneEffect, asciiArtEffect]

const byId = new Map(EFFECTS.map((e) => [e.id, e]))

export function getEffect(id: string): EffectDefinition | undefined {
  return byId.get(id)
}

export function requireEffect(id: string): EffectDefinition {
  const effect = byId.get(id)
  if (!effect) throw new Error(`Unknown effect "${id}"`)
  return effect
}
