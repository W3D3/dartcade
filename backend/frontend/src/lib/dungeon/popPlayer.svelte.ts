// Plays the open visit's darts as they land (lib/dungeon/pop.ts), beat by beat. A dart added to the
// same visit (`key`) plays on from where the queue is; with more than one dart still to land the
// beats run faster (CATCH_UP), so nothing is dropped and input never waits. A dart changed or taken
// back (a correction, Undo), a visit opened mid-way (a reload) and skip() snap to the end without
// replaying; reduced motion always does. `pop` is what the screen shows, `cue` the pixel effect the
// last beat fired. Create it in a component's script.
import { untrack } from 'svelte'
import type { DungeonTrace } from '$lib/api/game-ws'
import { nextCueId, reducedMotion, type FxCue } from './fx/effects'
import { beatSounds } from './audio/cues'
import { playCues } from './audio/session.svelte'
import { BEAT_MS, CATCH_UP, beatsOf, fxOf, popAt, signature } from './pop'

type At = { key: string; sig: string[]; beat: number; end: number }

// Where the queue goes when the trace changes: a dart added plays on (popping at once if the queue was
// idle), a new visit's first dart starts it, anything else (a correction, Undo, a reload mid-visit,
// reduced motion) is shown as it ends
function nextBeat(at: At, key: string, sig: string[], end: number, darts: number): number {
  if (reducedMotion()) return end
  const grew = at.key === key && at.sig.every((x, i) => sig[i] === x)
  if (grew) return at.beat >= at.end && end > at.end ? at.end : at.beat
  return at.key !== key && darts === 1 ? 1 : end
}

export class PopPlayer {
  #at = $state<At>({ key: '', sig: [], beat: 0, end: 0 })
  #shownAt = 0
  cue = $state<FxCue | null>(null)
  readonly pop
  readonly running
  readonly #source

  constructor(source: () => { trace: DungeonTrace; key: string } | null) {
    this.#source = source
    this.pop = $derived.by(() => {
      const s = source()
      return s && this.#at.key === s.key ? popAt(s.trace, this.#at.beat) : null
    })
    this.running = $derived(this.pop !== null && !this.pop.done)

    $effect(() => {
      const s = source()
      untrack(() => {
        if (!s) return
        const sig = signature(s.trace)
        const at = this.#at
        const end = beatsOf(s.trace).length + 1
        const beat = nextBeat(at, s.key, sig, end, s.trace.darts.length)
        // A new visit's first dart, or one after an idle queue, pops at once instead of on a timer: its sound too
        const starts = at.key !== s.key || (at.beat >= at.end && end > at.end)
        if (starts && beat < end) playCues(beatSounds(beatsOf(s.trace)[beat - 1], s.trace))
        // A beat shown now holds from now; an idle queue that grew shows the new dart's pop at the same
        // count (the old end), so that counts as shown now too
        if (beat !== at.beat || (at.beat >= at.end && end > at.end)) this.#shownAt = performance.now()
        this.#at = { key: s.key, sig, beat, end }
      })
    })

    $effect(() => {
      const s = source()
      if (!s || !this.running || this.#at.key !== s.key || this.#at.beat === 0) return
      const n = this.#at.beat
      const beats = beatsOf(s.trace)
      const behind = beats.slice(n).filter(b => b.kind === 'land').length > 1
      const hold = BEAT_MS[beats[n - 1].kind] * (behind ? CATCH_UP : 1)
      // The hold counts from when the last beat showed, so a dart landing meanwhile doesn't restart it
      const wait = Math.max(0, hold - (performance.now() - this.#shownAt))
      const timer = setTimeout(() => {
        this.#shownAt = performance.now()
        this.#at = { ...this.#at, beat: n + 1 }
        const fx = n < beats.length ? fxOf(beats[n], s.trace) : null
        if (fx) this.cue = { ...fx, id: nextCueId() }
        if (n < beats.length) playCues(beatSounds(beats[n], s.trace))
      }, wait)
      return () => clearTimeout(timer)
    })
  }

  /** To the end of what landed so far; a dart thrown after it still plays. */
  skip(): void {
    const s = this.#source()
    if (s && this.running) this.#at = { ...this.#at, beat: beatsOf(s.trace).length + 1 }
  }
}
