// Every in-app link is built here, so a link is spelled once. `__tests__/routes.test.ts` checks each
// builder against the router table in App.svelte; add a builder there too. Each builder returns the
// hash href ("#/stats/history/abc"); `query` is an already-encoded query string without its "?".
import type { MissionFilter } from './missions/view.js'
import type { Tab } from './progress/customise.js'
import type { SettingsSection } from './settings/sections.js'
import type { TournamentsTab } from './tournaments/tabs.js'
import type { StatsMode } from '$shared/statsModes'

const at = (path: string, query?: string): string => `#${path}${query ? `?${query}` : ''}`

export const hrefs = {
  home: () => at('/'),
  /** The Play page; `mode`: straight to that game's setup (`#/play/minigolf`). */
  play: (query?: string, mode?: string) => at(mode ? `/play/${mode}` : '/play', query),
  missions: (filter?: MissionFilter) => at(filter && filter !== 'all' ? `/play/missions/${filter}` : '/play/missions'),
  /** The mission builder; `from`: a copy of that mission. */
  missionNew: (from?: string) => at('/play/missions/new', from ? `from=${encodeURIComponent(from)}` : undefined),
  missionEdit: (id: string) => at(`/play/missions/${id}/edit`),
  session: (id: string) => at(`/session/${id}`),
  watch: (id: string) => at(`/watch/${id}`),
  login: (query?: string) => at('/login', query),
  register: () => at('/register'),
  verify: (query?: string) => at('/verify', query),
  forgot: () => at('/forgot'),
  reset: () => at('/reset'),
  /** The Terms, Privacy Policy and Imprint pages. */
  legal: (page: 'terms' | 'privacy' | 'imprint') => at(`/${page}`),
  /** Stats' History tab, or a finished game's details page under it (opened on one leg). */
  history: (id?: string, leg?: number) => at(id ? `/stats/history/${id}` : '/stats/history', leg === undefined ? undefined : `leg=${leg}`),
  /** Stats' Overview: X01's page, or another mode's (`/stats/cricket`). */
  stats: (mode: StatsMode = 'x01', query?: string) => at(mode === 'x01' ? '/stats' : `/stats/${mode}`, query),
  coach: (query?: string) => at('/coach', query),
  coachChecks: () => at('/coach/checks'),
  coachLeg: (gameId: string, leg: string | number) => at(`/coach/leg/${gameId}/${leg}`),
  lobby: (query?: string) => at('/lobby', query),
  join: (code?: string, query?: string) => at(code ? `/join/${code}` : '/join', query),
  invites: () => at('/invites'),
  settings: (section?: SettingsSection, query?: string, mode?: string) =>
    at(section ? `/settings/${section}${mode ? `/${mode}` : ''}` : '/settings', query),
  voicePack: (id: string) => at(`/voice-packs/${id}`),
  friends: () => at('/friends'),
  /** Support Dartcade: the donation links (only when a SUPPORT_*_URL provider is set, SUPPORT_PROVIDERS). */
  support: () => at('/support'),
  /** The Chats page, with this chat open. */
  chat: (id?: string) => at(id ? `/chat/${id}` : '/chat'),
  /** Play's Ranked tab: the queue, your ratings and recent ranked games. */
  ranked: () => at('/play/ranked'),
  tournaments: (tab?: TournamentsTab) => at(tab ? `/tournaments/${tab}` : '/tournaments'),
  /** An invite link's landing: Browse with that tournament's Details open. */
  tournamentJoin: (code: string) => at(`/tournaments/join/${code}`),
  tournamentNew: () => at('/tournaments/new'),
  /** A tournament's live page: its bracket, players and rules; `code=` an invite link's, for someone without a spot. */
  tournament: (id: string, query?: string) => at(`/tournaments/${id}`, query),
  /** A spot's claim link (in person). */
  tournamentClaim: (code: string) => at(`/tournaments/claim/${code}`),
  /** The organizer page of an in-person tournament (Tournament-Onsite). */
  tournamentManage: (id: string) => at(`/tournaments/${id}/manage`),
  /** A venue device's full-screen view of an in-person tournament (Tournament-Mode). */
  tournamentMode: (id: string) => at(`/tournament-mode/${id}`),
  /** A venue device opens its one-time code (with or without the code in the link). */
  tournamentPair: (code?: string) => at(code ? `/tournament-mode/pair/${code}` : '/tournament-mode/pair'),
  /** `saved`: say so above the form (after creating it, the page this one replaced). */
  tournamentEdit: (id: string, query?: string) => at(`/tournaments/${id}/edit`, query),
  ranks: () => at('/play/ranked/ranks'),
  progress: () => at('/progress'),
  rewards: (level?: number | string) => at(level === undefined ? '/progress/rewards' : `/progress/rewards/${level}`),
  achievements: () => at('/progress/achievements'),
  /** `tab` needs the id (yours too): the overview is the page without a tab. */
  profile: (id?: string, tab?: 'stats' | 'achievements') => at(id ? (tab ? `/profile/${id}/${tab}` : `/profile/${id}`) : '/profile'),
  customise: (tab?: Tab) => at(tab ? `/profile/customise/${tab}` : '/profile/customise'),
  bigScreen: (board: string) => at(`/big-screen/${board}`),
  bigScreenFrame: () => at('/big-screen-frame'),
  devStats: () => at('/dev/stats'),
  admin: () => at('/admin'),
  adminUsers: () => at('/admin/users'),
  adminGames: (id?: string, query?: string) => at(id ? `/admin/games/${id}` : '/admin/games', query),
  adminFlags: () => at('/admin/flags'),
  adminRanked: () => at('/admin/ranked'),
  adminActivity: () => at('/admin/activity'),
  adminMissions: (tab?: string) => at(tab && tab !== 'schedule' ? `/admin/missions/${tab}` : '/admin/missions'),
  /** The Activity page's Games played subpage; `query` holds its filters. */
  adminActivityGames: (query?: string) => at('/admin/activity/games', query),
  adminSystem: () => at('/admin/system'),
  adminBridges: (query?: string) => at('/admin/bridges', query),
  adminDartSamples: () => at('/admin/dart-samples'),
  adminCosmetics: () => at('/admin/cosmetics'),
  adminDonations: () => at('/admin/donations'),
  adminMaintenance: () => at('/admin/maintenance'),
  adminSeasons: () => at('/admin/seasons'),
  adminCoach: () => at('/admin/coach'),
  adminMinigolf: (query?: string) => at('/admin/minigolf', query),
  adminDungeon: (tab?: string) => at(tab ? `/admin/dungeon/${tab}` : '/admin/dungeon'),
  adminMinigolfReports: () => at('/admin/minigolf/reports'),
  adminMinigolfCourses: () => at('/admin/minigolf/courses'),
  minigolfBrowse: (query?: string) => at('/play/minigolf/courses', query),
  minigolfCourses: () => at('/create/minigolf/courses'),
  create: () => at('/create'),
  /** A hole or course in the editor: always Create's, an admin's official ones included (the editor marks them). */
  minigolfHole: (id: string, query?: string) => at(`/create/minigolf/holes/${id}`, query),
  minigolfCourse: (id: string) => at(`/create/minigolf/courses/${id}`),
} as const

/** Pages that moved, old path prefix first: `#/matchmaking/ranks` is `#/play/ranked/ranks` now. */
const MOVED: [from: string, to: string][] = [
  ['/matchmaking', '/play/ranked'],
  ['/history', '/stats/history'],
  ['/minigolf/browse', '/play/minigolf/courses'],
  ['/minigolf/courses', '/create/minigolf/courses'],
  ['/minigolf/holes', '/create/minigolf/holes'],
]

/** Where an old page's path lives now (query kept by the caller); null when it never moved. */
export function movedTo(path: string): string | null {
  for (const [from, to] of MOVED) if (path === from || path.startsWith(`${from}/`)) return to + path.slice(from.length)
  return null
}
