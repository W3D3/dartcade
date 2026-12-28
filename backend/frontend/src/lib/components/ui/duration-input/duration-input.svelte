<!-- Hours, minutes and seconds in one value (total seconds), with our own steppers instead of the
     browser's spin arrows. Typing is free; the fields carry into each other on blur. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import ChevronUp from '@lucide/svelte/icons/chevron-up'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import { Input } from '$lib/components/ui/input/index.js'
  import { durationText, splitDuration } from './duration.js'

  let {
    value,
    max = 86400,
    error,
    onchange,
  }: {
    /** Total seconds. */
    value: number
    /** The most seconds the fields can reach. */
    max?: number
    error?: string
    onchange: (total: number) => void
  } = $props()

  const id = $props.id()
  const UNITS = [
    { key: 'h', label: 'Hours', unit: 'h', size: 3600 },
    { key: 'm', label: 'Minutes', unit: 'min', size: 60 },
    { key: 's', label: 'Seconds', unit: 'sec', size: 1 },
  ] as const
  type Key = (typeof UNITS)[number]['key']

  const initial = untrack(() => splitDuration(value))
  let text: Record<Key, string> = $state({ h: String(initial.h), m: String(initial.m), s: String(initial.s) })

  const totalOf = (t: Record<Key, string>) => UNITS.reduce((sum, u) => sum + (Number(t[u.key]) || 0) * u.size, 0)
  const total = $derived(totalOf(text))

  function write(seconds: number) {
    const { h, m, s } = splitDuration(Math.min(max, Math.max(0, seconds)))
    text = { h: String(h), m: String(m), s: String(s) }
    onchange(totalOf(text))
  }

  // A new value from outside (the form loaded) replaces what is typed; our own echo does not.
  $effect(() => {
    const v = value
    untrack(() => {
      if (v !== totalOf(text)) {
        const { h, m, s } = splitDuration(v)
        text = { h: String(h), m: String(m), s: String(s) }
      }
    })
  })

  function oninput(key: Key, raw: string) {
    text[key] = raw.replace(/\D/g, '').slice(0, 5)
    onchange(totalOf(text))
  }

  const step = (size: number, by: number) => write(total + by * size)

  function onkeydown(e: KeyboardEvent, size: number) {
    const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]
    if (by === undefined) return
    e.preventDefault()
    step(size, by)
  }
</script>

<div class="flex flex-col gap-1.5">
  <div role="group" aria-label="Duration" class="flex flex-wrap items-start gap-2.5">
    {#each UNITS as u (u.key)}
      <div class="flex w-[116px] min-w-0 flex-col gap-1.5">
        <label for="{id}-{u.key}" class="text-label font-semibold">{u.label}</label>
        <span class="relative flex items-center">
          <Input
            id="{id}-{u.key}"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            value={text[u.key]}
            aria-invalid={error ? 'true' : undefined}
            oninput={(e: Event & { currentTarget: HTMLInputElement }) => oninput(u.key, e.currentTarget.value)}
            onblur={() => write(total)}
            onkeydown={(e: KeyboardEvent) => onkeydown(e, u.size)}
            class="pr-17 {error ? 'border-danger-line' : ''}"
          />
          <span aria-hidden="true" class="pointer-events-none absolute right-8 text-small text-text-dim">{u.unit}</span>
          <span class="absolute right-1 flex flex-col">
            {#each [{ by: 1, name: 'Increase', Icon: ChevronUp }, { by: -1, name: 'Decrease', Icon: ChevronDown }] as b (b.by)}
              <button
                type="button"
                tabindex="-1"
                aria-label="{b.name} {u.label.toLowerCase()}"
                onclick={() => step(u.size, b.by)}
                class="grid h-[18px] w-6 place-items-center rounded-sm text-text-dim hover:bg-surface-3 hover:text-text
                       focus-visible:outline-2 focus-visible:outline-accent"><b.Icon size={14} /></button
              >
            {/each}
          </span>
        </span>
      </div>
    {/each}
  </div>
  {#if error}
    <span role="alert" class="text-caption text-danger-text">{error}</span>
  {:else}
    <span class="text-caption text-text-dim">Total: {durationText(total)}</span>
  {/if}
</div>
