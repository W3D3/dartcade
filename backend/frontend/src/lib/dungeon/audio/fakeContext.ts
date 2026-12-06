// A stand-in AudioContext for tests: it records what the engine does and plays nothing.
import type { EngineDeps } from './engine'

export class FakeParam {
  value = 0
  target: number | null = null
  ramps: [value: number, at: number][] = []
  setValueAtTime(v: number) {
    this.value = v
  }
  linearRampToValueAtTime(v: number, at: number) {
    this.ramps.push([v, at])
  }
  setTargetAtTime(v: number) {
    this.target = v
  }
  cancelScheduledValues() {
    this.ramps = []
  }
}

export class FakeNode {
  gain = new FakeParam()
  playbackRate = new FakeParam()
  connected: FakeNode[] = []
  connect(to: FakeNode) {
    this.connected.push(to)
  }
  disconnect() {
    this.connected = []
  }
}

export class FakeSource extends FakeNode {
  buffer: unknown = null
  loop = false
  started = false
  stoppedAt: number | null = null
  onended: (() => void) | null = null
  start() {
    this.started = true
  }
  stop(at = 0) {
    this.stoppedAt = at
  }
  /** The sound ran out. */
  end() {
    this.onended?.()
  }
}

export class FakeContext {
  state: 'running' | 'suspended' | 'closed' = 'suspended'
  currentTime = 0
  destination = new FakeNode()
  nodes: FakeNode[] = []
  sources: FakeSource[] = []
  createGain() {
    const n = new FakeNode()
    n.gain.value = 1
    this.nodes.push(n)
    return n
  }
  createBufferSource() {
    const s = new FakeSource()
    this.sources.push(s)
    return s
  }
  decodeAudioData() {
    return Promise.resolve({ duration: 1 })
  }
  resume() {
    this.state = 'running'
    return Promise.resolve()
  }
  suspend() {
    this.state = 'suspended'
    return Promise.resolve()
  }
  close() {
    this.state = 'closed'
    return Promise.resolve()
  }
}

/** Deps that make a FakeContext (kept in `made`), serve empty files and give `random()` a fixed value. */
export function fakeDeps(random = () => 0.5) {
  const made: FakeContext[] = []
  const deps: Partial<EngineDeps> = {
    createContext: () => {
      const c = new FakeContext()
      made.push(c)
      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the fake has only what the engine calls
      return c as unknown as AudioContext
    },
    fetchBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    random,
  }
  return { deps, made }
}
