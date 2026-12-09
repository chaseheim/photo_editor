import { requireEffect } from '../effects/registry'
import type { MaskTarget } from '../state/project'

/** Tooltips for Include and Exclude. */
export interface ModeHints {
  readonly include: string
  readonly exclude: string
}

/** Words for one of a layer's masks in the Areas window and the drawing toolbar. */
export interface MaskText {
  /** Window title before the layer name, such as "Areas" or "Slice source". */
  readonly title: string
  /** Shown while there are no areas. */
  readonly emptyNote: string
  readonly modeHints: ModeHints
}

const LAYER_AREAS: MaskText = {
  title: 'Areas',
  emptyNote: 'No areas yet, so the effect covers the whole photo.',
  modeHints: {
    include: 'The effect shows inside this area.',
    exclude: 'The effect is cut away inside this area.',
  },
}

/** The layer's own areas, or the source areas its effect describes. */
export function maskText(effectId: string, target: MaskTarget): MaskText {
  const source = requireEffect(effectId).sourceMask
  if (target !== 'sourceMask' || !source) return LAYER_AREAS
  return {
    title: source.label,
    emptyNote: source.emptyNote,
    modeHints: { include: source.includeHint, exclude: source.excludeHint },
  }
}
