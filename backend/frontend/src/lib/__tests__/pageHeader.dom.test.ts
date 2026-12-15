import { describe, it, expect, afterEach } from 'vitest'
import { createRawSnippet, flushSync, mount, unmount, type ComponentProps } from 'svelte'
import PageHeader from '../components/PageHeader.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

function render(props: ComponentProps<typeof PageHeader>) {
  app = mount(PageHeader, { target: document.body, props })
  flushSync()
  return document.body
}

describe('PageHeader', () => {
  it('is a header with the title as the page heading and the line under it', () => {
    const body = render({ title: 'Coach', sub: 'A second look at your legs.' })
    const header = body.querySelector('header')!
    expect(header.querySelector('h1')?.textContent).toBe('Coach')
    expect(header.querySelector('p')?.textContent).toBe('A second look at your legs.')
  })

  it('leaves the title to the phone header on phones, never the line', () => {
    const body = render({ title: 'Coach', sub: 'Line' })
    expect(body.querySelector('h1')?.className).toMatch(/\bhidden\b.*\bmd:block\b|\bmd:block\b.*\bhidden\b/)
    expect(body.querySelector('p')?.className).not.toMatch(/\bhidden\b/)
  })

  it('takes markup for the line, the page actions and a breadcrumb', () => {
    const body = render({
      title: 'Rewards',
      sub: createRawSnippet(() => ({ render: () => '<span><strong>3 online</strong> · 5 friends</span>' })),
      trail: [{ label: 'Progress', href: '#/progress' }, { label: 'Rewards' }],
      actions: createRawSnippet(() => ({ render: () => '<a href="#/profile/customise">Customise your card</a>' })),
    })
    expect(body.querySelector('p strong')?.textContent).toBe('3 online')
    expect(body.querySelector('a[href="#/profile/customise"]')?.textContent).toBe('Customise your card')
    expect(body.querySelector('a[href="#/progress"]')?.textContent).toBe('Progress')
  })

  it('is a div inside a header that holds more', () => {
    const body = render({ title: 'Play', sub: 'Line', as: 'div' })
    expect(body.querySelector('header')).toBeNull()
    expect(body.querySelector('h1')?.textContent).toBe('Play')
  })
})
