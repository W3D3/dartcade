// WCAG contrast for #rrggbb colours: the profile card's accent and the colours people pick (team colours).

const channels = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex)
    .map(c => c / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 1 (the same) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** WCAG AA for text: the least contrast a colour needs to read on its background. */
export const READABLE = 4.5

/** The colour itself when it reads on `bg`, else the least lightened version that does. */
export function readableOn(hex: string, bg: string): string {
  for (let step = 0; step <= 20; step++) {
    const mixed = `#${channels(hex)
      .map(c =>
        Math.round(c + ((255 - c) * step) / 20)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`
    if (contrastRatio(mixed, bg) >= READABLE) return mixed
  }
  return '#ffffff'
}
