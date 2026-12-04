// An artifact's art plays its GIF once per trigger and rests on the still. A GIF restarts reliably only as a new
// resource (the same URL, even with a query string, may carry on from where it was), so each play loads the cached
// bytes under a fresh object URL. The still and the highlight ring (reduced motion) are state the component draws.
import { artUrl, type DungeonArt } from './library'

/** One play when the GIF's length is unknown. */
export const FALLBACK_MS = 1200
/** How long the highlight ring shows in place of the animation (reduced motion, or a still image). */
export const RING_MS = 600

const bytes = new Map<string, Promise<Blob>>()

/** The GIF as a fresh object URL (revoke it when the play is over); its bytes are fetched once per image. */
export async function freshGifUrl(art: DungeonArt): Promise<string> {
  const url = artUrl(art, 'gif')
  let blob = bytes.get(url)
  if (!blob) {
    blob = fetch(url).then(res => {
      if (!res.ok) throw new Error(`art ${res.status}`)
      return res.blob()
    })
    bytes.set(url, blob)
    blob.catch(() => bytes.delete(url))
  }
  return URL.createObjectURL(await blob)
}

export type OnePlayView = { src: string; ring: boolean }

type Options = {
  still: string
  /** Null for a still image: it never animates. */
  gif: { ms: number; url: () => Promise<string>; revoke: (url: string) => void } | null
  reduced: () => boolean
  show: (view: OnePlayView) => void
}

/** The swap: still, then the GIF for one play, then the still again; a trigger meanwhile starts the play over. */
export class OnePlay {
  #timer: ReturnType<typeof setTimeout> | undefined
  #turn = 0
  #live: string | null = null
  readonly #o: Options

  constructor(o: Options) {
    this.#o = o
  }

  trigger(): void {
    const turn = ++this.#turn
    this.#rest()
    const { gif, reduced, show, still } = this.#o
    if (!gif || reduced()) {
      show({ src: still, ring: true })
      this.#timer = setTimeout(() => show({ src: still, ring: false }), RING_MS)
      return
    }
    void gif.url().then(
      url => {
        if (turn !== this.#turn) {
          gif.revoke(url)
          return
        }
        this.#live = url
        show({ src: url, ring: false })
        this.#timer = setTimeout(() => this.#rest(), gif.ms)
      },
      // The GIF is gone or the network failed: the still shows a ring instead
      () => {
        if (turn !== this.#turn) return
        show({ src: still, ring: true })
        this.#timer = setTimeout(() => show({ src: still, ring: false }), RING_MS)
      },
    )
  }

  /** Back to the still, now. */
  #rest(): void {
    clearTimeout(this.#timer)
    if (this.#live) this.#o.gif?.revoke(this.#live)
    this.#live = null
    this.#o.show({ src: this.#o.still, ring: false })
  }

  destroy(): void {
    this.#turn++
    this.#rest()
  }
}
