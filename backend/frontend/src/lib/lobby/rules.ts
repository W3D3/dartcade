// Which lobby controls the viewer gets. The server decides (backend src/lobby/rules.ts);
// this mirrors it so the screens only offer what it would accept.
import type { Lobby, LobbyPerson } from '../api/lobby-ws'
import type { components } from '../api/schema'
import { handicapLine, isHandicap, readRulesConfig, type Handicap, type X01Rules } from '$shared/handicap'

/** A change to one person (PATCH /api/lobbies/:id/people/:pid): board, who plays, ready, place. */
export type PersonPatch = components['schemas']['UpdatePersonRequest']

/** A change to the lobby (PATCH /api/lobbies/:id, the host): name, throw order, next game, a new code. */
export type LobbyPatch = components['schemas']['UpdateLobbyRequest']

/** One of the viewer's own paired boards, or one a friend shared with them (ownerName: that friend). */
/** online: whether the board's bridge is connected (as /api/boards last said). */
export type OwnBoard = { id: string; name: string; online: boolean; ownerName?: string }

/**
 * Your boards with the lobby's live status for those someone sits on: the lobby pushes it,
 * /api/boards is only as fresh as its last load.
 */
export const withLiveStatus = (own: OwnBoard[], lobby: Lobby): OwnBoard[] =>
  own.map(b => ({ ...b, online: lobby.people.find(p => p.boardId === b.id)?.boardOnline ?? b.online }))

/** Who acts for a person: a member for themselves, a guest's adder for the guest. */
export const controllerOf = (p: LobbyPerson): string => p.userId ?? p.addedByUserId

/** The host has host rights only while they're in the lobby. */
export const isHost = (lobby: Lobby, viewerId: string | null): boolean =>
  viewerId !== null && lobby.hostUserId === viewerId && lobby.people.some(p => p.userId === viewerId)

export const myRow = (lobby: Lobby, viewerId: string | null): LobbyPerson | null =>
  lobby.people.find(p => p.userId !== null && p.userId === viewerId) ?? null

/** You, or a guest you added. */
export const isMine = (p: LobbyPerson, viewerId: string | null): boolean => viewerId !== null && controllerOf(p) === viewerId

/**
 * Nobody sets someone else's ready, not even the host. A guest has no ready of their own
 * to set: a guest's ready follows their adder, so the adder sets it on their own row.
 */
export const canSetReady = (p: LobbyPerson, viewerId: string | null): boolean => p.userId !== null && isMine(p, viewerId)

/** "In" / "sits out": your own rows, or anyone's for the host. */
export const canSetPlays = (lobby: Lobby, p: LobbyPerson, viewerId: string | null): boolean =>
  isMine(p, viewerId) || isHost(lobby, viewerId)

export const canMove = (lobby: Lobby, viewerId: string | null): boolean => isHost(lobby, viewerId)

/** A bot's level and speed: the host's, or whoever added it (canEditBot on the server). */
export const canEditBot = (lobby: Lobby, p: LobbyPerson, viewerId: string | null): boolean =>
  p.bot !== null && viewerId !== null && (isHost(lobby, viewerId) || p.addedByUserId === viewerId)

/** The host removes anyone else; a member removes their own guests. Leaving is separate. */
export function canRemove(lobby: Lobby, p: LobbyPerson, viewerId: string | null): boolean {
  if (viewerId === null || p.userId === viewerId) return false
  if (isHost(lobby, viewerId)) return true
  return p.userId === null && p.addedByUserId === viewerId
}

/** An entry in a person's board menu; boardId null is manual entry. */
/** online: null for manual entry. */
export type BoardChoice = { boardId: string | null; label: string; detail: string; current: boolean; online: boolean | null }

/**
 * The boards the lobby shares, in lobby order: ones someone sits at whose owner is in the
 * lobby, with the owner's name. Anyone picks one for their own rows (the server's isSharedBoard).
 */
function sharedBoards(lobby: Lobby): { id: string; name: string; online: boolean; ownerName: string }[] {
  const out: { id: string; name: string; online: boolean; ownerName: string }[] = []
  for (const p of lobby.people) {
    if (p.boardId === null || out.some(b => b.id === p.boardId)) continue
    const owner = lobby.people.find(o => o.userId !== null && o.userId === p.boardOwnerUserId)
    if (owner) out.push({ id: p.boardId, name: p.boardName ?? 'Board', online: p.boardOnline, ownerName: owner.name })
  }
  return out
}

const onlineText = (online: boolean) => (online ? 'online' : 'offline')

/**
 * What the board chip offers the viewer for this person (spec, Decisions → Boards, relaxed by
 * #345). For your own rows: Manual, your boards and the boards the lobby shares. For someone
 * on Manual: your boards; the host offers theirs to anyone. A board's owner takes it back.
 * Empty: no menu.
 */
export function boardChoices(lobby: Lobby, p: LobbyPerson, viewerId: string | null, own: OwnBoard[]): BoardChoice[] {
  if (viewerId === null) return []
  // A bot never has a board (the server refuses it too): nothing to offer
  if (p.bot !== null) return []
  const controls = isMine(p, viewerId)
  const owner = p.boardId !== null && p.boardOwnerUserId === viewerId
  const choices: BoardChoice[] = []
  if (controls || owner) {
    choices.push({
      boardId: null,
      label: 'Manual entry',
      detail: controls ? 'Enter darts on the keypad' : `Take ${p.boardName ?? 'your board'} back`,
      current: p.boardId === null,
      online: null,
    })
  }
  if (controls || p.boardId === null || isHost(lobby, viewerId)) {
    for (const b of own) {
      choices.push({
        boardId: b.id,
        label: b.name,
        detail: `${b.ownerName ? `${b.ownerName}'s` : 'Your'} board · ${onlineText(b.online)}`,
        current: p.boardId === b.id,
        online: b.online,
      })
    }
  }
  if (controls) {
    for (const b of sharedBoards(lobby)) {
      if (own.some(o => o.id === b.id)) continue
      choices.push({
        boardId: b.id,
        label: b.name,
        detail: `${b.ownerName}'s board · ${onlineText(b.online)}`,
        current: p.boardId === b.id,
        online: b.online,
      })
    }
  }
  return choices
}

/** You have boards but none is online: say how to bring one up. Other people's shared boards don't count. */
export const noBoardOnline = (own: OwnBoard[]): boolean => own.length > 0 && !own.some(b => b.online)

export function counts(lobby: Lobby): { people: number; playing: number; ready: number } {
  const playing = lobby.people.filter(p => p.plays)
  return { people: lobby.people.length, playing: playing.length, ready: playing.filter(p => p.ready).length }
}

/** The boards the next game's players use, in lobby order: "Living room, Lena's place". */
export function boardSummary(lobby: Lobby): string {
  const names: string[] = []
  for (const p of lobby.people) {
    const name = p.boardName ?? 'Manual entry'
    if (p.plays && !names.includes(name)) names.push(name)
  }
  return names.join(', ')
}

/** You play the next game, yourself or through a guest of yours. */
export const playsInGame = (lobby: Lobby, viewerId: string | null): boolean => lobby.people.some(p => p.plays && isMine(p, viewerId))

/**
 * The game has a bull off of its own (a `bullOff` setting in the server's defaults, as the
 * server checks it), so the Bull-off throw order can apply to it. Whether enough people play
 * is the server's call.
 */
export const hasBullOff = (game: { defaultConfig: Record<string, unknown> } | undefined): boolean =>
  game !== undefined && 'bullOff' in game.defaultConfig

/** Accounts the add field doesn't suggest: already in the lobby, or invited. */
export const alreadyInOrInvited = (lobby: Lobby): string[] => [
  ...lobby.people.flatMap(p => (p.userId ? [p.userId] : [])),
  ...lobby.invites.map(i => i.userId),
]

// ---- handicaps --------------------------------------------------------------------

/** Only the host gives handicaps (canSetHandicap on the server). */
export const canSetHandicap = (lobby: Lobby, viewerId: string | null): boolean => isHost(lobby, viewerId)

/** A game that plays handicaps: X01 singles (playsHandicaps on the server). */
export const playsHandicaps = (game: Lobby['nextGame']): boolean => game !== null && game.gameId === 'x01' && game.config.format !== 'teams'

/** The next X01 game's own rules, which a handicap changes: its settings over X01's defaults. */
export function gameRules(config: Record<string, unknown>, defaults: Record<string, unknown> = {}): X01Rules {
  const { startScore, inMode, outMode } = readRulesConfig({ ...defaults, ...config })
  return { startScore, inMode, outMode }
}

/** What the person plays differently ("501 → 301, double in"); null without a handicap the next game plays. */
export function handicapMarker(lobby: Lobby, person: LobbyPerson, defaults?: Record<string, unknown>): string | null {
  if (!person.handicap || !lobby.nextGame || !playsHandicaps(lobby.nextGame)) return null
  return handicapLine(gameRules(lobby.nextGame.config, defaults), person.handicap) || null
}

/** The handicap to send for a draft: only what differs from the game's rules; null when nothing does. */
export function handicapPatch(game: X01Rules, draft: X01Rules): Handicap | null {
  const h: Handicap = {}
  if (draft.startScore !== game.startScore) h.startScore = draft.startScore
  if (draft.inMode !== game.inMode) h.inMode = draft.inMode
  if (draft.outMode !== game.outMode) h.outMode = draft.outMode
  return isHandicap(h) ? h : null
}

// ---- teams ------------------------------------------------------------------------

/** The next game is played in teams: its mode supports teams and its config picked that format. */
export const isTeamFormat = (teams: boolean | undefined, config: { format?: unknown }): boolean =>
  teams === true && config.format === 'teams'

/** The lobby's next game is played in teams: its saved settings over its mode's defaults pick them. */
export function nextGameInTeams(lobby: Lobby, modes: { id: string; teams: boolean; defaultConfig: Record<string, unknown> }[]): boolean {
  const game = lobby.nextGame
  const mode = game ? modes.find(m => m.id === game.gameId) : undefined
  return game !== null && mode !== undefined && isTeamFormat(mode.teams, { ...mode.defaultConfig, ...game.config })
}

/** The people who play, split into Team A and Team B, each in lobby order. Once it's a team
 * game the server gives everyone who plays a team, so this only reads the snapshot. */
export function teamRosters(lobby: Lobby): { a: LobbyPerson[]; b: LobbyPerson[] } {
  const playing = lobby.people.filter(p => p.plays)
  return { a: playing.filter(p => p.team === 'A'), b: playing.filter(p => p.team === 'B') }
}

/** What the teams panel says below the columns: an empty team, or an uneven split. null: nothing to say. */
export function teamsMessage(a: number, b: number): string | null {
  if (a === 0 || b === 0) return 'Both teams need a player.'
  if (a !== b) return "Teams are uneven. The smaller team's players throw more often."
  return null
}
