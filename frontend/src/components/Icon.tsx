import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Plus,
  Settings,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react'

const ICONS = {
  eye: Eye,
  eyeOff: EyeOff,
  up: ArrowUp,
  down: ArrowDown,
  close: X,
  chevron: ChevronRight,
  plus: Plus,
  upload: Upload,
  download: Download,
  settings: Settings,
} as const satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

/** Small Lucide icon. Decorative: give the surrounding button an aria-label. */
export function Icon({ name }: { name: IconName }) {
  const Glyph = ICONS[name]
  return <Glyph className={`icon icon-${name}`} size={16} strokeWidth={2} aria-hidden="true" />
}
