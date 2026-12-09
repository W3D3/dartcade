// A chat's scroll: stays at the newest line whenever the lines grow (a new one, a card that loaded
// late), unless the reader scrolled up; near the top it asks for older lines. A new `key` (another
// chat in the same list) pins it again.

type PinOptions = { key: string; ontop?: () => void }

/** Svelte action for the scrolling element; it watches the element's first child grow. */
export function pinToBottom(node: HTMLElement, options: PinOptions) {
  let opts = options
  let pinned = true
  const onscroll = () => {
    pinned = node.scrollHeight - node.scrollTop - node.clientHeight < 48
    if (node.scrollTop < 40) opts.ontop?.()
  }
  node.addEventListener('scroll', onscroll)
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (pinned) node.scrollTo({ top: node.scrollHeight })
        })
  const content = node.firstElementChild
  if (content) observer?.observe(content)
  return {
    update(next: PinOptions) {
      if (next.key !== opts.key) pinned = true
      opts = next
    },
    destroy() {
      node.removeEventListener('scroll', onscroll)
      observer?.disconnect()
    },
  }
}
