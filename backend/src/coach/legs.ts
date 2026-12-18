// Reads over coach_legs for the coach page: the counts strip, the filtered/paged leg list and one
// leg's stored review. A game a moderator invalidated after its rows were built stays out of both
// (coach_legs isn't cleaned up on invalidation, so every read joins game_sessions to check).
import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { ConfigSchema } from '../db/history.js'
import { legDoubles, type LegReview, type SkillGrade } from '../shared/coach/review.js'
import { type CoachCursor } from './cursor.js'
import { COACH_VERSION, currentTarget } from './store.js'

export type CoachLegFilter = 'all' | 'lost' | 'ranked' | 'missedDoubles' | 'badSetups' | 'lowVisits'
export type CoachLegRow = {
  gameId: string
  leg: number
  finishedAt: Date
  opponents: string[]
  won: boolean
  darts: number
  average: number | null
  lowVisits: number
  badSetups: number
  missedDoubles: number
  clean: boolean
  /** The leg's skill letters, as its review graded them */
  grades: { scoring: SkillGrade['grade']; setup: SkillGrade['grade']; doubling: SkillGrade['grade'] }
  /** The game's: its config (for its rules line), whether the user won it (null without a place),
   *  whether it was ranked, its lobby's name, and the legs of it the user threw in and won,
   *  whatever the filter */
  config: Record<string, unknown>
  ranked: boolean
  lobby: string | null
  gameWon: boolean | null
  legsWon: number
  legsPlayed: number
}
export type CoachLegCounts = {
  legs: number
  lowVisits: number
  badSetups: number
  dartsAtDouble: number
  checkouts: number
  cleanLegs: number
}

/** Legs over the last 50 stored legs, not invalidated. */
const COUNTS_WINDOW = 50
const PAGE_SIZE = 40

function base(db: Kysely<Database>, userId: string) {
  return (
    db
      .selectFrom('coach_legs as cl')
      .innerJoin('game_sessions as gs', 'gs.id', 'cl.game_id')
      // A stale row (its game built by another COACH_VERSION, or graded for a coach target the player
      // no longer has) is missing until the game is rebuilt, in every read
      .innerJoin('coach_games as cg', join => join.onRef('cg.game_id', '=', 'cl.game_id').on('cg.version', '=', COACH_VERSION))
      .where('cl.user_id', '=', userId)
      .where('cl.target', '=', currentTarget)
      .where('gs.invalidated_at', 'is', null)
  )
}

/** Counts over the user's 50 most recent stored legs (finished_at desc), and when the newest of
 *  them finished; null counts and updatedAt when the user has none. */
export async function coachLegsSummary(db: Kysely<Database>, userId: string): Promise<{ counts: CoachLegCounts; updatedAt: Date | null }> {
  const rows = await base(db, userId)
    .select(['cl.finished_at', 'cl.low_visits', 'cl.bad_setups', 'cl.missed_doubles', 'cl.won', 'cl.clean'])
    .orderBy('cl.finished_at', 'desc')
    .orderBy('cl.game_id', 'desc')
    .orderBy('cl.leg', 'desc')
    .limit(COUNTS_WINDOW)
    .execute()
  const doubles = rows.map(r => legDoubles({ missedDoubles: r.missed_doubles }, r.won))
  return {
    counts: {
      legs: rows.length,
      lowVisits: rows.reduce((s, r) => s + r.low_visits, 0),
      badSetups: rows.reduce((s, r) => s + r.bad_setups, 0),
      dartsAtDouble: doubles.reduce((s, d) => s + d.darts, 0),
      checkouts: doubles.reduce((s, d) => s + d.checkouts, 0),
      cleanLegs: rows.filter(r => r.clean).length,
    },
    updatedAt: rows[0]?.finished_at ?? null,
  }
}

/** A page of up to 40 of the user's legs, newest first, filtered server-side; `next` is the next
 *  page's cursor, or null past the last one. */
export async function coachLegsPage(
  db: Kysely<Database>,
  userId: string,
  filter: CoachLegFilter,
  after: CoachCursor | null,
): Promise<{ rows: CoachLegRow[]; next: CoachCursor | null }> {
  const grade = (skill: keyof LegReview['skills']) => sql<SkillGrade['grade']>`cl.review #>> ${`{skills,${skill},grade}`}`
  let q = base(db, userId)
    .leftJoin('lobbies as l', 'l.id', 'gs.lobby_id')
    .select(eb => {
      // The user's legs of this leg's game, whatever the filter
      const gameLegs = () =>
        eb.selectFrom('coach_legs as g').whereRef('g.game_id', '=', 'cl.game_id').whereRef('g.user_id', '=', 'cl.user_id')
      return [
        'gs.config',
        'cl.ranked',
        'l.name as lobby',
        grade('scoring').as('scoring'),
        grade('setup').as('setup'),
        grade('doubling').as('doubling'),
        eb
          .selectFrom('game_players as gp')
          .select('gp.placement')
          .whereRef('gp.session_id', '=', 'cl.game_id')
          .whereRef('gp.seat', '=', 'cl.seat')
          .as('placement'),
        gameLegs()
          .select(e => e.fn.countAll<string>().as('n'))
          .as('legs_played'),
        gameLegs()
          .where('g.won', '=', true)
          .select(e => e.fn.countAll<string>().as('n'))
          .as('legs_won'),
        'cl.game_id',
        'cl.leg',
        'cl.finished_at',
        'cl.opponents',
        'cl.won',
        'cl.darts',
        'cl.average',
        'cl.low_visits',
        'cl.bad_setups',
        'cl.missed_doubles',
        'cl.clean',
      ]
    })
  if (filter === 'lost') q = q.where('cl.won', '=', false)
  else if (filter === 'ranked') q = q.where('cl.ranked', '=', true)
  else if (filter === 'missedDoubles') q = q.where('cl.missed_doubles', '>', 0)
  else if (filter === 'badSetups') q = q.where('cl.bad_setups', '>', 0)
  else if (filter === 'lowVisits') q = q.where('cl.low_visits', '>', 0)
  if (after) {
    const a = after
    q = q.where(eb =>
      eb.or([
        eb('cl.finished_at', '<', a.finishedAt),
        eb.and([eb('cl.finished_at', '=', a.finishedAt), eb('cl.game_id', '<', a.gameId)]),
        eb.and([eb('cl.finished_at', '=', a.finishedAt), eb('cl.game_id', '=', a.gameId), eb('cl.leg', '<', a.leg)]),
      ]),
    )
  }
  const rows = await q
    .orderBy('cl.finished_at', 'desc')
    .orderBy('cl.game_id', 'desc')
    .orderBy('cl.leg', 'desc')
    .limit(PAGE_SIZE + 1)
    .execute()
  const page = rows.slice(0, PAGE_SIZE)
  const last = page.at(-1)
  return {
    rows: page.map(r => ({
      gameId: r.game_id,
      leg: r.leg,
      finishedAt: r.finished_at,
      opponents: r.opponents,
      won: r.won,
      darts: r.darts,
      average: r.average,
      lowVisits: r.low_visits,
      badSetups: r.bad_setups,
      missedDoubles: r.missed_doubles,
      clean: r.clean,
      grades: { scoring: r.scoring, setup: r.setup, doubling: r.doubling },
      config: ConfigSchema.parse(r.config),
      ranked: r.ranked,
      lobby: r.lobby,
      gameWon: r.placement === null ? null : r.placement === 1,
      legsWon: Number(r.legs_won),
      legsPlayed: Number(r.legs_played),
    })),
    next: rows.length > PAGE_SIZE && last ? { finishedAt: last.finished_at, gameId: last.game_id, leg: last.leg } : null,
  }
}

export type CoachLegDetail = {
  review: LegReview
  opponents: string[]
  context: string
  finishedAt: Date
  won: boolean
  winnerName: string | null
  winnerDarts: number | null
}

/** One of the user's own stored legs, or null (another user's leg, none, or a stale one). The leg's winner (coach/store.ts's
 *  build-time lookup in the match detail) comes straight off the row. */
export async function getCoachLeg(db: Kysely<Database>, userId: string, gameId: string, leg: number): Promise<CoachLegDetail | null> {
  const row = await base(db, userId)
    .where('cl.game_id', '=', gameId)
    .where('cl.leg', '=', leg)
    .select(['cl.review', 'cl.opponents', 'cl.context', 'cl.finished_at', 'cl.won', 'cl.winner_name', 'cl.winner_darts'])
    .executeTakeFirst()
  if (!row) return null
  return {
    review: row.review,
    opponents: row.opponents,
    context: row.context,
    finishedAt: row.finished_at,
    won: row.won,
    winnerName: row.winner_name,
    winnerDarts: row.winner_darts,
  }
}
