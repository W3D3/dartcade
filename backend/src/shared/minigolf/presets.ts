// Preset values the hole editor offers, so holes stay consistent without typing raw numbers.

/** Cup radius, mm. */
export const CUP = { standard: 80, beginner: 110 }
/** Bumper radius, mm. */
export const BUMPER_R = { S: 40, M: 60, L: 80 }
/** Bounce, 0..1. */
export const BOUNCE = { soft: 0.6, normal: 0.85, strong: 0.95 }
/** Wall thickness, mm. */
export const WALL = { thin: 12, normal: 20 }
/** A new bridge, mm: wide enough to aim along, high enough to roll under, ramps a firm putt climbs. */
export const BRIDGE = { width: 160, height: 120, ramp: 400 }
/** A new loop's radius, mm: a firm putt from a metre or so gets round. */
export const LOOP = { radius: 120 }
/** A new zone's width, mm: a lane's worth. */
export const ZONE = { width: 300 }
/** The editor's snap grid, mm. */
export const GRID = 50
