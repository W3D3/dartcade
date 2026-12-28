<!--
  Bomb Defusal's settings (the Play page's setup, the lobby's next-game card): the difficulty, each
  preset's bomb in a line with the viewer's fastest defuse of it, the bust penalty and the bull; Custom
  builds the bomb: how many wires and each one's colour (a number of that tier, random from the colours
  allowed, or a fixed number), the bomb's difficulty against the presets' budgets (expectedScore, GAUGE)
  and the time. The server checks it again (specProblem).
-->
<script lang="ts">
  import type { ConfigFieldMeta } from '$lib/api'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import Stepper from '$lib/components/Stepper.svelte'
  import Tooltip from '$lib/components/Tooltip.svelte'
  import { DurationInput } from '$lib/components/ui/duration-input'
  import { bestStat } from '$lib/p121/best'
  import { DIFFICULTY_LABEL, PRESET_KEYS, TIER_LABEL, bombLine, expectedScore, presetTimes } from '$lib/defuse/view'
  import { fmtClock } from '$lib/missions/view'
  import {
    DIFFICULTIES,
    GAUGE,
    MAX_NUMBER,
    PRESETS,
    TIME_LIMITS,
    WIRE_COLOURS,
    WIRE_LIMITS,
    BombSpecSchema,
    dealable,
    specProblem,
    type BombSpec,
    type Difficulty,
    type SpecWire,
    type WireColour,
  } from '$shared/defuse'
  import TierMark from './TierMark.svelte'

  let {
    config,
    defaults,
    meta,
    readonly = false,
    set,
  }: {
    config: Record<string, unknown>
    defaults: Record<string, unknown>
    meta: Partial<Record<string, ConfigFieldMeta>>
    readonly?: boolean
    set: (key: string, value: unknown) => void
  } = $props()

  const times = presetTimes()
  const difficulty = $derived<Difficulty>(DIFFICULTIES.find(d => d === config.difficulty) ?? 'normal')
  const custom = $derived(BombSpecSchema.safeParse(config.custom).data ?? PRESETS.normal)
  const bull = $derived(config.bullValue === '50_50' ? '50_50' : '25_50')
  const problem = $derived(difficulty === 'custom' ? specProblem(custom, bull) : null)
  const preset = $derived(difficulty === 'custom' ? null : { ...PRESETS[difficulty], timeS: $times[difficulty] })
  const best = $derived(difficulty === 'custom' ? null : bestStat('defuse', `${difficulty}TimeLeftMs`))
  $effect(() => {
    void best?.refresh()
  })

  const options = (key: string) => (meta[key]?.options ?? []).map(o => ({ value: o.value, label: o.label }))
  const setCustom = (patch: Partial<BombSpec>) => set('custom', { ...custom, ...patch })
  const setWires = (n: number) => {
    const count = Math.min(WIRE_LIMITS.max, Math.max(WIRE_LIMITS.min, n))
    setCustom({ wires: Array.from({ length: count }, (_, i) => custom.wires[i] ?? 'random') })
  }
  const setWire = (i: number, w: SpecWire) => setCustom({ wires: custom.wires.map((x, k) => (k === i ? w : x)) })
  const toggleColour = (c: WireColour) =>
    setCustom({
      colours: custom.colours.includes(c)
        ? custom.colours.filter(x => x !== c)
        : WIRE_COLOURS.filter(x => x === c || custom.colours.includes(x)),
    })
  // In 15 s steps, from 1:00 to 10:00
  const setTime = (total: number) =>
    setCustom({ timeS: Math.min(TIME_LIMITS.max, Math.max(TIME_LIMITS.min, Math.round(total / TIME_LIMITS.step) * TIME_LIMITS.step)) })

  // A wire's pick: a colour, random, or 'number' for a fixed one (40 until the stepper moves it)
  type WirePick = WireColour | 'random' | 'number'
  const WIRE_OPTIONS: { value: WirePick; label: string }[] = [
    ...WIRE_COLOURS.map(c => ({ value: c, label: c[0].toUpperCase() + c.slice(1) })),
    { value: 'random', label: 'Random' },
    { value: 'number', label: 'Number' },
  ]
  const pickOf = (w: SpecWire): WirePick => (typeof w === 'number' ? 'number' : w)
  const pickWire = (i: number, p: WirePick) => {
    if (p !== pickOf(custom.wires[i])) setWire(i, p === 'number' ? 40 : p)
  }
  const tierRange = (c: WireColour) => {
    const all = dealable(c, bull)
    return `${all[0]}–${all.at(-1)}`
  }

  // The gauge: the bomb's average total against each preset's budget
  const score = $derived(difficulty === 'custom' ? expectedScore(custom, bull) : 0)
  const gaugeTop = $derived(Math.max(GAUGE.presets.extreme.budget.max + 6, score + 2))
  const pct = (n: number) => (n / gaugeTop) * 100
  const middle = (p: (typeof PRESET_KEYS)[number]) => (GAUGE.presets[p].budget.min + GAUGE.presets[p].budget.max) / 2
  const nearest = $derived(PRESET_KEYS.reduce((a, b) => (Math.abs(middle(b) - score) < Math.abs(middle(a) - score) ? b : a)))
</script>

{#snippet field(key: string, fallback: string, className = '')}
  {@const tip = meta[key]?.tooltip}
  <fieldset class="border-0 flex flex-col gap-2">
    <legend class="flex items-center gap-2 field-label mb-2">
      {meta[key]?.label ?? fallback}
      {#if tip}<Tooltip text={tip} />{/if}
    </legend>
    <SegmentedControl
      options={options(key)}
      value={config[key]}
      defaultValue={defaults[key]}
      disabled={readonly}
      class={className}
      onchange={v => set(key, v)}
    />
  </fieldset>
{/snippet}

<!-- One column at every width: the form's two-column grid would halve the difficulty row and squeeze the Custom editor -->
<div class="flex flex-col gap-[18px]">
  <!-- Six choices don't fit a phone's row: two rows of three there -->
  {@render field('difficulty', 'Difficulty', 'max-sm:grid max-sm:grid-cols-3 [&>button]:min-h-11')}
  {#if preset}
    <p class="text-small text-text-muted -mt-2">
      {bombLine(difficulty, preset.wires.length, preset.timeS, 1).replace('Solo · ', '')}{$best
        ? ` · your best: ${fmtClock($best.value)} left`
        : ''}
    </p>
  {:else}
    <div class="flex flex-col gap-3 p-4 rounded-xl border border-line bg-surface-panel">
      <div class="flex justify-between items-center">
        <span class="field-label">Wires</span>
        <Stepper value={custom.wires.length} min={WIRE_LIMITS.min} label="wires" disabled={readonly} onchange={setWires} />
      </div>
      <p class="flex flex-wrap gap-x-3 gap-y-1 text-small text-text-muted">
        {#each WIRE_COLOURS as c (c)}
          <span class="inline-flex items-center gap-[6px]"><TierMark colour={c} />{TIER_LABEL[c]} {tierRange(c)}</span>
        {/each}
      </p>
      {#each custom.wires as w, i (i)}
        <div class="flex flex-col gap-2">
          <div class="flex max-sm:flex-col sm:items-center gap-x-3 gap-y-1">
            <span class="w-14 shrink-0 text-small text-text-muted">Wire {i + 1}</span>
            <SegmentedControl
              class="flex-1 min-w-0 [&>button]:text-small [&>button]:min-h-11 max-sm:[&>button]:min-w-0 max-sm:[&>button]:px-0"
              options={WIRE_OPTIONS}
              value={pickOf(w)}
              disabled={readonly}
              label="Wire {i + 1}"
              onchange={(p: WirePick) => pickWire(i, p)}
            />
          </div>
          {#if typeof w === 'number'}
            <div class="flex justify-end">
              <Stepper
                value={w}
                min={1}
                label="wire {i + 1} number"
                disabled={readonly}
                onchange={(n: number) => setWire(i, Math.min(MAX_NUMBER, Math.max(1, n)))}
              />
            </div>
          {/if}
        </div>
      {/each}
      {#if custom.wires.includes('random')}
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-small text-text-muted">Random wires may be</span>
          {#each WIRE_COLOURS as c (c)}
            <button
              type="button"
              aria-pressed={custom.colours.includes(c)}
              disabled={readonly}
              class="h-9 px-3 rounded-full border text-small inline-flex items-center gap-2 {custom.colours.includes(c)
                ? 'border-accent text-text'
                : 'border-line text-text-muted'}"
              onclick={() => toggleColour(c)}
            >
              <TierMark colour={c} />{TIER_LABEL[c]}
            </button>
          {/each}
        </div>
      {/if}
      <div class="flex flex-col gap-2">
        <div class="flex justify-between items-baseline">
          <span class="field-label">Difficulty</span>
          <span class="text-small text-text-muted">about {Math.round(score)} · like {DIFFICULTY_LABEL[nearest]}</span>
        </div>
        <div
          class="relative h-2 rounded-full bg-surface-inset"
          role="img"
          aria-label="Difficulty about {Math.round(score)}; {PRESET_KEYS.map(
            p => `${DIFFICULTY_LABEL[p]} ${GAUGE.presets[p].budget.min}–${GAUGE.presets[p].budget.max}`,
          ).join(', ')}"
        >
          {#each PRESET_KEYS as p (p)}
            {@const { min, max } = GAUGE.presets[p].budget}
            <span
              class="absolute inset-y-0 rounded-full {p === nearest ? 'bg-accent/40' : 'bg-accent-tint'}"
              style:left="{pct(min)}%"
              style:width="{pct(max - min)}%"
            ></span>
          {/each}
          <span class="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-accent" style:left="{pct(score)}%"></span>
        </div>
      </div>
      <div class="flex flex-col gap-2">
        <span class="field-label">Time</span>
        {#if readonly}
          <span class="font-display text-2xl">{fmtClock(custom.timeS * 1000)}</span>
        {:else}
          <DurationInput value={custom.timeS} max={TIME_LIMITS.max} onchange={setTime} />
        {/if}
      </div>
      {#if problem}<p role="alert" class="text-small text-danger-text">{problem}</p>{/if}
    </div>
  {/if}
  {@render field('penaltyS', 'Bust penalty')}
  {@render field('bullValue', 'Bull')}
  <p class="text-small text-text-dim">{DIFFICULTY_LABEL[difficulty]} · not counted in stats · personal bests are kept per preset</p>
</div>
