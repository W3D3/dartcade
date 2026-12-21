// The dot a line chart draws on each line at the hovered x. LayerChart fills it with the series'
// `color`; a series without one gets an empty fill, which SVG paints black on our dark cards. So
// every chart that highlights passes `HOVER_POINTS` and its lines as `HoverSeries`, colour required.

/** LayerChart's `highlight` prop: a dot of the line's colour, ringed in the card's background. */
export const HOVER_POINTS = { points: { r: 4, class: 'stroke-surface-panel', strokeWidth: 2 }, lines: false }

/** One line of a highlighting chart: `color` is what its hover dot is filled with. */
export type HoverSeries<T = never> = { key: string; color: string; label?: string; data?: T[]; props?: Record<string, unknown> }
