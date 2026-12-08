// WLED devices paired to a board, and the board's lights master switch (#135).
import type { Kysely } from 'kysely'
import { ulid } from 'ulid'
import type { Database } from './schema.js'
import { DEFAULT_PROFILE, DEFAULT_SEAT_COLORS, ruleKey } from '../shared/lights/profile.js'
import { changedRule, resetBlocked } from '../shared/lights/reset.js'
import type { EffectChange, Profile, Rule, SegmentMode } from '../shared/lights/types.js'

export type WledDeviceRow = {
  id: string
  board_id: string
  mac: string
  name: string
  host: string
  leds: number
  version: string
  segments: number
  segment_mode: SegmentMode
  max_bri: number
  created_at: Date
}
export type NewWledDevice = Omit<WledDeviceRow, 'id' | 'created_at'>

export async function listWledDevices(db: Kysely<Database>, boardId: string): Promise<WledDeviceRow[]> {
  return db.selectFrom('wled_devices').selectAll().where('board_id', '=', boardId).orderBy('created_at').orderBy('id').execute()
}

/** Throws on a duplicate (board_id, mac). */
export async function insertWledDevice(db: Kysely<Database>, d: NewWledDevice): Promise<WledDeviceRow> {
  return db
    .insertInto('wled_devices')
    .values({ id: ulid(), ...d })
    .returningAll()
    .executeTakeFirstOrThrow()
}

export async function updateWledDevice(
  db: Kysely<Database>,
  boardId: string,
  id: string,
  patch: Partial<Pick<WledDeviceRow, 'name' | 'segment_mode' | 'max_bri'>>,
): Promise<WledDeviceRow | undefined> {
  return db.updateTable('wled_devices').set(patch).where('id', '=', id).where('board_id', '=', boardId).returningAll().executeTakeFirst()
}

export async function deleteWledDevice(db: Kysely<Database>, boardId: string, id: string): Promise<boolean> {
  const result = await db.deleteFrom('wled_devices').where('id', '=', id).where('board_id', '=', boardId).executeTakeFirst()
  return result.numDeletedRows > 0n
}

/** Refreshes a board's devices from a WLED scan, by MAC. True if any row changed. */
export async function rehostWledDevices(
  db: Kysely<Database>,
  boardId: string,
  found: { mac: string; host: string; version: string; leds: number; segments: number }[],
): Promise<boolean> {
  let changed = false
  for (const f of found) {
    const result = await db
      .updateTable('wled_devices')
      .set({ host: f.host, version: f.version, leds: f.leds, segments: f.segments })
      .where('board_id', '=', boardId)
      .where('mac', '=', f.mac)
      .where(eb =>
        eb.or([eb('host', '!=', f.host), eb('version', '!=', f.version), eb('leds', '!=', f.leds), eb('segments', '!=', f.segments)]),
      )
      .executeTakeFirst()
    if (result.numUpdatedRows > 0n) changed = true
  }
  return changed
}

export async function getLightsEnabled(db: Kysely<Database>, boardId: string): Promise<boolean> {
  const row = await db.selectFrom('boards').select('lights_enabled').where('id', '=', boardId).executeTakeFirst()
  return row?.lights_enabled ?? true
}

export async function setLightsEnabled(db: Kysely<Database>, boardId: string, enabled: boolean): Promise<void> {
  await db.updateTable('boards').set({ lights_enabled: enabled }).where('id', '=', boardId).execute()
}

/** Whether the board resets after the light effects that ask for it. */
export async function getLightReset(db: Kysely<Database>, boardId: string): Promise<boolean> {
  const row = await db.selectFrom('boards').select('light_reset').where('id', '=', boardId).executeTakeFirst()
  return row?.light_reset ?? true
}

export async function setLightReset(db: Kysely<Database>, boardId: string, on: boolean): Promise<void> {
  await db.updateTable('boards').set({ light_reset: on }).where('id', '=', boardId).execute()
}

/** A profile as the lights use it: the built-in one, or one of the player's own. */
export type BoardProfile = Profile & { builtIn: boolean }

export const BUILT_IN_PROFILE_ID = DEFAULT_PROFILE.id

/** Null goes back to the built-in colours. */
export async function setSeatColors(db: Kysely<Database>, boardId: string, colors: string[] | null): Promise<void> {
  await db
    .updateTable('boards')
    .set({ light_seat_colors: colors && JSON.stringify(colors) })
    .where('id', '=', boardId)
    .execute()
}

/** What the board's lights run: the profile it selected, else the built-in one with the board's own seat colours. */
export async function getBoardProfile(db: Kysely<Database>, boardId: string): Promise<BoardProfile> {
  const row = await db
    .selectFrom('boards')
    .leftJoin('light_profiles', 'light_profiles.id', 'boards.light_profile_id')
    .select([
      'boards.light_seat_colors as boardColors',
      'boards.light_effect_overrides as overrides',
      'light_profiles.id as profileId',
      'light_profiles.name as name',
      'light_profiles.seat_colors as seatColors',
      'light_profiles.rules as rules',
    ])
    .where('boards.id', '=', boardId)
    .executeTakeFirst()
  if (row?.profileId && row.name && row.seatColors && row.rules) {
    return { id: row.profileId, name: row.name, seatColors: row.seatColors, rules: row.rules, builtIn: false }
  }
  const overrides = row?.overrides ?? {}
  return {
    ...DEFAULT_PROFILE,
    seatColors: row?.boardColors ?? DEFAULT_SEAT_COLORS,
    rules: DEFAULT_PROFILE.rules.map(r => changedRule(r, overrides[ruleKey(r)] ?? {})),
    builtIn: true,
  }
}

/** Changes the effect at `index` of the profile the board runs: for the built-in profile as an override on the board, for one
 *  of the player's own in its rules. `not found`: the profile has no such effect; `cannot reset`: the effect plays while
 *  the board isn't clear. */
export async function setEffect(
  db: Kysely<Database>,
  boardId: string,
  index: number,
  change: EffectChange,
): Promise<'ok' | 'not found' | 'cannot reset'> {
  return db.transaction().execute(trx => changeEffect(trx, boardId, index, change))
}

/** `setEffect` inside its transaction: the board's row, and its own profile's, stay locked from the read to the write, so
 *  two changes sent at once (the effects list doesn't wait for one before the next) both land. */
async function changeEffect(
  db: Kysely<Database>,
  boardId: string,
  index: number,
  change: EffectChange,
): Promise<'ok' | 'not found' | 'cannot reset'> {
  const board = await db.selectFrom('boards').select('light_profile_id').where('id', '=', boardId).forUpdate().executeTakeFirst()
  if (board?.light_profile_id)
    await db.selectFrom('light_profiles').select('id').where('id', '=', board.light_profile_id).forUpdate().execute()
  const profile = await getBoardProfile(db, boardId)
  const rule = Number.isInteger(index) ? profile.rules.at(index) : undefined
  if (index < 0 || !rule) return 'not found'
  if (change.resetAfterMs != null && resetBlocked(rule.when.trigger) !== null) return 'cannot reset'
  if (!profile.builtIn) {
    const rules = profile.rules.map((r, i) => (i === index ? changedRule(r, change) : r))
    await db
      .updateTable('light_profiles')
      .set({ rules: JSON.stringify(rules) })
      .where('id', '=', profile.id)
      .execute()
    return 'ok'
  }
  // Only a difference from the shipped effect is kept, so a later change of a default still reaches a board that changed
  // the effect and changed it back; no overrides left is null
  const shipped = DEFAULT_PROFILE.rules[index]
  const key = ruleKey(shipped)
  const row = await db.selectFrom('boards').select('light_effect_overrides').where('id', '=', boardId).executeTakeFirst()
  const { [key]: old, ...others } = row?.light_effect_overrides ?? {}
  const next = { ...old, ...change }
  const diff: EffectChange = {
    ...(next.enabled !== undefined && next.enabled !== shipped.enabled && { enabled: next.enabled }),
    ...(next.resetAfterMs !== undefined &&
      (next.resetAfterMs ?? undefined) !== shipped.resetAfterMs && { resetAfterMs: next.resetAfterMs }),
  }
  const all = Object.keys(diff).length ? { ...others, [key]: diff } : others
  await db
    .updateTable('boards')
    .set({ light_effect_overrides: Object.keys(all).length ? JSON.stringify(all) : null })
    .where('id', '=', boardId)
    .execute()
  return 'ok'
}

export type LightProfileRow = { id: string; owner_user_id: string; name: string; seat_colors: string[]; rules: Rule[] }

export async function listLightProfiles(db: Kysely<Database>, userId: string): Promise<LightProfileRow[]> {
  return db.selectFrom('light_profiles').selectAll().where('owner_user_id', '=', userId).orderBy('created_at').orderBy('id').execute()
}

export async function insertLightProfile(
  db: Kysely<Database>,
  p: { ownerUserId: string; name: string; seatColors: readonly string[]; rules: readonly Rule[] },
): Promise<LightProfileRow> {
  return db
    .insertInto('light_profiles')
    .values({
      id: ulid(),
      owner_user_id: p.ownerUserId,
      name: p.name,
      seat_colors: JSON.stringify(p.seatColors),
      rules: JSON.stringify(p.rules),
    })
    .returning(['id', 'owner_user_id', 'name', 'seat_colors', 'rules'])
    .executeTakeFirstOrThrow()
}

/** Renames one of the player's profiles or replaces its rules. False if they have no such profile; throws on a taken name. */
export async function updateLightProfile(
  db: Kysely<Database>,
  userId: string,
  profileId: string,
  p: { name?: string; rules?: readonly Rule[] },
): Promise<boolean> {
  const result = await db
    .updateTable('light_profiles')
    .set({ ...(p.name !== undefined && { name: p.name }), ...(p.rules && { rules: JSON.stringify(p.rules) }) })
    .where('id', '=', profileId)
    .where('owner_user_id', '=', userId)
    .executeTakeFirst()
  return result.numUpdatedRows > 0n
}

/** The boards that run this profile. */
export async function boardsUsingProfile(db: Kysely<Database>, profileId: string): Promise<string[]> {
  const rows = await db.selectFrom('boards').select('id').where('light_profile_id', '=', profileId).execute()
  return rows.map(r => r.id)
}

/** True if the player had such a profile. Boards using it go back to the built-in one (the FK). */
export async function deleteLightProfile(db: Kysely<Database>, userId: string, profileId: string): Promise<boolean> {
  const result = await db.deleteFrom('light_profiles').where('id', '=', profileId).where('owner_user_id', '=', userId).executeTakeFirst()
  return result.numDeletedRows > 0n
}

/** Null selects the built-in profile. */
export async function setBoardProfile(db: Kysely<Database>, boardId: string, profileId: string | null): Promise<void> {
  await db.updateTable('boards').set({ light_profile_id: profileId }).where('id', '=', boardId).execute()
}

export async function setProfileSeatColors(db: Kysely<Database>, profileId: string, colors: readonly string[]): Promise<void> {
  await db
    .updateTable('light_profiles')
    .set({ seat_colors: JSON.stringify(colors) })
    .where('id', '=', profileId)
    .execute()
}

/** The owner of a board; null when the board is gone. */
export async function boardOwner(db: Kysely<Database>, boardId: string): Promise<string | null> {
  const row = await db.selectFrom('boards').select('owner_user_id').where('id', '=', boardId).executeTakeFirst()
  return row?.owner_user_id ?? null
}

/** Every board that has at least one paired WLED. */
export async function boardsWithWledDevices(db: Kysely<Database>): Promise<string[]> {
  const rows = await db.selectFrom('wled_devices').select('board_id').distinct().execute()
  return rows.map(r => r.board_id)
}
