// The boss's last dart ends the run at once (the engine wins the fight mid-visit), so the result would
// replace the battle screen before the kill, its numbers and its effects played. While the run has just
// been won, `game` is the boss fight as it was (the run's own snapshot with the last boss battle in it),
// for the battle screen to play the deciding visit out; release() (the screen settled, or a tap skipped
// it) or HOLD_MS lets the result show. Create it in a component's script.
import type { DungeonGame } from '$lib/api/game-ws'

const HOLD_MS = 8000

type Battle = NonNullable<DungeonGame['battle']>

export class BossFinale {
  #last = $state<{ cleared: number; battle: Battle } | null>(null)
  #released = $state(false)
  readonly game: (DungeonGame & { battle: Battle }) | null

  constructor(source: () => DungeonGame | null) {
    $effect(() => {
      const g = source()
      if (g?.phase !== 'battle' || g.battle?.room !== 'boss') return
      this.#last = { cleared: g.cleared, battle: g.battle }
      this.#released = false
    })
    this.game = $derived.by(() => {
      const g = source()
      const last = this.#last
      return g?.phase === 'ended' && g.outcome === 'victory' && last?.cleared === g.cleared - 1 && !this.#released
        ? { ...g, phase: 'battle' as const, cleared: last.cleared, battle: last.battle }
        : null
    })
    const holding = $derived(this.game !== null)
    $effect(() => {
      if (!holding) return
      const t = setTimeout(() => this.release(), HOLD_MS)
      return () => clearTimeout(t)
    })
  }

  release(): void {
    this.#released = true
  }
}
