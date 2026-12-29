import type { Component } from 'svelte'
import {
  Activity,
  CalendarDays,
  Flag,
  FlagTriangleRight,
  MessageSquareWarning,
  GraduationCap,
  Heart,
  Gamepad2,
  Map as MapIcon,
  Palette,
  RadioTower,
  ScanEye,
  Server,
  Skull,
  Swords,
  ToggleRight,
  Users,
  Wrench,
  CalendarRange,
} from '@lucide/svelte'

/** The hub's sections, in the order they are shown. */
export const ADMIN_CATEGORIES = ['Insights', 'Moderation', 'Operations', 'Labs'] as const
export type AdminCategory = (typeof ADMIN_CATEGORIES)[number]

export type AdminTool = {
  category: AdminCategory
  href: string
  title: string
  desc: string
  icon: Component
  /** Moderators may use it too. */ moderator?: boolean
}

/** Every admin tool, shown as a card on the Admin hub (`#/admin`); within a heading the busiest comes first. */
export const ADMIN_TOOLS: AdminTool[] = [
  {
    category: 'Insights',
    href: '/admin/activity',
    title: 'Activity',
    desc: 'Signups, games per day, who is online and what is running',
    icon: Activity,
  },
  { category: 'Insights', href: '/admin/users', title: 'Users', desc: 'Search accounts and set their role', icon: Users },
  {
    category: 'Insights',
    href: '/admin/bridges',
    title: 'Bridges',
    desc: 'Every board bridge: versions, OS, detection and who is online',
    icon: RadioTower,
  },
  {
    category: 'Insights',
    href: '/admin/system',
    title: 'System',
    desc: 'Version, runtime, database and live connections',
    icon: Server,
  },
  { category: 'Insights', href: '/admin/flags', title: 'Feature flags', desc: 'Turn flags on or off at runtime', icon: ToggleRight },
  {
    category: 'Moderation',
    href: '/admin/games',
    title: 'Games',
    desc: 'Every game on the platform, to investigate and invalidate',
    icon: Gamepad2,
    moderator: true,
  },
  {
    category: 'Moderation',
    href: '/admin/chat',
    title: 'Chat reports',
    desc: 'Reported chat messages: remove them or dismiss the report',
    icon: MessageSquareWarning,
    moderator: true,
  },
  {
    category: 'Moderation',
    href: '/admin/minigolf/reports',
    title: 'Course reports',
    desc: 'Reported player courses: unpublish, remove or dismiss',
    icon: FlagTriangleRight,
    moderator: true,
  },
  {
    category: 'Moderation',
    href: '/admin/ranked',
    title: 'Ranked queue',
    desc: 'Who is searching for a ranked match, and take someone out',
    icon: Swords,
    moderator: true,
  },
  {
    category: 'Operations',
    href: '/admin/missions',
    title: 'Daily & weekly missions',
    desc: 'Schedule the daily and weekly mission sets and their XP',
    icon: CalendarDays,
  },
  {
    category: 'Operations',
    href: '/admin/minigolf/courses',
    title: 'Minigolf courses',
    desc: 'Edit and publish the official courses',
    icon: MapIcon,
  },
  {
    category: 'Operations',
    href: '/admin/cosmetics',
    title: 'Cosmetics',
    desc: 'Every reward in the game and how it unlocks',
    icon: Palette,
  },
  {
    category: 'Operations',
    href: '/admin/donations',
    title: 'Donations',
    desc: "Donations no account has yet, to hand to the donor's account",
    icon: Heart,
  },
  {
    category: 'Operations',
    href: '/admin/maintenance',
    title: 'Maintenance notice',
    desc: 'Warn every user before planned downtime',
    icon: Wrench,
  },
  {
    category: 'Operations',
    href: '/admin/seasons',
    title: 'Seasons',
    desc: 'Schedule the next season and its rewards track, or start it now',
    icon: CalendarRange,
  },
  {
    category: 'Labs',
    href: '/admin/dungeon',
    title: 'Dungeons & Darts',
    desc: 'Content, art, animations, sounds and testing for the game, on tabs',
    icon: Skull,
  },
  {
    category: 'Labs',
    href: '/admin/coach',
    title: 'Coach sandbox',
    desc: 'Throw a made-up visit and see what the coach says',
    icon: GraduationCap,
  },
  { category: 'Labs', href: '/admin/minigolf', title: 'Minigolf bench', desc: 'Try shots and physics on any hole', icon: Flag },
  {
    category: 'Labs',
    href: '/admin/dart-samples',
    title: 'Dart samples',
    desc: 'Training data for the dart detection model, and its download',
    icon: ScanEye,
  },
]

/** The tools a user sees on the hub: all of them for an admin, the moderator ones for a moderator. */
export function toolsFor(user: { isAdmin: boolean } | null | undefined): AdminTool[] {
  if (!user) return []
  return user.isAdmin ? ADMIN_TOOLS : ADMIN_TOOLS.filter(t => t.moderator)
}

/** The tools a user sees, grouped under the hub's headings; a heading with no tool for them is left out. */
export function toolGroupsFor(user: { isAdmin: boolean } | null | undefined): { category: AdminCategory; tools: AdminTool[] }[] {
  const tools = toolsFor(user)
  return ADMIN_CATEGORIES.map(category => ({ category, tools: tools.filter(t => t.category === category) })).filter(g => g.tools.length > 0)
}
