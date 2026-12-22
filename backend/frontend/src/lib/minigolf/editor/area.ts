// The two places the course editor lives: the admin tools at #/admin/minigolf, and Create's own at
// #/create/minigolf (behind the minigolf.userCourses.enabled flag; admins reach it too, and edit
// official courses there with a marker). The pages and components are the same; an Area is what differs.
import type { CourseRow } from './course'

export type Area = { base: string; admin: boolean }

export const ADMIN_AREA: Area = { base: '/admin/minigolf', admin: true }
export const PLAYER_AREA: Area = { base: '/create/minigolf', admin: false }

/** Admins use either area; everyone else needs the flag, and only the player area. */
export function mayEdit(area: Area, user: { isAdmin: boolean }, userCoursesOn: boolean): boolean {
  return area.admin ? user.isAdmin : user.isAdmin || userCoursesOn
}

/** The courses the list shows: all of them in the admin area, the player's own in the player area (plus the official ones for an admin, whose new courses are official). */
export const listedCourses = (area: Area, courses: CourseRow[], userId: string, isAdmin = false): CourseRow[] =>
  area.admin ? courses : courses.filter(c => c.ownerUserId === userId || (isAdmin && c.ownerUserId === null))

/** A new or copied hole is official when an admin makes it, or when it goes into an official course (a course may only use its owner's holes, and an official one has none). */
export const makesOfficial = (area: Area, course: { ownerUserId: string | null } | null): boolean =>
  area.admin || course?.ownerUserId === null

/** The `limit reached` refusal as a sentence for the person who hit it. */
export function limitMessage(limit: string, max: number): string {
  switch (limit) {
    case 'courses':
      return `You can have ${max} courses. Delete one to make another.`
    case 'published':
      return `You can have ${max} published courses. Unpublish one first.`
    case 'holes':
      return `You can have ${max} holes. Delete one you don't use to make another.`
    case 'courseHoles':
      return `A course can have ${max} holes at most.`
    default:
      return 'You have reached a limit.'
  }
}
