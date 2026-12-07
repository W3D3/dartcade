// The numbers inside an HP bar: "56 / 80", or just "56" when the full text would not fit
// (the max stays in the meter's aria-valuetext and the glossary tooltip).
export function hpLabel(hp: number, maxHp: number, { gain = 0, narrow = false } = {}): string {
  const now = Math.max(0, hp)
  const shown = gain > 0 ? `${now} → ${now + gain}` : String(now)
  const full = `${shown} / ${maxHp}`
  return full.length <= (narrow ? 7 : 13) ? full : String(gain > 0 ? now + gain : now)
}
