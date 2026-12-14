// The chat's motion in one place: which class a line enters with, how long a transition runs.
// Under prefers-reduced-motion every answer is "none", so the state changes instantly.

export const ENTER = {
  mine: 'animate-chat-in-mine',
  theirs: 'animate-chat-in-theirs',
  fade: 'animate-chat-fade',
  shake: 'animate-chat-shake',
} as const

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The class for an entrance, or '' when motion is off. */
export function enter(kind: keyof typeof ENTER): string {
  return reducedMotion() ? '' : ENTER[kind]
}

/** Milliseconds for a Svelte transition or animation. */
export function ms(duration: number): number {
  return reducedMotion() ? 0 : duration
}
