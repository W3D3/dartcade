import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn(), POST: vi.fn() }))
vi.mock('$lib/api', async importOriginal => ({ ...(await importOriginal<typeof import('$lib/api')>()), api }))

const RateCourse = (await import('$lib/components/minigolf/ratings/RateCourse.svelte')).default
const CourseRating = (await import('$lib/components/minigolf/ratings/CourseRating.svelte')).default
const RatingBreakdown = (await import('$lib/components/minigolf/ratings/RatingBreakdown.svelte')).default

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
  if (app) void unmount(app)
  app = null
  document.body.innerHTML = ''
})
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 0))
  flushSync()
}
const course = (o: object) => ({ data: { id: 'c1', published: { name: 'Olive Links' }, ...o } })
const stars = (n: number) => document.querySelector<HTMLButtonElement>(`button[aria-label="${n} ${n === 1 ? 'star' : 'stars'}"]`)
const prompt = () => document.querySelector('section[aria-label="Rate this course"]')

async function showPrompt(o: object, variant: 'prompt' | 'inline' = 'prompt') {
  api.GET.mockResolvedValue(course(o))
  app = mount(RateCourse, { target: document.body, props: { courseId: 'c1', sessionId: 'g1', variant } })
  await settle()
}

it('asks once per finished game, and Not now remembers it', async () => {
  await showPrompt({ canRate: true, myRating: null })
  expect(prompt()?.textContent).toContain('How was this course?')
  document.querySelector<HTMLButtonElement>('button[aria-label="Not now"]')?.click()
  flushSync()
  expect(prompt()).toBeNull()

  void unmount(app!)
  api.GET.mockClear()
  app = mount(RateCourse, { target: document.body, props: { courseId: 'c1', sessionId: 'g1', variant: 'prompt' } })
  await settle()
  expect(prompt()).toBeNull()
  expect(api.GET).not.toHaveBeenCalled()
})

it('rates with a tap, thanks, and does not ask again for that game', async () => {
  await showPrompt({ canRate: true, myRating: null })
  api.PUT.mockResolvedValue(course({ canRate: true, myRating: 4 }))
  stars(4)?.click()
  await settle()
  expect(api.PUT).toHaveBeenCalledWith('/api/minigolf/courses/{id}/rating', { params: { path: { id: 'c1' } }, body: { stars: 4 } })
  expect(prompt()?.textContent).toContain('Thanks for rating!')
  expect(stars(4)?.getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('minigolf.ratePrompt.g1')).toBe('1')
})

it('says so when the rating could not be saved', async () => {
  await showPrompt({ canRate: true, myRating: null })
  api.PUT.mockResolvedValue({ error: { error: 'not played' } })
  stars(2)?.click()
  await settle()
  expect(prompt()?.textContent).toContain("Couldn't save your rating.")
})

it('does not ask about a course you rated already, may not rate, or while ratings are off', async () => {
  await showPrompt({ canRate: true, myRating: 3 })
  expect(prompt()).toBeNull()
  void unmount(app!)
  await showPrompt({ canRate: false, myRating: null })
  expect(prompt()).toBeNull()
  void unmount(app!)
  await showPrompt({})
  expect(prompt()).toBeNull()
})

it('lets you change your rating on the details page', async () => {
  await showPrompt({ canRate: true, myRating: 3 }, 'inline')
  expect(prompt()?.textContent).toContain('Your rating')
  expect(stars(3)?.getAttribute('aria-pressed')).toBe('true')
  api.PUT.mockResolvedValue(course({ canRate: true, myRating: 5 }))
  stars(5)?.click()
  await settle()
  expect(stars(5)?.getAttribute('aria-pressed')).toBe('true')
  expect(stars(3)?.getAttribute('aria-pressed')).toBe('false')
})

it('shows a card the average with its count, or that there are not enough ratings, and your own stars', () => {
  app = mount(CourseRating, { target: document.body, props: { rating: { average: 4.26, count: 28 }, myRating: 5 } })
  expect(document.body.textContent).toContain('4.3 (28)')
  expect(document.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('4.3 out of 5 stars')
  expect(document.body.textContent).toContain('You: 5')
  void unmount(app)
  app = mount(CourseRating, { target: document.body, props: { rating: null, myRating: null } })
  expect(document.body.textContent).toContain('Not enough ratings yet')
  expect(document.body.textContent).not.toContain('You:')
})

it("shows the author every count, and says others don't see the average yet below three", () => {
  app = mount(RatingBreakdown, { target: document.body, props: { stats: { average: 4.5, count: 2, distribution: [0, 0, 0, 1, 1] } } })
  expect(document.body.textContent).toContain('2 ratings')
  expect(document.querySelector('[aria-label="5 stars: 1"]')).not.toBeNull()
  expect(document.body.textContent).toContain('Other players see the average once 3 people rated it.')
  void unmount(app)
  app = mount(RatingBreakdown, { target: document.body, props: { stats: { average: 4, count: 3, distribution: [0, 0, 1, 1, 1] } } })
  expect(document.body.textContent).toContain('Ratings are anonymous')
})
