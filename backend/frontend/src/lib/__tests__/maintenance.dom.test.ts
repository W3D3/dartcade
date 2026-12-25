import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import MaintenanceBanner from '../components/maintenance/MaintenanceBanner.svelte'
import MaintenanceChip from '../components/maintenance/MaintenanceChip.svelte'
import { maintenanceNotice, type Notice } from '../maintenance'

const NOW = new Date(2026, 11, 26, 0, 0).getTime()
const min = 60_000
const at = (ms: number) => new Date(NOW + ms).toISOString()
let version = 0
// A fresh version each time: a dismissal holds only for the version it dismissed
const notice = (over: Partial<Notice> = {}): Notice => ({
  message: 'Server upgrade tonight',
  tone: 'warning',
  updatedAt: `v${++version}`,
  ...over,
})

let apps: ReturnType<typeof mount>[] = []
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  apps = [MaintenanceBanner, MaintenanceChip].map(c => mount(c, { target: document.body }))
})
afterEach(() => {
  for (const a of apps) void unmount(a)
  maintenanceNotice.set(null)
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function show(n: Notice | null) {
  maintenanceNotice.set(n)
  flushSync()
}
const banner = () => document.querySelector<HTMLElement>('[data-testid="maintenance-banner"]')
const close = () => document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss the maintenance notice"]')
const chip = () => document.querySelector('button[aria-label="Maintenance notice"]')
const tick = (ms: number) => {
  vi.advanceTimersByTime(ms)
  flushSync()
}

describe('maintenance banner', () => {
  it('shows nothing without a notice', () => {
    show(null)
    expect(banner()).toBeNull()
    expect(chip()).toBeNull()
  })

  it('shows an info notice as written, politely announced, with a close button', () => {
    show(notice({ tone: 'info', message: '<b>Back soon</b>' }))
    expect(banner()?.querySelector('[role="status"]')?.textContent).toBe('<b>Back soon</b>')
    expect(banner()?.querySelector('b')).toBeNull()
    expect(banner()?.className).toContain('bg-surface-1')
    expect(close()).not.toBeNull()
  })

  it('counts down to a warning window and switches to in progress inside it', () => {
    show(notice({ startsAt: at(200 * min), endsAt: at(320 * min) }))
    expect(banner()?.className).toContain('bg-warn-soft')
    expect(banner()?.textContent).toContain('Planned maintenance: Sat 26 Dec, 03:20 to 05:20 (your time)')
    expect(banner()?.textContent).toContain('in 3 h 20 min')
    tick(200 * min)
    expect(banner()?.textContent).toContain('Maintenance in progress')
    tick(120 * min)
    expect(banner()).toBeNull()
  })

  it('folds to the chip once dismissed, for this version only', () => {
    const n = notice()
    show(n)
    close()!.click()
    flushSync()
    expect(banner()).toBeNull()
    expect(chip()).not.toBeNull()
    expect(sessionStorage.getItem('dartcade.maintenance.dismissed')).toBe(n.updatedAt)
    show(notice())
    expect(banner()).not.toBeNull()
    expect(chip()).toBeNull()
  })

  it('cannot be dismissed in the last 15 minutes, and comes back then if it was', () => {
    show(notice({ startsAt: at(30 * min) }))
    close()!.click()
    flushSync()
    expect(banner()).toBeNull()
    tick(15 * min)
    expect(banner()).not.toBeNull()
    expect(close()).toBeNull()
    expect(chip()).toBeNull()
  })
})
