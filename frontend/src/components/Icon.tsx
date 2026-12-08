import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Image,
  LoaderCircle,
  Expand,
  Plus,
  Scan,
  Settings,
  TriangleAlert,
  Upload,
  X,
  Zap,
  ZoomIn,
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
  warning: TriangleAlert,
  loader: LoaderCircle,
  zap: Zap,
  image: Image,
  zoomIn: ZoomIn,
  scan: Scan,
  expand: Expand,
} as const satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

/** Small Lucide icon. Decorative: give the surrounding button an aria-label. */
export function Icon({ name }: { name: IconName }) {
  const Glyph = ICONS[name]
  return <Glyph className={`icon icon-${name}`} size={16} strokeWidth={2} aria-hidden="true" />
}
