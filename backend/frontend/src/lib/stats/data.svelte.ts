// A Stats page's numbers (GET /api/stats/<mode>), kept per request while the page is open: going back
// to a mode or range shows its numbers at once, and while new ones load the last ones stay on screen.
// The latest request wins; one still on the way when another starts is aborted.
import {
  api,
  type AtcStats,
  type Bobs27Stats,
  type CricketStats,
  type HiloStats,
  type KillerStats,
  type P121Stats,
  type StatsPeriod,
  type X01Stats,
} from '$lib/api'
import type { operations } from '$lib/api/schema'
import type { StatsMode } from '$shared/statsModes'
import { SvelteMap } from 'svelte/reactivity'

export type X01Query = NonNullable<operations['getX01Stats']['parameters']['query']>
type Queries = { x01: X01Query } & { [M in Exclude<StatsMode, 'x01'>]: { range: StatsPeriod } }
type Answers = {
  x01: X01Stats
  atc: AtcStats
  cricket: CricketStats
  hilo: HiloStats
  killer: KillerStats
  p121: P121Stats
  bobs27: Bobs27Stats
}

export type StatsRequest = { [M in StatsMode]: { mode: M; query: Queries[M] } }[StatsMode]
export type LoadedStats = { [M in StatsMode]: { mode: M; stats: Answers[M] } }[StatsMode]

// One entry per mode, so a new mode fails typecheck until its page can load
type Fetcher<M extends StatsMode> = (query: Queries[M], signal: AbortSignal) => Promise<Extract<LoadedStats, { mode: M }> | undefined>
const FETCHERS: { [M in StatsMode]: Fetcher<M> } = {
  x01: async (query, signal) => {
    const { data } = await api.GET('/api/stats/x01', { params: { query }, signal })
    return data && { mode: 'x01', stats: data }
  },
  atc: async (query, signal) => {
    const { data } = await api.GET('/api/stats/atc', { params: { query }, signal })
    return data && { mode: 'atc', stats: data }
  },
  cricket: async (query, signal) => {
    const { data } = await api.GET('/api/stats/cricket', { params: { query }, signal })
    return data && { mode: 'cricket', stats: data }
  },
  hilo: async (query, signal) => {
    const { data } = await api.GET('/api/stats/hilo', { params: { query }, signal })
    return data && { mode: 'hilo', stats: data }
  },
  killer: async (query, signal) => {
    const { data } = await api.GET('/api/stats/killer', { params: { query }, signal })
    return data && { mode: 'killer', stats: data }
  },
  p121: async (query, signal) => {
    const { data } = await api.GET('/api/stats/p121', { params: { query }, signal })
    return data && { mode: 'p121', stats: data }
  },
  bobs27: async (query, signal) => {
    const { data } = await api.GET('/api/stats/bobs27', { params: { query }, signal })
    return data && { mode: 'bobs27', stats: data }
  },
}

const fetchStats = <M extends StatsMode>(req: { mode: M; query: Queries[M] }, signal: AbortSignal) => FETCHERS[req.mode](req.query, signal)

export class StatsData {
  /** The numbers on screen: the last that arrived, kept while the next ones load. */
  shown = $state<LoadedStats | null>(null)
  loading = $state(false)
  failed = $state(false)
  #cache = new SvelteMap<string, LoadedStats>()
  #abort: AbortController | null = null
  #pending: string | null = null

  load(req: StatsRequest): void {
    const key = JSON.stringify(req)
    if (key === this.#pending) return
    this.#abort?.abort()
    this.#pending = null
    this.failed = false
    const hit = this.#cache.get(key)
    if (hit) {
      this.shown = hit
      this.loading = false
      return
    }
    const abort = (this.#abort = new AbortController())
    this.#pending = key
    this.loading = true
    void fetchStats(req, abort.signal)
      .catch(() => undefined)
      .then(loaded => {
        if (abort.signal.aborted) return
        this.#pending = null
        this.loading = false
        if (loaded === undefined) {
          this.failed = true
          return
        }
        this.#cache.set(key, loaded)
        this.shown = loaded
      })
  }
}
