// A chat's scroll: stays at the newest line whenever the lines grow (a new one, a card that loaded
// late), unless the reader scrolled up; near the top it asks for older lines. A new `key` (another
// chat in the same list) pins it again.

import { reducedMotion } from './motion'

type PinOptions = { key: string; ontop?: () => void }

/** Svelte action for the scrolling element; it watches the element's first child grow. */
export function pinToBottom(node: HTMLElement, options: PinOptions) {
  let opts = options
  let pinned = true
  // The first scroll to the end (opening a chat) is instant; later ones, for a new line, glide
  let glide = false
  // A smooth scroll in flight fires scroll events from positions short of the end; they must not unpin
  let gliding = false
  let glideTimer: ReturnType<typeof setTimeout> | undefined
  const stopGlide = () => {
    gliding = false
    clearTimeout(glideTimer)
  }
  const onscroll = () => {
    if (gliding) return
    pinned = node.scrollHeight - node.scrollTop - node.clientHeight < 48
    if (node.scrollTop < 40) opts.ontop?.()
  }
  node.addEventListener('scroll', onscroll)
  node.addEventListener('scrollend', stopGlide)
  // The reader taking over ends the glide, and their position decides again
  node.addEventListener('wheel', stopGlide, { passive: true })
  node.addEventListener('touchstart', stopGlide, { passive: true })
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (!pinned) return
          gliding = glide && !reducedMotion()
          node.scrollTo({ top: node.scrollHeight, behavior: gliding ? 'smooth' : 'auto' })
          // `scrollend` is missing in older Safari: don't stay deaf to the reader
          clearTimeout(glideTimer)
          if (gliding) glideTimer = setTimeout(stopGlide, 600)
          glide = true
        })
  const content = node.firstElementChild
  if (content) observer?.observe(content)
  return {
    update(next: PinOptions) {
      if (next.key !== opts.key) {
        pinned = true
        glide = false
      }
      opts = next
    },
    destroy() {
      stopGlide()
      node.removeEventListener('scroll', onscroll)
      node.removeEventListener('scrollend', stopGlide)
      node.removeEventListener('wheel', stopGlide)
      node.removeEventListener('touchstart', stopGlide)
      observer?.disconnect()
    },
  }
}
