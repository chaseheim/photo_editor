import {
  ArrowDown,
  ArrowUp,
  Check,
  Circle,
  LassoSelect,
  Minus,
  MousePointerClick,
  Pencil,
  Pipette,
  Square,
  SquareDashed,
  Trash2,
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
  areas: SquareDashed,
  source: Pipette,
  box: Square,
  ellipse: Circle,
  freeform: LassoSelect,
  minus: Minus,
  edit: Pencil,
  trash: Trash2,
  check: Check,
  pointer: MousePointerClick,
} as const satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

/** Small Lucide icon. Decorative: give the surrounding button an aria-label. */
export function Icon({ name }: { name: IconName }) {
  const Glyph = ICONS[name]
  return <Glyph className={`icon icon-${name}`} size={16} strokeWidth={2} aria-hidden="true" />
}
