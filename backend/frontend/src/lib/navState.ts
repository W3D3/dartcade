import { derived, toStore, type Readable } from 'svelte/store'
import type { Component } from 'svelte'
import {
  ChartColumn,
  Clock,
  GraduationCap,
  House,
  Mail,
  MessageSquare,
  Settings,
  SquarePlus,
  ShieldCheck,
  Swords,
  Target,
  TrendingUp,
  Trophy,
} from '@lucide/svelte'
import { currentUser } from './auth'
import { flag } from './flags'
import type { NavState, NavTab } from './nav'
import { me, pendingInvites } from './lobby/sockets'
import { progress } from './progress/store'
import { chat } from './chat/store.svelte'

const matchmaking = flag('matchmaking.enabled')
const progression = flag('progression.enabled')
const home = flag('home.enabled', true)
const coach = flag('coach.enabled')
const tournaments = flag('tournaments.enabled')
const stats = flag('stats.enabled')
const create = flag('create.enabled')
const chatOn = flag('chat.friends.enabled')
const chatUnread = toStore(() => chat.unread)

/** What every nav (tab bar, rail, side nav, phone menu) shows: the features that are on and the counts for the badges. Add a nav flag here, once. */
export const navState: Readable<NavState> = derived(
  [matchmaking, progression, home, coach, tournaments, stats, create, currentUser, me, progress, chatOn, chatUnread],
  ([$matchmaking, $progression, $home, $coach, $tournaments, $stats, $create, $currentUser, $me, $progress, $chatOn, $chatUnread]) => ({
    invites: pendingInvites($me),
    ranked: $matchmaking,
    admin: $currentUser?.isModerator ?? false,
    progress: $progression ? ($progress?.challengesToClaim ?? 0) : null,
    home: $home,
    coach: $coach,
    tournaments: $tournaments,
    stats: $stats,
    create: $create,
    chats: $chatOn ? $chatUnread : null,
  }),
)

/** The icon of each nav entry, for every nav. */
export const NAV_ICONS: Record<NavTab['icon'], Component> = {
  home: House,
  play: Target,
  ranked: Swords,
  coach: GraduationCap,
  tournaments: Trophy,
  create: SquarePlus,
  progress: TrendingUp,
  stats: ChartColumn,
  history: Clock,
  settings: Settings,
  admin: ShieldCheck,
  invites: Mail,
  chats: MessageSquare,
}
