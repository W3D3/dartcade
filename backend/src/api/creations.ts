// The Create page's list (schema/api-v1.yaml, tag create; Create and Create-Phone artboards): the user's
// own missions, minigolf holes and courses, and the missions and courses (with their holes) their
// friends share with them. Behind
// create.enabled (404 while it is off); each kind is empty while its own flag is off for the user.
// Design: docs/superpowers/specs/2026-12-14-create-page.md.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { flagEnabled, loadFlagUser } from '../flags/index.js'
import { listMissions } from '../db/missions.js'
import { draftedHoleIds, getHole, listCourses, listHoles, ownedCourses } from '../db/minigolfCourses.js'
import { viewerOf as missionViewerOf, toCard } from './missions.js'
import { viewerOf as courseViewerOf, ratingsOf, serializeCourse, serializeHoleRow } from './minigolfCourses.js'
import { requireFlag } from './flagGate.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }

async function missionsOf(db: Kysely<Database>, userId: string) {
  if (!(await flagEnabled('missions.enabled', await loadFlagUser(db, userId)))) return { missions: [], sharedMissions: [] }
  const v = await missionViewerOf(db, userId)
  const [mine, friends] = await Promise.all([listMissions(db, v, 'mine'), listMissions(db, v, 'friends')])
  return { missions: mine.map(c => toCard(c, v)), sharedMissions: friends.map(c => toCard(c, v)) }
}

// An admin's own holes and courses, and the official ones (owner null) an admin edits too
async function golfOf(db: Kysely<Database>, userId: string) {
  const v = await courseViewerOf(db, userId)
  if (!v.userCourses) return { holes: [], courses: [], coursePlays: {}, sharedCourses: [], sharedHoles: [] }
  const owners = v.admin ? [v.id, null] : [v.id]
  const byNewest = <T extends { updatedAt: Date }>(rows: T[]) => rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
  const [holes, courses, drafted, readable] = await Promise.all([
    Promise.all(owners.map(ownerId => listHoles(db, { ownerId }))).then(r => byNewest(r.flat())),
    Promise.all(owners.map(ownerId => ownedCourses(db, ownerId))).then(r => byNewest(r.flat())),
    draftedHoleIds(db),
    listCourses(db, v),
  ])
  // The friends' published courses (for friends or everyone) and the holes in them, published content only
  const shared = readable.filter(c => c.ownerUserId !== null && v.friendIds.has(c.ownerUserId) && c.published !== null)
  const holeIds = [...new Set(shared.flatMap(c => c.published?.holeIds ?? []))]
  const [sharedHoles, ratings] = await Promise.all([
    Promise.all(holeIds.map(id => getHole(db, id))).then(rows => rows.flatMap(h => (h?.published ? [h] : []))),
    ratingsOf(
      db,
      v,
      [...courses, ...shared].map(c => c.id),
    ),
  ])
  return {
    holes: holes.map(h => serializeHoleRow(h, v)),
    courses: courses.map(c => serializeCourse(c, v, drafted, ratings)),
    coursePlays: Object.fromEntries(courses.map(c => [c.id, c.plays])),
    sharedCourses: shared.map(c => serializeCourse(c, v, drafted, ratings)),
    sharedHoles: sharedHoles.map(h => serializeHoleRow(h, v)),
  }
}

export function creationsApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts

  app.get<Route<'listCreations'>>('/api/creations', { preValidation: requireAuth, schema: fromSpec('listCreations') }, async req => {
    await requireFlag(db, 'create.enabled', req.userId)
    const [missions, golf] = await Promise.all([missionsOf(db, req.userId), golfOf(db, req.userId)])
    return { ...missions, ...golf }
  })

  done()
}
