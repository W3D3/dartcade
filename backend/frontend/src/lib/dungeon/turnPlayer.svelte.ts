// Plays the enemies' turn (lib/dungeon/enemyTurn.ts) when the round goes up while the screen is open:
// beat by beat, each held for its time, skip() to the end, reduced motion straight to the end, never
// longer than TURN_CAP_MS. A screen opened after the turn shows it as it ended. `view` is what the
// stage shows; each beat's pixel effects go to `fire`. Create it in a component's script.
import { untrack } from 'svelte'
import type { DungeonGame } from '$lib/api/game-ws'
import { downSounds, turnSounds } from './audio/cues'
import { playCues } from './audio/session.svelte'
import { holdOf, turnAt, turnBeats, turnCues } from './enemyTurn'
import { nextCueId, reducedMotion, type FxCue } from './fx/effects'

/** The longest an enemies' turn plays: past it, it shows as it ended. */
export const TURN_CAP_MS = 8000

type Source = { round: number; log: NonNullable<NonNullable<DungeonGame['battle']>['lastEnemyTurn']> | null; heroes: DungeonGame['heroes'] }

export class TurnPlayer {
  #at = $state({ round: -1, beat: 0 })
  readonly view
  readonly running
  readonly #source

  constructor(source: () => Source, fire: (cue: FxCue) => void) {
    this.#source = source
    this.#at = { round: untrack(source).round, beat: Infinity }
    this.view = $derived.by(() => {
      const s = source()
      return s.log && s.round === this.#at.round ? turnAt(s.log, s.heroes, this.#at.beat) : null
    })
    this.running = $derived(this.view !== null && !this.view.done)

    $effect(() => {
      const s = source()
      untrack(() => {
        if (s.round !== this.#at.round) this.#at = { round: s.round, beat: s.log && !reducedMotion() ? 0 : Infinity }
      })
    })
    $effect(() => {
      const s = source()
      if (!s.log || !this.running || s.round !== this.#at.round) return
      const log = s.log
      const n = this.#at.beat
      const beats = turnBeats(log)
      const timer = setTimeout(
        () => {
          this.#at = { ...this.#at, beat: n + 1 }
          if (n < beats.length) {
            for (const c of turnCues(beats[n], log)) fire({ ...c, id: nextCueId() })
            playCues([...turnSounds(beats[n], log), ...downSounds(log, s.heroes, n)])
          }
        },
        n === 0 ? 0 : holdOf(beats[n - 1], log),
      )
      return () => clearTimeout(timer)
    })

    // However long the turn, it is over by the cap: one timer per turn, keyed by its round, not its beats
    const playing = $derived(this.running ? this.#at.round : null)
    $effect(() => {
      if (playing === null) return
      const timer = setTimeout(() => this.skip(), TURN_CAP_MS)
      return () => clearTimeout(timer)
    })
  }

  skip(): void {
    if (this.running) this.#at = { ...this.#at, beat: Infinity }
  }
}
