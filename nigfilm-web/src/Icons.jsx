// NIGFILM icon set: Lucide (https://lucide.dev, ISC licence) via lucide-react.
// Only the icons imported here end up in the bundle (tree-shaken).
// Icons use currentColor, so they follow the dark/gold and light themes.
// Size is set per place in App.css (.nf-icon rules); the default is 1.15em
// so an icon next to text matches the text height.
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  Building2,
  Check,
  Clock,
  ChevronRight,
  CirclePlay,
  Clapperboard,
  CreditCard,
  Download,
  Drama,
  Eye,
  EyeOff,
  Film,
  Flame,
  Globe,
  House,
  KeyRound,
  Landmark,
  Languages,
  LayoutGrid,
  Lock,
  LogOut,
  MonitorPlay,
  Moon,
  Pencil,
  Plus,
  Play,
  Popcorn,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Tv,
  UserRound,
  Crown,
  Video,
} from "lucide-react";

const ICONS = {
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowUp: ArrowUp,
  bank: Landmark,
  bell: Bell,
  building: Building2,
  check: Check,
  chevronRight: ChevronRight,
  clapper: Clapperboard,
  clock: Clock,
  creditCard: CreditCard,
  crown: Crown,
  download: Download,
  drama: Drama,
  eye: Eye,
  eyeOff: EyeOff,
  film: Film,
  flame: Flame,
  globe: Globe,
  grid: LayoutGrid,
  home: House,
  key: KeyRound,
  languages: Languages,
  lock: Lock,
  logout: LogOut,
  monitorPlay: MonitorPlay,
  moon: Moon,
  pencil: Pencil,
  phone: Smartphone,
  playCircle: CirclePlay,
  play: Play,
  plus: Plus,
  popcorn: Popcorn,
  receipt: Receipt,
  search: Search,
  settings: Settings,
  shield: ShieldCheck,
  sparkles: Sparkles,
  sun: Sun,
  tag: Tag,
  trash: Trash2,
  tv: Tv,
  user: UserRound,
  video: Video,
};

export function Icon({ name, size, className = "", strokeWidth = 2, title, ...rest }) {
  const Component = ICONS[name] || Film;
  return (
    <Component
      className={`nf-icon nf-icon-${name} ${className}`.trim()}
      size={size ?? "1.15em"}
      strokeWidth={strokeWidth}
      aria-hidden={title ? undefined : "true"}
      aria-label={title}
      role={title ? "img" : undefined}
      focusable="false"
      {...rest}
    />
  );
}

export default Icon;
