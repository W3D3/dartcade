<!--
  Bomb Defusal's settings (the Play page's setup, the lobby's next-game card): the difficulty, each
  preset's bomb in a line with the viewer's fastest defuse of it, the bust penalty and the bull; Custom
  builds the bomb: how many wires and each one's colour (or random from the colours allowed), the
  numbers each colour is dealt from and the time. The server checks it again (specProblem).
-->
<script lang="ts">
  import type { ConfigFieldMeta } from '$lib/api'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import Stepper from '$lib/components/Stepper.svelte'
  import Tooltip from '$lib/components/Tooltip.svelte'
  import { DurationInput } from '$lib/components/ui/duration-input'
  import { bestStat } from '$lib/p121/best'
  import { DIFFICULTY_LABEL, FINISH_LABEL, WIRE_INK, bombLine, presetTimes } from '$lib/defuse/view'
  import { fmtClock } from '$lib/missions/view'
  import {
    DIFFICULTIES,
    PRESETS,
    RULE_OF,
    TIME_LIMITS,
    WIRE_COLOURS,
    WIRE_LIMITS,
    BombSpecSchema,
    finishableNumbers,
    specProblem,
    type BombSpec,
    type Difficulty,
    type WireColour,
  } from '$shared/defuse'

  let {
    config,
    defaults,
    meta,
    readonly = false,
    root,
    set,
  }: {
    config: Record<string, unknown>
    defaults: Record<string, unknown>
    meta: Partial<Record<string, ConfigFieldMeta>>
    readonly?: boolean
    /** The form's own layout classes. */
    root: string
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
  const setWire = (i: number, w: WireColour | 'random') => setCustom({ wires: custom.wires.map((x, k) => (k === i ? w : x)) })
  const toggleColour = (c: WireColour) =>
    setCustom({
      colours: custom.colours.includes(c)
        ? custom.colours.filter(x => x !== c)
        : WIRE_COLOURS.filter(x => x === c || custom.colours.includes(x)),
    })
  // A colour's range stays within what its rule finishes in three darts
  const bounds = (c: WireColour) => {
    const all = finishableNumbers(RULE_OF[c], bull)
    return { lo: all[0], hi: all[all.length - 1] }
  }
  const setRange = (c: WireColour, end: 'min' | 'max', n: number) => {
    const { lo, hi } = bounds(c)
    const r = custom.ranges[c]
    const next = end === 'min' ? { ...r, min: Math.min(Math.max(lo, n), r.max) } : { ...r, max: Math.max(Math.min(hi, n), r.min) }
    setCustom({ ranges: { ...custom.ranges, [c]: next } })
  }
  // In 15 s steps, from 1:00 to 10:00
  const setTime = (total: number) =>
    setCustom({ timeS: Math.min(TIME_LIMITS.max, Math.max(TIME_LIMITS.min, Math.round(total / TIME_LIMITS.step) * TIME_LIMITS.step)) })
  const used = $derived(
    WIRE_COLOURS.filter(c => custom.wires.includes(c) || (custom.wires.includes('random') && custom.colours.includes(c))),
  )
  const WIRE_OPTIONS = [
    ...WIRE_COLOURS.map(c => ({ value: c, label: c[0].toUpperCase() + c.slice(1) })),
    { value: 'random' as const, label: 'Random' },
  ]
</script>

{#snippet field(key: string, fallback: string)}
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
      onchange={v => set(key, v)}
    />
  </fieldset>
{/snippet}

<div class={root}>
  {@render field('difficulty', 'Difficulty')}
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
      {#each custom.wires as w, i (i)}
        <div class="flex items-center gap-3">
          <span class="w-14 shrink-0 text-small text-text-muted">Wire {i + 1}</span>
          <SegmentedControl
            options={WIRE_OPTIONS}
            value={w}
            disabled={readonly}
            label="Wire {i + 1}"
            onchange={(v: WireColour | 'random') => setWire(i, v)}
          />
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
              <span class="size-[10px] rounded-full" style:background={WIRE_INK[c].main}></span>{FINISH_LABEL[RULE_OF[c].finish]}
            </button>
          {/each}
        </div>
      {/if}
      {#each used as c (c)}
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <span class="flex items-center gap-2 text-small text-text-muted">
            <span class="size-[10px] rounded-full" style:background={WIRE_INK[c].main}></span>{FINISH_LABEL[RULE_OF[c].finish]} numbers
          </span>
          <span class="flex items-center gap-2">
            <Stepper
              value={custom.ranges[c].min}
              min={bounds(c).lo}
              label="lowest {c} number"
              disabled={readonly}
              onchange={(n: number) => setRange(c, 'min', n)}
            />
            <span class="text-text-muted">–</span>
            <Stepper
              value={custom.ranges[c].max}
              min={custom.ranges[c].min}
              label="highest {c} number"
              disabled={readonly}
              onchange={(n: number) => setRange(c, 'max', n)}
            />
          </span>
        </div>
      {/each}
      <div class="flex justify-between items-center">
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
