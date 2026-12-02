// The lab's transport as a state machine: what Play, Pause, Step, Replay, Stop and Loop do from each
// state. `run` counts the starts, so the controller (re)starts the animation exactly when it changes.
export const SPEEDS = [0.1, 0.25, 0.5, 1, 2] as const
export type Speed = (typeof SPEEDS)[number]
export type Status = 'idle' | 'playing' | 'paused' | 'done'
export type Transport = { status: Status; loop: boolean; speed: Speed; run: number }
export type TransportAction = { t: 'play' | 'pause' | 'stop' | 'replay' | 'step' | 'finished' | 'loop' } | { t: 'speed'; speed: Speed }

export const INITIAL: Transport = { status: 'idle', loop: false, speed: 1, run: 0 }

export function transport(s: Transport, a: TransportAction): Transport {
  const start = (status: Status): Transport => ({ ...s, status, run: s.run + 1 })
  switch (a.t) {
    case 'play':
      return s.status === 'paused' ? { ...s, status: 'playing' } : s.status === 'playing' ? s : start('playing')
    case 'pause':
      return s.status === 'playing' ? { ...s, status: 'paused' } : s
    case 'replay':
      return start('playing')
    case 'stop':
      return { ...s, status: 'idle' }
    // From the start (or the end) a step begins the animation paused, so it can be walked frame by frame
    case 'step':
      return s.status === 'playing' || s.status === 'paused' ? { ...s, status: 'paused' } : start('paused')
    case 'finished':
      return s.status === 'idle' ? s : s.loop ? start('playing') : { ...s, status: 'done' }
    case 'loop':
      return { ...s, loop: !s.loop }
    case 'speed':
      return { ...s, speed: a.speed }
  }
}
