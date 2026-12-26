/** Whole seconds as hours, minutes and seconds. */
export function splitDuration(total: number): { h: number; m: number; s: number } {
  const t = Math.max(0, Math.floor(total))
  return { h: Math.floor(t / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 }
}

/** `1 h 15 min`, `45 s`, `2 min 30 s`: the parts that are not zero. */
export function durationText(total: number): string {
  const { h, m, s } = splitDuration(total)
  const parts = [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean)
  return parts.length ? parts.join(' ') : '0 s'
}
