import { describe, it, expect, afterEach } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import CreationPreview from '../components/create/CreationPreview.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

describe('CreationPreview', () => {
  it('shows a course with no holes as an icon, with no text and a label for screen readers', () => {
    app = mount(CreationPreview, { target: document.body, props: { preview: { kind: 'holes', holes: [] } } })
    flushSync()
    const box = document.body.querySelector('[role="img"]')!
    expect(box.getAttribute('aria-label')).toBe('No holes yet')
    expect(box.getAttribute('title')).toBe('No holes yet')
    expect(box.querySelector('svg')).not.toBeNull()
    expect(box.textContent.trim()).toBe('')
  })
})
