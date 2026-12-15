/** The sum; 0 for none. */
export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0)

/** The mean; NaN for none, so a caller with no values must check first. */
export const mean = (xs: readonly number[]): number => sum(xs) / xs.length

/** Rounded to one decimal, as the stats pages show their averages. */
export const round1 = (x: number): number => Math.round(x * 10) / 10
