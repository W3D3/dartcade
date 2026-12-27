// A finished bomb's result (Defuse-Defused, Defuse-Boom): how long each wire took and the lines around it.
import type { DefuseGame } from '$lib/api/game-ws'
import { fmtClock } from '../missions/view.js'

type Game = Pick<DefuseGame, 'wires' | 'elapsedMs' | 'outcome' | 'boom'>
/** What the times need: the details page's wires have no live state, and it has no clock times. */
type Timed = { wires: readonly { cutAt: number | null }[] } & Partial<Pick<Game, 'elapsedMs' | 'outcome' | 'boom'>>

/** The time on each wire (ms): from the cut before it to its own cut, the boom's wire to the end; null for one not reached. */
export function wireTimes(g: Timed): (number | null)[] {
  const end = g.outcome === 'boom' ? (g.elapsedMs ?? null) : null
  let from = 0
  return g.wires.map((w, i) => {
    if (w.cutAt !== null) {
      const t = w.cutAt - from
      from = w.cutAt
      return t
    }
    return i === g.boom?.wire && end !== null ? Math.max(0, end - from) : null
  })
}

/** The fastest and slowest of the wires that were cut (indices); null unless two or more were, so a lone wire isn't both. */
export function extremes(
  times: (number | null)[],
  wires: readonly { cutAt: number | null }[],
): { fastest: number | null; slowest: number | null } {
  const cut = times.flatMap((t, i) => (t !== null && wires[i].cutAt !== null ? [{ t, i }] : []))
  if (cut.length < 2) return { fastest: null, slowest: null }
  const by = cut.toSorted((a, b) => a.t - b.t)
  return { fastest: by[0].i, slowest: by[by.length - 1].i }
}

/** Boom's "Where the time went": the wires cut together, then the wire it went off on with its busts. */
export function timeWent(g: Game): { cut: string | null; boom: string | null } {
  const times = wireTimes(g)
  const cut = g.wires.filter(w => w.cut).length
  const at = g.boom?.wire ?? null
  const cutMs = times.slice(0, cut).reduce<number>((n, t) => n + (t ?? 0), 0)
  const busts = at === null ? 0 : g.wires[at].busts
  return {
    cut: cut > 0 ? `Wires 1–${cut} · ${fmtClock(cutMs)}` : null,
    boom:
      at === null ? null : `Wire ${at + 1} · ${fmtClock(times[at] ?? 0)}${busts > 0 ? `, ${busts} ${busts === 1 ? 'bust' : 'busts'}` : ''}`,
  }
}

/** "4 seconds left on the clock", "1:12 left on the clock" */
export const leftLine = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  return s < 60 ? `${s} ${s === 1 ? 'second' : 'seconds'} left on the clock` : `${fmtClock(ms)} left on the clock`
}
