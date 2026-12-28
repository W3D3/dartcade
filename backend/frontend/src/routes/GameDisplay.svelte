<script lang="ts">
  import { takesNumberEntry } from '$lib/gameModes'
  import { hrefs } from '$lib/routes'
  import { deviceStore } from '$lib/storage'
  import { onMount, onDestroy, untrack } from 'svelte'
  import { push } from 'svelte-spa-router'
  import ConfirmModal from '../lib/components/ConfirmModal.svelte'
  import ErrorText from '../lib/components/ErrorText.svelte'
  import { createSessionStore, type Snapshot } from '../lib/ws.js'
  import { afterGameRoute, endControl, leaveRefused, winActions, type WinAction } from '../lib/endControl.js'
  import { getGameView } from '../lib/gameViews/index.js'
  import GameHeader from '../lib/components/GameHeader.svelte'
  import DungeonAudioHost from '$lib/components/dungeon/audio/DungeonAudioHost.svelte'
  import MatchScreen from '$lib/components/match/MatchScreen.svelte'
  import PracticeSummaryScreen from '$lib/components/practice/PracticeSummaryScreen.svelte'
  import { hasPracticeSummary } from '$lib/practice'
  import MissionResult from '$lib/components/missions/MissionResult.svelte'
  import DefuseResult from '$lib/components/defuse/DefuseResult.svelte'
  import RunSummary from '$lib/components/dungeon/RunSummary.svelte'
  import { pendingRoll } from '$lib/minigolf/match'
  import { loadSettings, saveSettings, type GameSettings } from '../lib/gameSettings.js'
  import { derived, get, readable } from 'svelte/store'
  import { accountSettings, writeThrough } from '$lib/accountSettings'
  import { audioContext, createSounds } from '../lib/sounds.js'
  import { createSoundPacks } from '$lib/soundPacks'
  import { snapshotEvent, type DartEvent } from '$lib/dartEvents'
  import { profileOf } from '$lib/progress/profiles'
  import { legsOf } from '$lib/caller/calls'
  import { createSnapshotCaller, playDartSound } from '$lib/caller/snapshotCaller'
  import CalloutLayer from '$lib/components/callouts/CalloutLayer.svelte'
  import { createCaller } from '$lib/caller/player'
  import { createWinSounds, fetchWinSounds } from '$lib/caller/winSounds'
  import { voiceClips, type Clips } from '$lib/caller/voices'
  import { emptyHistory, trackVisits, type VisitHistory } from '../lib/visitHistory.js'
  import { bullOffOf, gameState } from '../lib/gameState.js'
  import { whoOf } from '$lib/face'
  import { nextButton } from '../lib/controls.js'
  import { endsRound } from '$lib/dungeon/view'
  import { labelToSegment } from '../lib/dartUtils.js'
  import { me } from '$lib/lobby/sockets'
  import { debounced } from '$lib/utils'
  import { api, type Board, type SharedBoard, type Segment, type UserAction } from '$lib/api'
  import { isNarrowMatch, isPhone, isPortrait } from '$lib/viewport'
  import { matchLayout } from '$lib/matchLayout'
  import { matchView } from '$lib/matchView'
  import { canThrowNow, isMyTurn } from '$lib/turn'
  import type { NoticeMessage } from '$lib/api/game-ws'
  import { authClient } from '$lib/auth'
  import {
    centerState,
    turnStatus,
    picksView,
    isManualTurn,
    myBoard,
    myBoardsInUse,
    sharedBoardsInUse,
    noticeLines,
    startsOnKeypad,
  } from '$lib/remote'
  import NotTurnToast from '../lib/components/NotTurnToast.svelte'
  import { createToast } from '$lib/toast'
  import { Toast } from '$lib/components/ui/toast/index.js'
  import { cameraStillUrl, type CameraVersions } from '$lib/camera'
  import RateCourse from '$lib/components/minigolf/ratings/RateCourse.svelte'
  import WinScreen from '../lib/components/WinScreen.svelte'
  import GameAchievements from '../lib/components/achievements/GameAchievements.svelte'
  import { gameUnlocks } from '../lib/achievements/toasts.js'
  import type { WinButton } from '../lib/winScreen.js'
  import ModeBar from '../lib/components/tournaments/mode/ModeBar.svelte'
  import { activeMode } from '../lib/tournaments/mode'
  import MatchChat from '$lib/components/match/MatchChat.svelte'
  import { flag } from '$lib/flags'
  import { coachable } from '$shared/coach/coachable'
  import LiveCoachSkeleton from '$lib/components/coach/LiveCoachSkeleton.svelte'
  import { stakesLabel } from '$lib/ranked/inGame'
  import { rankedExtras, rankedOutcome, type RankedExtras } from '$lib/ranked/result'
  import { sharedBoard, winMeta, winView } from '$lib/winScreen'
  import type { GameDetail } from '$lib/api'

  // ── Settings and sound ────────────────────────────────────────────────────
  let settings = $state<GameSettings>(loadSettings(deviceStore()))
  // The account's settings loading after this page opened (sign-in) win; the drawer's changes go to
  // the account too, or the next load would put the account's older values back
  const accountAtOpen = get(accountSettings)
  $effect(() => {
    const account = $accountSettings
    if (account && account !== accountAtOpen) untrack(() => (settings = { ...settings, ...account }))
  })
  $effect(() => {
    saveSettings(localStorage, settings)
    writeThrough($state.snapshot(settings))
  })
  const sounds = createSounds(() => settings.effectsVolume)

  // The caller (score-based games): the voice's clips start loading as soon as the caller is on (before the
  // first snapshot, so "Game on" isn't missed) and again when the voice changes. Calls wait for
  // them; the player drops a call overtaken by a newer one.
  const caller = createCaller(() => settings.volume)
  // Each thrower's sound pack (their profile's look; none for guests and bots); the caller ducks it
  const packs = createSoundPacks(() => settings.effectsVolume)
  let callerClips: Promise<Clips | null> = Promise.resolve(null)
  const snapshotCaller = createSnapshotCaller({ settings: () => settings, caller, clips: () => callerClips })
  // A leg or the match won: your own upload, else the built-in sound
  const winSoundsOn = flag('winsounds.enabled')
  const winSounds = createWinSounds({ settings: () => settings, uploads: fetchWinSounds().catch(() => null), enabled: () => $winSoundsOn })
  $effect(() => {
    const on = settings.callerOn
    const voice = settings.callerVoice
    if (!on) {
      caller.stop()
      callerClips = Promise.resolve(null)
      return
    }
    callerClips = voiceClips(voice).catch(() => null)
  })
  // Browsers keep audio asleep until the page is tapped or typed on: wake it on the first one
  function wakeAudio() {
    audioContext()
    stopWaking()
  }
  function stopWaking() {
    window.removeEventListener('pointerdown', wakeAudio)
    window.removeEventListener('keydown', wakeAudio)
  }

  // ── Session ───────────────────────────────────────────────────────────────
  const progression = flag('progression.enabled')
  let sessionId = $state('')
  let sessionStore: ReturnType<typeof createSessionStore> | null = null
  let snapshot = $state<Snapshot | null>(null)
  let history = $state.raw<VisitHistory>(emptyHistory())
  let unsubSnap: (() => void) | null = null
  // The signed-in user: the host gets Abort while the game waits for someone
  let viewerId = $state<string | null>(null)
  // The viewer's own boards (fetched once), for the status/controls panel on whichever of
  // them are playing in this game (see myBoards below)
  let myOwnBoards = $state<Board[]>([])
  // The boards friends shared with the viewer (boards.sharing.enabled): the ones they play at get the panel too
  let sharedBoards = $state<SharedBoard[]>([])
  const sharingOn = flag('boards.sharing.enabled')
  let unsubBoardStatus: (() => void) | undefined
  async function loadOwnBoards() {
    try {
      const [own, shared] = await Promise.all([api.GET('/api/boards'), $sharingOn ? api.GET('/api/boards/shared') : null])
      if (own.data) myOwnBoards = own.data.boards
      if (shared?.data) sharedBoards = shared.data.boards
    } catch {
      /* keep the list */
    }
  }
  const refetchOwn = debounced(() => void loadOwnBoards(), 300)
  let unsubNotice: (() => void) | null = null
  let unsubError: (() => void) | null = null
  let unsubConnected: (() => void) | null = null
  let unsubCameras: (() => void) | null = null
  let unsubStale: (() => void) | null = null
  // A snapshot didn't parse (this tab predates a deploy): ask for a reload
  let stale = $state(false)
  // The sound pack of each seat's player, from their profile; read again only when the seats change
  let seatSounds = $state.raw<(string | null)[]>([])
  const seatUsers = $derived(snapshot?.seats.map(seat => seat.userId ?? '').join(',') ?? '')
  // Match chat (Match-Chat boards) once two people with an account play (alone, there's nobody to
  // talk to), while the game runs: the server closes a game's chat when it ends
  const chatOn = flag('chat.ingame.enabled')
  const chatAccounts = $derived(new Set(snapshot?.seats.flatMap(seat => (seat.userId ? [seat.userId] : [])) ?? []).size)
  $effect(() => {
    const ids = seatUsers.split(',')
    if (!$progression || !seatUsers) {
      seatSounds = []
      return
    }
    return derived(
      ids.map(id => (id ? profileOf(id) : readable(null))),
      profiles => profiles.map(p => p?.look.sound ?? null),
    ).subscribe(v => (seatSounds = v))
  })
  // The game socket is open: entry is off while it reconnects (what's sent meanwhile is dropped)
  let connected = $state(false)
  // The newest camera still of each board and camera in this game
  let cameraVersions = $state.raw<CameraVersions>({})
  // "Not your turn": a dart on your board while someone else is up (6 s, the newest wins)
  const toast = createToast<NoticeMessage>(6000)

  // Board or keypad as last picked on this device; until then the game decides (see below)
  const savedView = untrack(() => settings.inputView)
  let viewMode = $state<'board' | 'entry'>(savedView ?? 'board')
  let viewModeSetByUser = savedView !== null
  let showEndConfirm = $state(false)
  // A non-host's Leave game: sent over the socket, confirmed by the next snapshot (seats
  // forfeited, status no longer active); the server's error means it failed (you control every
  // seat left, so only the host can end it), and a dropped socket forgets it.
  let leavePending = $state(false)
  let endError = $state<string | null>(null)
  /** Dart open in the correction popover; also highlighted on the board. */
  let correcting = $state<number | null>(null)

  onMount(() => {
    window.addEventListener('pointerdown', wakeAudio)
    window.addEventListener('keydown', wakeAudio)
    // The id ends at a query (?quality=, ?perf=)
    sessionId = window.location.hash.match(/\/session\/([^/?]+)/)?.[1] ?? ''
    if (!sessionId) return
    sessionStore = createSessionStore(sessionId)
    unsubSnap = sessionStore.snapshot.subscribe(snap => {
      if (!snap) {
        snapshot = null
        return
      }
      // Without a board of your own you start on the keypad (once)
      if (!viewModeSetByUser && startsOnKeypad(snap)) {
        viewMode = 'entry'
        viewModeSetByUser = true
      }
      const next = gameState(snap)
      snapshotCaller.onSnapshot(snapshot, snap)
      winSounds.onSnapshot(snapshot, snap)
      if (snapshot) playSounds(snapshotEvent(snapshot, snap))
      // X01 sends its visits with the snapshot; Around the Clock still tracks them here
      if (next.atc) history = trackVisits(history, next.atc)
      snapshot = snap
    })
    unsubNotice = sessionStore.notice.subscribe(n => {
      if (n) toast.show(n)
    })
    unsubError = sessionStore.error.subscribe(e => {
      if (e?.action === 'forfeit' && leavePending) {
        leavePending = false
        endError = leaveRefused(snapshot)
      }
    })
    unsubConnected = sessionStore.connected.subscribe(up => {
      connected = up
      if (!up) leavePending = false
    })
    unsubCameras = sessionStore.cameras.subscribe(v => {
      cameraVersions = v
    })
    unsubStale = sessionStore.stale.subscribe(v => {
      stale = v
    })
    authClient
      .getSession()
      .then(r => {
        viewerId = r.data?.user.id ?? null
      })
      .catch(() => undefined)
    void loadOwnBoards()
    // A bridge reports back (/ws/me), e.g. the big screen started or stopped: the board controls follow
    unsubBoardStatus = me.boardStatus.subscribe(msg => {
      if (msg) refetchOwn.call()
    })
  })
  onDestroy(() => {
    unsubBoardStatus?.()
    refetchOwn.cancel()
    unsubSnap?.()
    unsubNotice?.()
    unsubError?.()
    unsubConnected?.()
    unsubCameras?.()
    unsubStale?.()
    toast.dismiss()
    sessionStore?.destroy()
    caller.stop()
    winSounds.stop()
    stopWaking()
  })

  function playSounds(e: DartEvent | null) {
    // A sound pack (yours for everyone, or the thrower's own) only replaces the beep
    playDartSound(e, settings, sounds, (ev, sound) => {
      const pack = settings.soundPack ?? seatSounds[ev.seat] ?? 'sound.none'
      if (pack === 'sound.none') return false
      packs.play(pack, sound)
      return true
    })
  }

  // ── Game state ────────────────────────────────────────────────────────────
  const gameId = $derived(snapshot?.gameId ?? '')
  const boardId = $derived(snapshot?.boardId ?? null)
  // The viewer's own boards actually playing in this game, then the shared ones they play at, for the status/controls panel in the header
  const myBoards = $derived([...myBoardsInUse(snapshot, myOwnBoards), ...sharedBoardsInUse(snapshot, sharedBoards)])
  const players = $derived(snapshot?.players ?? [])
  // The snapshot's game narrowed by game id; both null for a game this page doesn't know
  const current = $derived(gameState(snapshot))
  const x01 = $derived(current.x01)
  const minigolf = $derived(current.minigolf)
  const cricket = $derived(current.cricket)
  const game = $derived(snapshot?.game ?? null)
  const isX01 = $derived(x01 !== null)
  // The practice modes end on their session summary, not the win screen
  const practiceFinished = $derived(hasPracticeSummary(snapshot) && snapshot?.status === 'finished')
  // A mission ends on its own result screen (MissionResult)
  const mission = $derived(current.mission)
  const missionFinished = $derived(mission !== null && snapshot?.status === 'finished')
  // A bomb ends on its own result screen (DefuseResult)
  const defuse = $derived(current.defuse)
  const defuseFinished = $derived(defuse !== null && snapshot?.status === 'finished')
  const view = $derived(getGameView(gameId))
  const winner = $derived(game?.winner ?? null)
  // Until the session ends: a winning visit (Around the Clock names its winner on the dart)
  // stays open, correctable, until Finish game or its darts are pulled
  const isActive = $derived(snapshot?.status === 'active')
  const finishPending = $derived(snapshot?.finishPending === true)
  // The host ends the game for everyone; a player with seats leaves it (forfeits them);
  // a watcher with no seats gets neither. Only shown while the game isn't won.
  const control = $derived(endControl(snapshot, viewerId))
  const canEnd = $derived(isActive && control !== null)
  // What the end control does: the host ends the game, a player leaves it, and in a ranked game
  // leaving is a forfeit. Everything the player reads about it is in one table.
  type EndKind = 'end' | 'leave' | 'forfeit'
  // null for a viewer with no end control (a watcher): nothing to end, nothing to send
  const endKind = $derived<EndKind | null>(control === null ? null : snapshot?.ranked ? 'forfeit' : control)
  // A match played in tournament mode goes back to that device's matches, not to a lobby
  const tmode = activeMode()
  const exitRoute = (snap: Snapshot | null) => (tmode ? `/tournament-mode/${tmode.tournamentId}` : afterGameRoute(snap))
  const END_COPY: Record<EndKind, { title: string; body: string; confirm: string }> = {
    end: { title: 'End this game?', body: 'The current game will be cancelled and all progress will be lost.', confirm: 'End game' },
    leave: {
      title: 'Leave the game?',
      body: 'Your seats forfeit and are placed last; the others are ranked by their score so far.',
      confirm: 'Leave game',
    },
    forfeit: {
      title: 'Forfeit the match?',
      body: 'Leaving a ranked match is a forfeit: it counts as a loss and moves your rating.',
      confirm: 'Forfeit',
    },
  }
  $effect(() => {
    if (!snapshot || snapshot.status === 'active') return
    // A successful Leave: the forfeit ended the session; go to the lobby, or home for a local game
    if (leavePending) {
      leavePending = false
      void push(exitRoute(snapshot))
    }
  })
  // Online: only the seat's controller enters its darts (a local game's owner controls every seat).
  // A bot seat's own controller (the host) controls it but doesn't throw for it: `myTurn` still
  // includes a bot seat (so Undo, below, stays reachable to fix a misdetected bot throw), but
  // `canThrow` — the live entry controls (keypad, board-click-to-score, Next/takeout) — excludes it.
  const myTurn = $derived(isMyTurn(snapshot))
  const canThrow = $derived(connected && isActive && canThrowNow(snapshot))
  // Remote games: what the centre shows when it isn't your turn, and where each seat throws
  const remote = $derived(centerState(snapshot, viewerId))
  // Someone else is up: their status stands in for Undo and Next (only that seat's controller may use them)
  const turn = $derived(turnStatus(remote))
  // The keypad: picked with Enter on your turn (also while your board is offline: the drawn board
  // takes manual darts too). Someone else's turn always shows the board, live.
  // A ranked game can turn hand entry off (the server refuses it then), a mode can take board darts only
  // (Dungeons & Darts): no keypad, no toggle, whatever this device picked last
  const manualEntry = $derived((snapshot?.ranked?.manualEntry ?? true) && takesNumberEntry(gameId))
  const keypad = $derived(picksView(remote) && viewMode === 'entry' && manualEntry)
  const darts = $derived(game?.currentVisitDarts ?? [])
  // Camera view: the still of the chosen camera of the board the player up throws on (or null)
  const cameraSrc = $derived(cameraStillUrl(snapshot, settings.boardView, cameraVersions))
  // The visit is over (bust, checkout, win): no more darts until the next player
  // Read from the game's own fields, so a new game with a lockable visit needs no line here
  const locked = $derived((game !== null && 'visitLocked' in game && game.visitLocked) || winner !== null)
  const bullOff = $derived(bullOffOf(current))
  // The seats, the open visit and the board's highlights (X01 and Around the Clock): shared with the big screen
  const mv = $derived(matchView(snapshot, history, settings))
  const teams = $derived(mv.teams)
  const layout = $derived(matchLayout(players.length, $isPhone, teams.length > 0, $isNarrowMatch, $isPortrait))
  // The live coach (solo X01, double out): loaded with its model only once it shows
  const coachLive = flag('coach.live.enabled')
  const liveCoachOn = $derived($coachLive && x01 !== null && x01.phase === 'game' && players.length === 1 && coachable('x01', x01.config))
  const liveCoachPanel = $derived(liveCoachOn ? import('$lib/components/coach/LiveCoach.svelte') : null)
  // ── Actions ───────────────────────────────────────────────────────────────
  const send = (action: UserAction) => sessionStore?.send(action)
  const undo = () => send({ type: 'undo_dart' })
  const advance = () => send({ type: 'takeout' })
  // Undo takes back the last dart, or with none open reopens the last visit (its thrower is up
  // again) — available whenever the viewer's own seat (bot included) is up, even though `canThrow`
  // excludes a bot: the host may still need to correct a misdetected bot throw.
  const canUndo = $derived(connected && isActive && myTurn && (darts.length > 0 || snapshot?.canUndoVisit === true))
  // A visit that wins a leg (not the match): same check as the leg-won caller line in endOfVisit
  // (Cricket's locked visit won the leg; nextPlayer is null when it wins the match)
  const legWon = $derived(
    (x01 !== null && x01.visitLocked && x01.scores[x01.currentPlayer] === 0 && legsOf(x01, x01.currentPlayer) + 1 < x01.firstTo) ||
      (cricket?.visitLocked === true && cricket.nextPlayer !== null),
  )
  const next = $derived(
    nextButton({
      manual: isManualTurn(snapshot),
      dartCount: darts.length,
      locked,
      active: canThrow,
      finish: finishPending,
      legWon,
      endsRound: current.dungeon !== null && endsRound(current.dungeon),
      seeResult: defuse !== null && defuse.outcome !== null,
    }),
  )
  const addManualDart = (segment: Segment) => send({ type: 'add_dart', segment })
  // Clicking the board keeps the exact spot, so the dart shows where it landed
  const addBoardDart = (hit: { segment: Segment; coords: { x: number; y: number } }) =>
    send({ type: 'add_dart', segment: hit.segment, coords: hit.coords })
  // Correcting the open visit's darts: the seat's own player and, in a game with a host, the owner of the
  // board it throws at (the server's mayCorrect), so not only on your own turn
  const canCorrect = $derived(connected && snapshot?.mayCorrect === true)
  const correct = (dartIndex: number, label: string) =>
    send({ type: 'correct_dart', visitIndex: dartIndex, segment: labelToSegment(label) })
  // Any dart of the open visit can be dragged on the board to correct it
  const moveDart = (dartIndex: number, hit: { segment: Segment; coords: { x: number; y: number } }) =>
    send({ type: 'correct_dart', visitIndex: dartIndex, segment: hit.segment, coords: hit.coords })

  function setViewMode(m: 'board' | 'entry') {
    viewMode = m
    viewModeSetByUser = true
    settings.inputView = m
  }

  /** The host: ends the game for everyone. Stays on the page, with an error, on refusal. */
  async function endSession() {
    if (!sessionId) return
    endError = null
    const { error } = await api.DELETE('/api/sessions/{id}', { params: { path: { id: sessionId } } })
    if (error) {
      endError = 'Could not end the game.'
      return
    }
    void push(exitRoute(snapshot))
  }

  /** Anyone else with seats: forfeits them over the game socket. Confirmed by the next
   * snapshot (see the effect above); the server's forbidden notice is handled the same way. */
  function leaveGame() {
    if (!snapshot) return
    endError = null
    leavePending = true
    send({ type: 'forfeit', seats: snapshot.mySeats })
  }

  // ── Win screen ────────────────────────────────────────────────────────────
  // The saved game (X01 averages, checkouts, legs): it's in History by the time the won snapshot
  // arrives. Only the players can read it; everyone else sees what the snapshot has.
  let savedGame = $state.raw<GameDetail | null>(null)
  let savedFor = ''
  // The fetch failed: 121's summary falls back to the standings alone
  let savedFailed = $state(false)
  $effect(() => {
    if (snapshot?.status !== 'finished' || !(isX01 || dungeon || hasPracticeSummary(snapshot)) || snapshot.mySeats.length === 0) return
    const id = snapshot.sessionId
    if (savedFor === id) return
    savedFor = id
    savedFailed = false
    void api
      .GET('/api/games/{id}', { params: { path: { id } } })
      .then(({ data }) => {
        if (snapshot?.sessionId !== id) return
        if (data) savedGame = data
        else savedFailed = true
      })
      .catch(() => {
        if (snapshot?.sessionId === id) savedFailed = true
      })
  })
  // Minigolf's last stroke rolls before the win screen: it waits until the match screen says that roll is done
  let minigolfRolled = $state<string | null>(null)
  const minigolfHold = $derived(pendingRoll(minigolf, minigolfRolled) !== null)
  function minigolfRolledKey(key: string): void {
    minigolfRolled = key
  }
  // A Dungeon run ends on its run summary: the view's, or the saved one for a run given up
  const dungeon = $derived(current.dungeon)
  const dungeonSaved = $derived(savedGame?.game.id === snapshot?.sessionId && savedGame?.detail.mode === 'dungeon' ? savedGame : null)
  const dungeonSummary = $derived(
    dungeon && snapshot?.status === 'finished'
      ? (dungeon.summary ?? (dungeonSaved?.detail.mode === 'dungeon' ? dungeonSaved.detail.summary : null))
      : null,
  )
  const dungeonTime = $derived(
    dungeonSaved?.game.finishedAt ? Date.parse(dungeonSaved.game.finishedAt) - Date.parse(dungeonSaved.game.createdAt) : null,
  )
  const win = $derived(minigolfHold ? null : winView(snapshot, savedGame?.game.id === snapshot?.sessionId ? savedGame : null))

  /** The win screen's button: the session is already finished and released, so a refused
   * DELETE here blocks nothing. Only the host sends it (anyone else's always 403s). */
  // The win screen's buttons (winActions). Rematch goes through the lobby page, which starts the
  // same game again (solo) or marks the host ready (shared) - see rematchStep
  // A ranked game goes on to the next match (its End control is the server's to decide, see endControl)
  type WinKey = WinAction | 'ranked' | 'matches'
  const winButtons = $derived<{ primary: WinKey; secondary: WinAction | null }>(
    tmode
      ? { primary: 'matches', secondary: null }
      : snapshot?.ranked
        ? { primary: 'ranked', secondary: null }
        : winActions(snapshot, viewerId),
  )
  const WIN_LABELS: Record<WinKey, string> = {
    rematch: 'Rematch',
    lobby: 'Back to lobby',
    play: 'Back to Play',
    ranked: 'Find next match',
    matches: 'Back to matches',
  }
  const WIN_ROUTES: Record<WinKey, string> = {
    rematch: '/lobby?rematch=1',
    lobby: '/lobby',
    play: '/play',
    ranked: '/play/ranked',
    matches: tmode ? `/tournament-mode/${tmode.tournamentId}` : '/',
  }
  async function finishWin(next: WinKey) {
    if (!sessionId) return
    // The host ends the game for everyone; a 404 means it was ended already, which is fine
    // A venue device may not end a game, and the finished game needs no ending
    if (endKind === 'end' && !tmode) await api.DELETE('/api/sessions/{id}', { params: { path: { id: sessionId } } })
    if (next === 'matches') tmode?.hold(null)
    void push(WIN_ROUTES[next])
  }
  const winSecondary = $derived(winButtons.secondary)
  const winPrimaryButton = $derived<WinButton>({
    label: WIN_LABELS[winButtons.primary],
    icon: winButtons.primary === 'rematch' ? 'rematch' : 'home',
    onclick: () => void finishWin(winButtons.primary),
  })
  const winSecondaryButton = $derived(
    winSecondary ? { label: WIN_LABELS[winSecondary], onclick: () => void finishWin(winSecondary) } : null,
  )
  // What this game unlocked or levelled up for you (achievement.unlocked, pushed once as it ended, so
  // reopening the game later shows nothing): the win screen's Next opens them, with its buttons
  const achievementsOn = flag('achievements.enabled')
  const unlockedMsg = me.achievements
  const unlocks = $derived($achievementsOn ? gameUnlocks($unlockedMsg, sessionId) : [])
  let unlocksOpenFor = $state<string | null>(null)
  const unlocksButton = $derived<WinButton | null>(
    unlocks.length > 0 ? { label: 'Next', icon: 'next', onclick: () => (unlocksOpenFor = sessionId) } : null,
  )
  // A ranked game's rating card comes with the snapshot once the server recorded the result; the
  // online average and record cards come from the profile, fetched once the game is won
  const rankedResult = $derived.by(() => {
    const seat = snapshot?.mySeats[0]
    const placement = snapshot?.results?.[seat ?? -1]?.placement
    return snapshot?.ranked && seat !== undefined && placement !== undefined ? rankedOutcome(snapshot.ranked, seat, placement === 1) : null
  })
  let rankedExtrasView = $state<RankedExtras | null>(null)
  let rankedExtrasRequested = false
  $effect(() => {
    if (!rankedResult || rankedExtrasRequested) return
    rankedExtrasRequested = true
    void api.GET('/api/ranked/me').then(({ data }) => {
      if (data) rankedExtrasView = rankedExtras(data)
    })
  })
</script>

<!-- The live coach's panel or its models didn't load -->
{#snippet coachFailed()}
  <p class="text-small text-text-muted" role="status">The coach couldn't load. Reload to try again.</p>
{/snippet}

{#snippet liveCoach(compact: boolean)}
  {#if liveCoachPanel && x01}
    {#await liveCoachPanel}
      <LiveCoachSkeleton {compact} />
    {:then { default: LiveCoach }}
      <LiveCoach game={x01} mine={viewerId !== null && snapshot?.seats[0]?.userId === viewerId} failed={coachFailed} {compact} />
    {:catch}
      {@render coachFailed()}
    {/await}
  {/if}
{/snippet}

<div class="flex flex-col h-dvh bg-bg text-text overflow-hidden" data-layout={layout}>
  {#if tmode && sessionId && !win}
    <ModeBar mode={tmode} {sessionId} />
  {/if}
  {#if !snapshot}
    <div class="flex-1 flex items-center justify-center">
      <span class="text-text-muted text-lg">Connecting…</span>
    </div>
  {:else}
    {#if gameId === 'dungeon'}<DungeonAudioHost {settings} />{/if}
    {#if unlocksOpenFor === sessionId && unlocks.length > 0}
      <GameAchievements {unlocks} primary={winPrimaryButton} secondary={winSecondaryButton} />
    {:else if win}
      <WinScreen
        view={win}
        title={view.title}
        meta={winMeta(snapshot)}
        lobbyName={snapshot.lobbyName}
        board={sharedBoard(snapshot)}
        saved={snapshot.mySeats.length > 0}
        primary={unlocksButton ?? winPrimaryButton}
        secondary={unlocksButton ? null : winSecondaryButton}
        onhistory={() => push(hrefs.history(sessionId).slice(1))}
        shareId={snapshot.mySeats.length > 0 ? sessionId : null}
        xpSessionId={$progression && snapshot.mySeats.length > 0 ? sessionId : null}
        winnerId={$progression ? (snapshot.seats[win.competitors[0]?.seats[0] ?? -1]?.userId ?? null) : null}
        rankedGame={!!snapshot.ranked}
        ranked={rankedResult}
        rankedExtras={rankedExtrasView}
      >
        {#if minigolf && snapshot.mySeats.length > 0}
          <RateCourse courseId={minigolf.config.course} {sessionId} variant="prompt" />
        {/if}
      </WinScreen>
    {:else}
      <GameHeader
        title={bullOff ? 'Bull-off' : view.title}
        shortTitle={bullOff ? 'Bull-off' : view.shortTitle}
        meta={bullOff ? `Who throws first in ${view.title}` : view.meta(snapshot)}
        showViewToggle={!bullOff &&
          !minigolf &&
          !practiceFinished &&
          !missionFinished &&
          !defuseFinished &&
          !dungeonSummary &&
          picksView(remote) &&
          manualEntry}
        boards={myBoards}
        {gameId}
        scoreBased={snapshot.scoreBased}
        {viewMode}
        compact={$isPhone}
        paused={remote.kind === 'waiting'}
        myBoard={myBoard(snapshot)}
        watching={snapshot.spectators}
        ranked={snapshot.ranked ? { stakes: stakesLabel(snapshot.ranked.seats[snapshot.mySeats[0]]?.stakes ?? null) } : null}
        {canEnd}
        endMode={endKind ?? 'end'}
        bind:settings
        onleave={() => push(exitRoute(snapshot))}
        onend={() => (showEndConfirm = true)}
        onviewmode={setViewMode}
      >
        {#snippet chat(compact: boolean)}
          {#if $chatOn && chatAccounts > 1 && snapshot && isActive}<MatchChat
              sessionId={snapshot.sessionId}
              players={snapshot.seats.length}
              {compact}
            />{/if}
        {/snippet}
      </GameHeader>

      {#if snapshot.voided}
        <div role="status" class="shrink-0 box-border px-7 py-3 border-b border-line bg-surface-1 text-body text-text">
          This game was voided by a moderator. It has no result and nobody's rating changed.
        </div>
      {/if}

      {#if endError}
        <div class="shrink-0 box-border px-7 py-2 border-b border-line bg-surface-1">
          <ErrorText>{endError}</ErrorText>
        </div>
      {/if}

      {#if snapshot && practiceFinished}
        <PracticeSummaryScreen
          {snapshot}
          saved={savedGame?.game.id === snapshot.sessionId ? savedGame : null}
          seat={snapshot.mySeats[0] ?? 0}
          loading={snapshot.mySeats.length > 0 && !savedFailed}
          primary={unlocksButton ?? {
            label: winButtons.primary === 'rematch' ? 'Play again' : WIN_LABELS[winButtons.primary],
            onclick: () => void finishWin(winButtons.primary),
          }}
          secondary={unlocksButton ? null : winSecondaryButton}
        />
      {:else if dungeon && dungeonSummary}
        <!-- From lg up the summary scrolls inside the screen, which never scrolls itself -->
        <main
          class="flex min-h-0 grow flex-col overflow-y-auto bg-dg-bg p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:p-5 portrait:overflow-hidden portrait:p-2 lg:overflow-hidden"
        >
          <div class="portrait:min-h-0 portrait:flex-1 lg:min-h-0 lg:landscape:overflow-y-auto">
            <RunSummary summary={dungeonSummary} names={snapshot.players.map(p => p.name)} darts={dungeon.totalDarts} timeMs={dungeonTime}>
              {#snippet actions()}
                {#if winSecondaryButton}
                  <button type="button" class="rounded-xl border border-dg-line px-4 py-2 text-dg-text" onclick={winSecondaryButton.onclick}
                    >{winSecondaryButton.label}</button
                  >
                {/if}
                <button
                  type="button"
                  class="rounded-xl bg-dg-gold px-5 py-2 font-display text-lg font-bold uppercase text-dg-bg"
                  onclick={(unlocksButton ?? winPrimaryButton).onclick}>{(unlocksButton ?? winPrimaryButton).label}</button
                >
              {/snippet}
            </RunSummary>
          </div>
        </main>
      {:else if defuse && defuseFinished}
        <DefuseResult
          game={defuse}
          who={whoOf(snapshot)}
          primary={unlocksButton ?? winPrimaryButton}
          secondary={unlocksButton ? null : winSecondaryButton}
        />
      {:else if mission && missionFinished}
        {@const seat = snapshot.mySeats[0] ?? Math.max(0, mission.winner ?? 0)}
        <MissionResult
          game={mission}
          who={whoOf(snapshot)}
          {seat}
          own={snapshot.mySeats.length > 0}
          {viewerId}
          xpSessionId={$progression && snapshot.mySeats.length > 0 ? sessionId : null}
          next={unlocksButton}
          fallback={winPrimaryButton}
        />
      {:else}
        <MatchScreen
          {snapshot}
          {mv}
          {layout}
          bind:settings
          bind:correcting
          viewOnly={false}
          {remote}
          {turn}
          {keypad}
          {myTurn}
          {canThrow}
          {locked}
          {canUndo}
          {next}
          {cameraSrc}
          {cameraVersions}
          host={snapshot.ownerUserId === viewerId}
          manual={boardId === null}
          {send}
          say={snapshotCaller.say}
          onUndo={undo}
          onNext={advance}
          onDart={addManualDart}
          onCorrect={canCorrect ? correct : undefined}
          onDartMove={canCorrect ? moveDart : undefined}
          onBoardClick={addBoardDart}
          onabort={() => (showEndConfirm = true)}
          onrolled={minigolfRolledKey}
          coach={liveCoachOn ? liveCoach : undefined}
        />
      {/if}
    {/if}
  {/if}
</div>

{#if snapshot}<CalloutLayer {snapshot} {settings} />{/if}

{#if showEndConfirm}
  <ConfirmModal
    title={END_COPY[endKind ?? 'end'].title}
    body={END_COPY[endKind ?? 'end'].body}
    confirmLabel={END_COPY[endKind ?? 'end'].confirm}
    cancelLabel="Keep playing"
    danger
    onconfirm={() => {
      showEndConfirm = false
      if (endKind === 'end') void endSession()
      else if (endKind) leaveGame()
    }}
    oncancel={() => (showEndConfirm = false)}
  />
{/if}

{#if $toast}
  <!-- Keyed by the toast's id: a new notice restarts the bar -->
  {#key $toast.id}
    <NotTurnToast lines={noticeLines($toast.value)} compact={$isPhone} ondismiss={toast.dismiss} />
  {/key}
{/if}

{#if stale}
  <Toast tone="error" actionLabel="Reload" onaction={() => location.reload()}>Dartcade was updated. Reload to continue.</Toast>
{:else if snapshot && !connected}
  <Toast tone="error">Reconnecting…</Toast>
{/if}
