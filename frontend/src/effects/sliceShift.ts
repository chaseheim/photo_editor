import {
  maskRowWeights,
  planSlices,
  renderSlices,
  transposeMask,
  transposePixels,
  type SliceDirection,
  type SliceMode,
} from './ops/slices'
import type { EffectDefinition } from './types'

export const sliceShiftEffect: EffectDefinition = {
  id: 'slice-shift',
  name: 'Slice Shift',
  description:
    'Cuts thin strips out of the photo and moves each one sideways by its own amount. Use Slice source to choose where strips come from.',
  category: 'glitch',
  sourceMask: {
    label: 'Slice source',
    hint: 'choose where strips are taken from',
    emptyNote: 'No areas yet, so strips can come from anywhere in the photo.',
    includeHint: 'Strips are taken from inside this area.',
    excludeHint: 'No strips are taken from inside this area.',
  },
  settings: [
    { kind: 'range', key: 'count', label: 'Slice count', icon: 'rows-3', min: 1, max: 300, step: 1, default: 40 },
    {
      kind: 'range',
      key: 'thickness',
      label: 'Thickness',
      icon: 'unfold-vertical',
      min: 1,
      max: 200,
      step: 1,
      default: 12,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'range', key: 'variation', label: 'Thickness variation', icon: 'waves', min: 0, max: 100, step: 1, default: 60, unit: '%' },
    {
      kind: 'select',
      key: 'orientation',
      label: 'Orientation',
      icon: 'scan-line',
      default: 'horizontal',
      options: [
        { value: 'horizontal', label: 'Horizontal', hint: 'Strips run across the photo and move left or right.' },
        { value: 'vertical', label: 'Vertical', hint: 'Strips run down the photo and move up or down.' },
      ],
    },
    {
      kind: 'select',
      key: 'direction',
      label: 'Direction',
      icon: 'arrow-left-right',
      default: 'forward',
      options: [
        { value: 'forward', label: 'Forward', hint: 'Right for horizontal strips, down for vertical ones.' },
        { value: 'back', label: 'Back', hint: 'Left for horizontal strips, up for vertical ones.' },
        { value: 'both', label: 'Both', hint: 'Each strip picks a way at random.' },
      ],
    },
    {
      kind: 'range',
      key: 'minOffset',
      label: 'Min offset',
      icon: 'chevron-right',
      min: 0,
      max: 2000,
      step: 1,
      default: 20,
      unit: 'px',
      scalesWithImage: true,
    },
    {
      kind: 'range',
      key: 'maxOffset',
      label: 'Max offset',
      icon: 'chevrons-right',
      min: 0,
      max: 2000,
      step: 1,
      default: 300,
      unit: 'px',
      scalesWithImage: true,
    },
    {
      kind: 'select',
      key: 'mode',
      label: 'Mode',
      icon: 'wind',
      default: 'shift',
      options: [
        { value: 'shift', label: 'Shift', hint: 'Each strip is moved by its offset.' },
        { value: 'smear', label: 'Smear', hint: 'Each strip is dragged out into a streak as long as its offset.' },
      ],
    },
    {
      kind: 'range',
      key: 'trailFade',
      label: 'Trail fade',
      icon: 'feather',
      min: 0,
      max: 100,
      step: 1,
      default: 50,
      unit: '%',
      visibleWhen: { key: 'mode', equals: 'smear' },
    },
    { kind: 'range', key: 'clustering', label: 'Clustering', icon: 'group', min: 0, max: 100, step: 1, default: 30, unit: '%' },
    {
      kind: 'range',
      key: 'channelSplit',
      label: 'Channel split',
      icon: 'palette',
      min: 0,
      max: 100,
      step: 0.5,
      default: 0,
      unit: 'px',
      scalesWithImage: true,
    },
    { kind: 'range', key: 'seed', label: 'Seed', icon: 'dices', min: 0, max: 999, step: 1, default: 1 },
  ],
  render(input, settings, ctx) {
    const vertical = settings.orientation === 'vertical'
    // Vertical strips are horizontal strips of the photo flipped across its diagonal.
    const photo = vertical ? transposePixels(input) : input
    const mask = ctx.sourceMask && vertical ? transposeMask(ctx.sourceMask, input.width, input.height) : ctx.sourceMask
    const slices = planSlices({
      count: Number(settings.count),
      thickness: Number(settings.thickness),
      variation: Number(settings.variation) / 100,
      minOffset: Number(settings.minOffset),
      maxOffset: Number(settings.maxOffset),
      direction: String(settings.direction) as SliceDirection,
      clustering: Number(settings.clustering) / 100,
      channelSplit: Number(settings.channelSplit),
      seed: Number(settings.seed),
      rowWeights: maskRowWeights(mask, photo.width, photo.height),
    })
    const out = renderSlices(photo, mask, slices, {
      mode: String(settings.mode) as SliceMode,
      trailFade: Number(settings.trailFade) / 100,
      scale: ctx.scale,
    })
    return vertical ? transposePixels(out) : out
  },
}
