import type { GameId } from './gameNames.js'

/** The game modes with a page on Stats, in the order of its mode tabs. X01's is the Overview's own page. */
export const STATS_MODES = ['x01', 'atc', 'cricket', 'hilo', 'killer', 'p121', 'bobs27'] as const satisfies readonly GameId[]
export type StatsMode = (typeof STATS_MODES)[number]

export const isStatsMode = (id: string): id is StatsMode => STATS_MODES.some(m => m === id)
