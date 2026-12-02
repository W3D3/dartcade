// The animation lab's model: what is picked (an animation and its parameters, or a sequence of them), the
// transport, and the stage's state, which the animations drive through `LabScene`. One clock runs
// everything, pumped by one requestAnimationFrame loop that exists only while something plays.
import { FxClock } from '$lib/dungeon/fx/clock'
import { forceReducedMotion, reducedMotion, type FxCue } from '$lib/dungeon/fx/effects'
import { beatsOf, BEAT_MS, fxOf, popupAt, visitTarget, type Popup } from '$lib/dungeon/popup'
import { isClassId } from '$shared/dungeon/content/classes'
import { isEnemyId } from '$shared/dungeon/content/enemies'
import type { Enemy } from '$shared/dungeon/state'
import type { enemyTurn } from '$shared/dungeon/enemyTurn'
import {
  ANIMATIONS,
  ATTACKS,
  animationById,
  defaultsOf,
  normalize,
  timeline,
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
import type { DungeonTrace } from '$lib/api/game-ws'

type Job = { handle: Handle | null; stopped: boolean }
type Mode = 'single' | 'sequence' | 'scenario'

function grow(list: unknown[], by: 1 | -1): void {
  if (by === 1 && list.length < MAX_CAST) list.push(list[list.length - 1])
  if (by === -1 && list.length > 1) list.pop()
}

/** A scenario's enemy turn: each attack's effect on the heroes it hit. */
const turnAnimation = (turn: NonNullable<LabController['scenario']>['turn'] & object): Animation => ({
  id: 'scenario.turn',
  label: 'Enemy turn',
  category: 'attack',
  description: "The scenario's enemy turn.",
  params: {},
  play: ({ clock, scene }) =>
    timeline(
      clock,
      turn.attacks.flatMap((atk, i): [number, () => void][] => {
        const fx = Object.hasOwn(ATTACKS, atk.name) ? ATTACKS[atk.name].fx : null
        return fx ? atk.hits.map(h => [300 + i * 500, () => scene.fx(fx, { hero: h.seat })]) : []
      }),
      900 + turn.attacks.length * 500,
    ),
})

export class LabController {
  readonly clock = new FxClock()
  state = $state<LabState>(defaultState())
  t = $state(INITIAL)
  /** The sequence item playing now, or null. */
  seqAt = $state<number | null>(null)
  /** What the stage shows. */
  cue = $state<FxCue | null>(null)
  popup = $state<Popup | null>(null)
  card = $state(false)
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
  #cueId = 0
  #key = 0
  #raf = 0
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
    this.state.entry = 'popup.visit'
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
        { a: turnAnimation(turn), values: {} },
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
      this.cue = { kind, at: this.#uid(at), id: ++this.#cueId, ...(opts ? { opts } : {}) }
    },
    hits: (enemy, list) => {
      const uid = this.enemies[enemy]?.uid
      if (!uid) return
      const base = popupAt(this.#sample(), 0)
      this.popup = { ...base, hits: { [uid]: list } }
      this.card = false
    },
    status: (enemy, s) => void (this.statuses = { ...this.statuses, [enemy]: s }),
    playVisit: (visit, done) => this.#playTrace(this.scenario?.trace ?? sampleTrace(this.state.cast, VISITS[visit]), done),
    fire: level => {
      this.popup = { ...popupAt(this.#sample(), Infinity), fire: level }
      this.card = true
    },
    screen: name => void (this.screenName = name),
    clear: () => {
      this.cue = null
      this.popup = null
      this.card = false
      this.screenName = null
      this.statuses = {}
      this.trace = null
    },
  }

  #sample(): DungeonTrace {
    return (
      this.scenario?.trace ??
      sampleTrace(this.state.cast, [
        [20, 3],
        [20, 3],
        [20, 3],
      ])
    )
  }

  #uid(at: Target): FxCue['at'] {
    return 'hero' in at
      ? { hero: Math.min(at.hero, this.state.cast.heroes.length - 1) }
      : { enemy: this.enemies[Math.min(at.enemy, this.enemies.length - 1)].uid }
  }

  /** The damage popup's beats on the lab's clock (what PopupPlayer does on timers). */
  #playTrace(trace: DungeonTrace, done: () => void): () => void {
    this.trace = trace
    this.card = true
    const beats = beatsOf(trace)
    this.popup = popupAt(trace, reducedMotion() ? Infinity : 0)
    if (reducedMotion()) {
      done()
      return () => {}
    }
    let cancel = () => {}
    const next = (n: number) => {
      cancel = this.clock.after(n === 0 ? 300 : BEAT_MS[beats[n - 1].kind], () => {
        this.popup = popupAt(trace, n + 1)
        const fx = n < beats.length ? fxOf(beats[n], trace) : null
        if (fx) this.cue = { ...fx, id: ++this.#cueId }
        if (n + 1 < beats.length) next(n + 1)
        else cancel = this.clock.after(1500, done)
      })
    }
    next(0)
    return () => cancel()
  }

  /** The enemy the visit hit, for the stage's front mark. */
  get front(): string | null {
    return this.trace ? visitTarget(this.trace) : this.fight.battle.target
  }

  get before(): Record<string, number> | null {
    return this.trace ? Object.fromEntries(this.trace.enemies.map(e => [e.uid, e.hpBefore])) : null
  }
}
