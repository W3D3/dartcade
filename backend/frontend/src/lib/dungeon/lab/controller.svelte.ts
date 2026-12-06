// The animation lab's model: what is picked (an animation and its parameters, or a sequence of them), the
// transport, and the stage's state, which the animations drive through `LabScene`. One clock runs
// everything, pumped by one requestAnimationFrame loop that exists only while something plays.
import { FxClock } from '$lib/dungeon/fx/clock'
import { forceReducedMotion, fxMs, nextCueId, reducedMotion, type FxCue } from '$lib/dungeon/fx/effects'
import { attackFxOf } from '$lib/dungeon/attackFx'
import { beatSounds, downSounds, turnSounds } from '$lib/dungeon/audio/cues'
import { playCues } from '$lib/dungeon/audio/session.svelte'
import { holdOf, turnAt, turnBeats, turnCues, type TurnView } from '$lib/dungeon/enemyTurn'
import { beatsOf, BEAT_MS, fxOf, popAt, type Pop } from '$lib/dungeon/pop'
import { isClassId } from '$shared/dungeon/content/classes'
import { ENEMIES, intentsOf, isEnemyId } from '$shared/dungeon/content/enemies'
import type { Enemy } from '$shared/dungeon/state'
import type { enemyTurn } from '$shared/dungeon/enemyTurn'
import {
  ANIMATIONS,
  animationById,
  defaultsOf,
  normalize,
  started,
  VISITS,
  type Animation,
  type Handle,
  type LabScene,
  type ScreenName,
  type Target,
  type Values,
} from '../animations'
import type { Scenario } from '../playground/presets'
import { parseScript } from '../playground/script'
import { replay, type Action } from '../playground/session'
import { enemiesOf, fight, MAX_CAST, sampleTrace } from './sample'
import { INITIAL, transport, type Speed, type TransportAction } from './transport'
import { defaultState, type LabState } from './url'
import type { DungeonGame, DungeonTrace } from '$lib/api/game-ws'

type Job = { handle: Handle | null; stopped: boolean }
type Mode = 'single' | 'sequence' | 'scenario'

function grow(list: unknown[], by: 1 | -1): void {
  if (by === 1 && list.length < MAX_CAST) list.push(list[list.length - 1])
  if (by === -1 && list.length > 1) list.pop()
}

type TurnLog = NonNullable<NonNullable<DungeonGame['battle']>['lastEnemyTurn']>

const INTENTS = Object.values(ENEMIES).flatMap(e => intentsOf(e.pattern))

export class LabController {
  readonly clock = new FxClock()
  state = $state<LabState>(defaultState())
  t = $state(INITIAL)
  /** The sequence item playing now, or null. */
  seqAt = $state<number | null>(null)
  /** What the stage shows. */
  /** The pixel effects fired so far, newest last (the stage plays each once). */
  cues = $state<FxCue[]>([])
  /** The enemies' turn as far as it played. */
  turn = $state<TurnView | null>(null)
  pop = $state<Pop | null>(null)
  screenName = $state<ScreenName | null>(null)
  trace = $state<DungeonTrace | null>(null)
  statuses = $state<Record<number, { burn: number; chilled: boolean }>>({})
  /** A scenario's own enemies (their HP) and visit, in place of the cast's. */
  scenario = $state<{ name: string; enemies: Enemy[]; trace: DungeonTrace; turn: ReturnType<typeof enemyTurn>['log'] | null } | null>(null)
  /** Frame and scaled time of the current run, for the readout (updated each frame). */
  frame = $state(0)
  time = $state(0)
  #job: Job | null = null
  #mode: Mode = 'single'
  #next: Mode | null = null
  #key = 0
  #raf = 0
  /** When the last effect fired so far is gone, in the clock's seconds. */
  #fxEnd = 0
  #last = 0

  get entry(): Animation {
    return animationById(this.state.entry) ?? ANIMATIONS[0]
  }

  get enemies(): Enemy[] {
    const base = this.scenario?.enemies ?? enemiesOf(this.state.cast)
    return base.map((e, i) => ({ ...e, ...(this.statuses[i] ?? {}) }))
  }

  get fight() {
    return fight(this.state.cast, this.enemies)
  }

  load(s: LabState): void {
    this.stop()
    this.state = s
    this.scenario = null
    this.t = { ...INITIAL, loop: s.loop, speed: s.speed }
    this.#applyClock()
  }

  pick(id: string): void {
    const a = animationById(id)
    if (!a) return
    this.scenario = null
    this.state.entry = id
    this.state.values = defaultsOf(a.params)
  }

  setValue(k: string, v: number | string | boolean): void {
    this.state.values = normalize(this.entry.params, { ...this.state.values, [k]: v })
  }

  addToSequence(): void {
    this.state.seq = [...this.state.seq, { key: this.#key++ + 1000, id: this.state.entry, values: { ...this.state.values } }]
  }

  moveItem(key: number, beforeKey: number | null): void {
    const item = this.state.seq.find(i => i.key === key)
    if (!item || key === beforeKey) return
    const rest = this.state.seq.filter(i => i.key !== key)
    const at = beforeKey === null ? rest.length : rest.findIndex(i => i.key === beforeKey)
    this.state.seq = [...rest.slice(0, at < 0 ? rest.length : at), item, ...rest.slice(at < 0 ? rest.length : at)]
  }

  removeItem(key: number): void {
    this.state.seq = this.state.seq.filter(i => i.key !== key)
  }

  setHero(i: number, id: string): void {
    if (!isClassId(id)) return
    this.scenario = null
    this.state.cast.heroes[i] = id
  }

  setEnemy(i: number, id: string): void {
    if (!isEnemyId(id)) return
    this.scenario = null
    this.state.cast.enemies[i] = id
  }

  /** Adds a copy of the last one, or drops it (a side keeps at least one and at most MAX_CAST). */
  resize(side: 'heroes' | 'enemies', by: 1 | -1): void {
    this.scenario = null
    if (side === 'heroes') grow(this.state.cast.heroes, by)
    else grow(this.state.cast.enemies, by)
  }

  setReduced(v: boolean): void {
    this.state.reduced = v
    forceReducedMotion(v ? true : null)
  }

  /** The transport's buttons. */
  send(a: TransportAction): void {
    const before = this.t
    this.t = transport(this.t, a)
    // Only a start the user asked for picks the mode: resuming and a loop's restart keep the run's own
    if (this.t.run !== before.run && a.t !== 'finished') {
      this.#mode = this.#next ?? 'single'
      // a scenario holds its own enemies and visit: any other run leaves it
      if (this.#mode !== 'scenario') this.scenario = null
    }
    this.#next = null
    this.state.loop = this.t.loop
    this.state.speed = this.t.speed
    this.#applyClock()
    if (this.t.run !== before.run) this.#start()
    else if (a.t === 'stop') this.#halt(true)
    if (a.t === 'step') {
      this.clock.step()
      this.pump(0)
    }
    this.#loop()
  }

  setSpeed(speed: Speed): void {
    this.send({ t: 'speed', speed })
  }

  /** Advance the clock by `realDt` real seconds (the frame loop's call; tests call it too). */
  pump(realDt: number): void {
    this.clock.pump(realDt)
    this.frame = this.clock.frame
    this.time = this.clock.time
  }

  /** Plays a scenario's visit and then its enemy turn on the stage. */
  runScenario(sc: Scenario): void {
    const heroes = sc.setup.heroes.flatMap(h => (h.classId && isClassId(h.classId) ? [h.classId] : [])).slice(0, 4)
    const kinds = sc.setup.enemies.flatMap(e => (isEnemyId(e.kind) ? [e.kind] : [])).slice(0, 4)
    const log: Action[] = [...parseScript(sc.script).hits.map((hit): Action => ({ t: 'dart', hit })), { t: 'end' }, { t: 'enemyTurn' }]
    const r = replay(sc.setup, log)
    if (!r.trace || !heroes.length || !kinds.length) return
    this.state.cast = { heroes, enemies: kinds }
    this.scenario = {
      name: sc.name,
      enemies: enemiesOf(this.state.cast).map((e, i) => ({ ...e, hp: sc.setup.enemies[i].hp, maxHp: sc.setup.enemies[i].maxHp })),
      trace: r.trace,
      turn: r.turn,
    }
    this.state.entry = 'pop.visit'
    this.begin('scenario')
  }

  destroy(): void {
    this.#halt(true)
    cancelAnimationFrame(this.#raf)
    forceReducedMotion(null)
  }

  // --- the run

  stop(): void {
    this.t = transport(this.t, { t: 'stop' })
    this.#halt(true)
    this.#loop()
  }

  #applyClock(): void {
    this.clock.speed = this.t.speed
    this.clock.paused = this.t.status === 'paused'
  }

  #halt(clear: boolean): void {
    if (this.#job) {
      this.#job.stopped = true
      this.#job.handle?.stop()
      this.#job = null
    }
    this.seqAt = null
    this.clock.reset()
    this.#fxEnd = 0
    if (clear) this.scene.clear()
  }

  #start(): void {
    this.#halt(true)
    forceReducedMotion(this.state.reduced ? true : null)
    this.frame = this.time = 0
    const job: Job = { handle: null, stopped: false }
    this.#job = job
    void this.#run(job).then(() => {
      if (!job.stopped) this.send({ t: 'finished' })
    })
  }

  async #run(job: Job): Promise<void> {
    for (const [i, item] of this.#plan().entries()) {
      if (job.stopped) return
      if (i > 0 && this.#mode === 'sequence') this.scene.clear()
      this.seqAt = this.#mode === 'sequence' ? i : null
      job.handle = item.a.play({ clock: this.clock, scene: this.scene }, item.values)
      await job.handle.done
      await this.#effectsOver(job)
    }
  }

  #plan(): { a: Animation; values: Values }[] {
    if (this.#mode === 'sequence' && this.state.seq.length)
      return this.state.seq.flatMap(it => {
        const a = animationById(it.id)
        return a ? [{ a, values: normalize(a.params, it.values) }] : []
      })
    const turn = this.scenario?.turn
    if (this.#mode === 'scenario' && turn)
      return [
        { a: this.entry, values: this.state.values },
        { a: this.#turnAnimation(turn), values: {} },
      ]
    return [{ a: this.entry, values: this.state.values }]
  }

  /** Plays the whole sequence, or the picked animation, from the start. */
  begin(mode: Mode): void {
    this.#next = mode
    this.send({ t: 'replay' })
  }

  #loop(): void {
    if (this.t.status !== 'playing' || this.#raf) return
    this.#last = performance.now()
    const tick = (now: number) => {
      this.#raf = 0
      if (this.t.status !== 'playing') return
      this.pump(Math.min(0.1, (now - this.#last) / 1000))
      this.#last = now
      this.#raf = requestAnimationFrame(tick)
    }
    this.#raf = requestAnimationFrame(tick)
  }

  readonly scene: LabScene = {
    fx: (kind, at, opts) => {
      this.#fire({ kind, at: this.#uid(at), ...(opts ? { opts } : {}) })
    },
    status: (enemy, s) => void (this.statuses = { ...this.statuses, [enemy]: s }),
    attack: (intent, by, heroes, stunned, done) => {
      const { uid } = this.enemies[Math.min(by, this.enemies.length - 1)]
      // a stance, a charge or a summon hits nobody
      const hits = !stunned && !['self', 'charge', 'summon'].includes(attackFxOf(intent).kind)
      const seats = this.fight.game.heroes.slice(0, heroes).map(h => h.seat)
      const content = INTENTS.find(i => i.id === intent)
      const action = {
        uid,
        id: intent,
        fx: intent,
        name: content?.name ?? intent,
        hits: hits ? seats.map(seat => ({ seat, damage: 6, blocked: 0 })) : [],
        block: !stunned && content?.kind === 'block' ? content.value : 0,
        // the lab's cast has no spare enemy: another one of it plays the one summoned
        summoned: !stunned && content?.kind === 'summon' ? (this.enemies.find(e => e.uid !== uid)?.uid ?? null) : null,
        stunned,
      }
      return this.#playTurn({ actions: [action], burns: [], blockBefore: this.fight.game.heroes.map(h => h.block) }, done)
    },
    playVisit: (visit, done) => this.#playTrace(this.scenario?.trace ?? sampleTrace(this.state.cast, VISITS[visit]), done),
    screen: name => void (this.screenName = name),
    clear: () => {
      this.cues = []
      this.turn = null
      this.pop = null
      this.screenName = null
      this.statuses = {}
      this.trace = null
    },
  }

  #uid(at: Target): FxCue['at'] {
    return 'hero' in at
      ? { hero: Math.min(at.hero, this.state.cast.heroes.length - 1) }
      : { enemy: this.enemies[Math.min(at.enemy, this.enemies.length - 1)].uid }
  }

  /** The visit's beats on the lab's clock, as PopPlayer plays darts landing one by one (no catch-up: they come at throwing pace). */
  #playTrace(trace: DungeonTrace, done: () => void): () => void {
    this.trace = trace
    const beats = beatsOf(trace)
    return this.#step(
      beats.length,
      n => (n === 0 ? 300 : BEAT_MS[beats[n - 1].kind]),
      n => {
        this.pop = popAt(trace, n)
        const fx = n >= 1 && n <= beats.length ? fxOf(beats[n - 1], trace) : null
        if (fx) this.#fire(fx)
        if (n >= 1 && n <= beats.length) playCues(beatSounds(beats[n - 1], trace))
      },
      1500,
      done,
    )
  }

  /**
   * Shows beat 0 now and beat n + 1 `wait(n)` ms after beat n, one past the last (its hold), then calls
   * `done` after `tail` ms; with reduced motion it shows the end at once.
   */
  #step(count: number, wait: (n: number) => number, show: (n: number) => void, tail: number, done: () => void): () => void {
    if (reducedMotion()) {
      show(Infinity)
      done()
      return () => {}
    }
    show(0)
    let cancel = () => {}
    const next = (n: number) => {
      cancel = this.clock.after(wait(n), () => {
        show(n + 1)
        if (n < count) next(n + 1)
        else cancel = this.clock.after(tail, done)
      })
    }
    next(0)
    return () => cancel()
  }

  #fire(cue: Omit<FxCue, 'id'>): void {
    this.cues = [...this.cues.slice(-11), { ...cue, id: nextCueId() }]
    if (!reducedMotion()) this.#fxEnd = Math.max(this.#fxEnd, this.clock.time + fxMs(cue.kind) / 1000)
  }

  /** Waits until every effect fired so far is gone: the clock stops with the run, which would freeze one still playing. */
  async #effectsOver(job: Job): Promise<void> {
    const ms = (this.#fxEnd - this.clock.time) * 1000
    if (ms > 0 && !job.stopped) await new Promise<void>(r => this.clock.after(ms, r))
  }

  /** A scenario's enemy turn, as the game plays it. */
  #turnAnimation(log: TurnLog): Animation {
    return {
      id: 'scenario.turn',
      label: 'Enemy turn',
      category: 'attack',
      description: "The scenario's enemy turn.",
      params: {},
      play: () => started(done => this.#playTurn(log, done)),
    }
  }

  /** The enemies' turn's beats on the lab's clock (what TurnPlayer does on timers), on heroes that end it hurt. */
  #playTurn(log: TurnLog, done: () => void): () => void {
    const taken = (seat: number) => log.actions.reduce((t, a) => t + a.hits.reduce((d, h) => d + (h.seat === seat ? h.damage : 0), 0), 0)
    const heroes = this.fight.game.heroes.map(h => ({ ...h, hp: Math.max(0, h.hp - taken(h.seat)) }))
    const beats = turnBeats(log)
    return this.#step(
      beats.length,
      n => (n === 0 ? 0 : holdOf(beats[n - 1], log)),
      n => {
        this.turn = turnAt(log, heroes, n)
        if (n >= 1 && n <= beats.length) {
          for (const c of turnCues(beats[n - 1], log)) this.#fire(c)
          playCues([...turnSounds(beats[n - 1], log), ...downSounds(log, heroes, n - 1)])
        }
      },
      600,
      done,
    )
  }

  /** Each enemy's HP as the darts played so far have it, while a visit plays. */
  get hp(): Record<string, number> | null {
    return this.pop?.hp ?? null
  }

  /** The front enemy: the first one still standing as the darts played so far have it. */
  get front(): string | null {
    const hp = this.hp
    return hp ? (this.enemies.find(e => (hp[e.uid] ?? e.hp) > 0)?.uid ?? null) : this.fight.battle.target
  }
}
