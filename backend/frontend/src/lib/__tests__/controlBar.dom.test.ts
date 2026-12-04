import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ControlBar from '$lib/components/ControlBar.svelte'
import { nextButton } from '$lib/controls'

afterEach(() => {
  document.body.innerHTML = ''
})

// The button's text is its accessible name
function nextLabel(endsRound: boolean): string {
  const next = nextButton({ manual: false, dartCount: 3, locked: true, active: true, endsRound })
  const app = mount(ControlBar, {
    target: document.body,
    props: { canUndo: true, label: next.label, prominent: next.prominent, enabled: next.enabled, onUndo: () => {}, onNext: () => {} },
  })
  flushSync()
  const text = document.body.querySelectorAll('button')[1].textContent.trim()
  void unmount(app)
  return text
}

describe('the Next button', () => {
  it('says End turn for the last hero', () => expect(nextLabel(true)).toBe('End turn'))
  it('says Next player for the others', () => expect(nextLabel(false)).toBe('Next player'))
})
