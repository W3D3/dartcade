// The time source of the effect layer. The game never makes one (FxLayer runs its own requestAnimationFrame
// loop); the animation lab makes one so it can slow, pause and step the effects frame by frame: it pumps
// the clock from its single frame loop and everything the lab plays (effects, popup beats, timers) reads it.

/** One frame at 60 fps, what Step advances by. */
export const STEP = 1 / 60

type Timer = { at: number; fn: () => void }

export class FxClock {
  speed = 1
  paused = false
  /** Scaled seconds since the last reset. */
  time = 0
  /** Frames advanced since the last reset. */
  frame = 0
  #pending = 0
  #timers: Timer[] = []
  readonly #listeners = new Set<(dt: number) => void>()

  /** Calls `fn(dt)` on every frame; returns the stop. */
  listen(fn: (dt: number) => void): () => void {
    this.#listeners.add(fn)
    return () => void this.#listeners.delete(fn)
  }

  /** Runs `fn` after `ms` of scaled time; returns the cancel. */
  after(ms: number, fn: () => void): () => void {
    const t = { at: this.time + ms / 1000, fn }
    this.#timers.push(t)
    return () => void (this.#timers = this.#timers.filter(x => x !== t))
  }

  /** The next pump advances one 1/60 s frame, also while paused. */
  step(): void {
    this.#pending++
  }

  /** Real seconds passed: advances `dt * speed` (nothing while paused) and then every pending step. */
  pump(realDt: number): void {
    if (!this.paused) this.#advance(realDt * this.speed)
    for (; this.#pending > 0; this.#pending--) this.#advance(STEP)
  }

  /** Back to zero with no timer left (the listeners are their owners'). */
  reset(): void {
    this.time = 0
    this.frame = 0
    this.#pending = 0
    this.#timers = []
  }

  get idle(): boolean {
    return this.#timers.length === 0
  }

  get listeners(): number {
    return this.#listeners.size
  }

  #advance(dt: number): void {
    this.time += dt
    this.frame++
    const due = this.#timers.filter(t => t.at <= this.time).sort((a, b) => a.at - b.at)
    this.#timers = this.#timers.filter(t => !due.includes(t))
    for (const t of due) t.fn()
    for (const l of [...this.#listeners]) l(dt)
  }
}
