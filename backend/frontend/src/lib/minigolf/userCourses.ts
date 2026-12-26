import { derived, type Readable } from 'svelte/store'
import { api } from '$lib/api'
import { flag } from '$lib/flags'
import { currentUser } from '$lib/auth'
import { hrefs } from '$lib/routes'
import { userCourseCards, type CourseCard } from './editor/course'

const none: CourseCard[] = []

/** The published courses players made, for the viewer: empty while the flag is off. Read on first use, then kept while subscribed. */
export const userCourses: Readable<CourseCard[]> = derived(
  flag('minigolf.userCourses.enabled'),
  (on, set) => {
    set(none)
    if (!on) return
    void api.GET('/api/minigolf/courses').then(res => {
      if (res.data) set(userCourseCards(res.data.courses))
    })
  },
  none,
)

/** Where Build a course goes: an admin's courses are the official ones; null when the player can't make courses. */
export const buildCourseHref: Readable<string | null> = derived([currentUser, flag('minigolf.userCourses.enabled')], ([user, on]) =>
  user?.isAdmin ? hrefs.adminMinigolfCourses() : on ? hrefs.minigolfCourses() : null,
)
