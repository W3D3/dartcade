import { describe, it, expect } from 'vitest'

// Every LayerChart <Chart> that draws hover dots: a series without a colour gets an empty fill, which
// SVG paints black, so each one must use the shared HOVER_POINTS and pass its lines as series (typed
// HoverSeries, where the colour is required) rather than the default series.
const sources = import.meta.glob<string>('../../**/*.svelte', { query: '?raw', import: 'default', eager: true })
const charts = Object.entries(sources).flatMap(([file, src]) =>
  [...src.matchAll(/<Chart\b[\s\S]*?\bhighlight=\{([^}]*)\}/g)].map(m => ({ file, src, highlight: m[1] })),
)

describe('hover dots', () => {
  it('are found in the charts that draw them', () => {
    expect(charts.map(c => c.file.split('/').at(-1)).sort()).toEqual(
      expect.arrayContaining([
        'GamesOverTime.svelte',
        'LineChart.svelte',
        'OnlineChart.svelte',
        'RaceChart.svelte',
        'RemainingChart.svelte',
      ]),
    )
  })

  it.each(charts.map(c => [c.file, c]))('use HOVER_POINTS and coloured series in %s', (_file, c) => {
    expect(c.highlight).toBe('HOVER_POINTS')
    expect(c.src).toMatch(/\bHoverSeries\b/)
    expect(c.src).toMatch(/\bseries=\{|\{series\}/)
  })
})
