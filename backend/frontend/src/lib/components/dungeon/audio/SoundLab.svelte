<!-- The sound lab (#/admin/dungeon?tab=sounds): every music track and sound effect with its file, play and stop, a
     volume each, a loop, and presets that play a few in game order. Its own engine, on the device's volumes. -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { Play, Square } from '@lucide/svelte'
  import { AudioEngine } from '$lib/dungeon/audio/engine'
  import { PRESETS, SOUND_ENTRIES, type SoundEntry } from '$lib/dungeon/audio/lab'
  import { levelsOf } from '$lib/dungeon/audio/session.svelte'
  import type { SfxId, TrackId } from '$lib/dungeon/audio/registry'
  import { BTN, BTN_SM, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { loadSettings, saveSettings, type GameSettings } from '$lib/gameSettings.js'
  import DungeonAudioControls from './DungeonAudioControls.svelte'

  const engine = new AudioEngine()
  let settings = $state<GameSettings>(loadSettings(localStorage))
  let query = $state('')
  let playingTrack = $state<TrackId | null>(null)
  let looping = $state<Record<string, boolean>>({})
  let gain = $state<Record<string, number>>({})
  let timers: ReturnType<typeof setTimeout>[] = []
  let loops: Record<string, ReturnType<typeof setInterval> | undefined> = {}

  const groups = $derived.by(() => {
    const q = query.trim().toLowerCase()
    const shown = SOUND_ENTRIES.filter(e => `${e.label} ${e.id}`.toLowerCase().includes(q))
    return [...new Set(shown.map(e => e.group))].map(g => ({ name: g, entries: shown.filter(e => e.group === g) }))
  })

  onMount(() => engine.attach())
  $effect(() => engine.configure(levelsOf(settings)))
  // The sliders are the device's own settings (the match header's too), so they are kept
  $effect(() => saveSettings(localStorage, $state.snapshot(settings)))
  onDestroy(() => {
    stopAll()
    engine.dispose()
  })

  const shot = (id: SfxId) => engine.play(id, { volume: gain[id] ?? 1 })
  function play(e: SoundEntry) {
    engine.unlock()
    if (e.kind === 'music') {
      playingTrack = e.id
      engine.playMusic(e.id)
      return
    }
    const id = e.id
    shot(id)
    clearInterval(loops[id])
    if (looping[id]) loops[id] = setInterval(() => shot(id), 700)
  }
  function stop(e: SoundEntry) {
    clearInterval(loops[e.id])
    loops[e.id] = undefined
    if (e.kind === 'music') {
      playingTrack = null
      engine.playMusic(null)
    } else engine.stop(e.id)
  }
  function stopAll() {
    for (const t of timers) clearTimeout(t)
    timers = []
    for (const i of Object.values(loops)) clearInterval(i)
    loops = {}
    playingTrack = null
    engine.stopAll()
  }
  function preset(i: number) {
    engine.unlock()
    for (const [ms, id] of PRESETS[i].steps) timers.push(setTimeout(() => engine.play(id), ms))
  }
  const sourceText = (e: SoundEntry) => (e.source === 'missing' ? 'Missing file' : e.source === 'placeholder' ? 'Placeholder' : 'File')
</script>

<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="sound-lab">
  <div class="flex min-w-0 flex-col gap-4">
    <section class={CARD} aria-label="Presets">
      <h2 class={H2}>Presets</h2>
      <div class="flex flex-wrap gap-2">
        {#each PRESETS as p, i (p.id)}
          <button type="button" class={BTN} onclick={() => preset(i)}><Play class="inline size-4" aria-hidden="true" /> {p.label}</button>
        {/each}
        <button type="button" class={BTN} onclick={stopAll}><Square class="inline size-4" aria-hidden="true" /> Stop everything</button>
      </div>
    </section>

    <input class={FIELD} type="search" placeholder="Search" aria-label="Search sounds" bind:value={query} />
    {#each groups as g (g.name)}
      <section class={CARD} aria-label={g.name}>
        <h2 class={H2}>{g.name}</h2>
        <ul class="flex flex-col gap-1 p-0">
          {#each g.entries as e (e.id)}
            <li
              class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-2 py-1.5 text-sm first:border-t-0"
              data-testid="sound-entry"
              data-id={e.id}
            >
              <span class="flex min-w-40 flex-1 flex-col">
                <span class="font-medium text-text">{e.label}</span>
                <span class="font-mono text-xs text-text-muted">{e.id}{e.files.length ? ` · ${e.files.join(', ')}` : ''}</span>
              </span>
              <span class="rounded-full border border-line-2 px-2 text-xs {e.source === 'missing' ? 'text-danger-text' : 'text-text-muted'}"
                >{sourceText(e)}</span
              >
              {#if e.kind === 'sfx'}
                <label class="inline-flex items-center gap-1 text-xs text-text-muted"
                  >Volume
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    aria-label="Volume of {e.label}"
                    value={gain[e.id] ?? 1}
                    oninput={ev => (gain[e.id] = ev.currentTarget.valueAsNumber)}
                  /></label
                >
                <label class="inline-flex items-center gap-1 text-xs text-text-muted"
                  ><input type="checkbox" bind:checked={looping[e.id]} /> Loop</label
                >
              {:else}
                <span class="text-xs text-text-muted">{playingTrack === e.id ? 'Playing' : ''}</span>
              {/if}
              <button type="button" class={BTN_SM} disabled={e.source === 'missing'} aria-label="Play {e.label}" onclick={() => play(e)}
                ><Play class="size-4" aria-hidden="true" /></button
              >
              <button type="button" class={BTN_SM} aria-label="Stop {e.label}" onclick={() => stop(e)}
                ><Square class="size-4" aria-hidden="true" /></button
              >
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <p class="text-sm text-text-muted">Nothing matches.</p>
    {/each}
  </div>

  <section class="{CARD} lg:sticky lg:top-0" aria-label="Volumes">
    <h2 class={H2}>Volumes</h2>
    <p class="text-sm text-text-muted">
      The same device settings as the match header. The browser keeps sound asleep until you click something here.
    </p>
    <DungeonAudioControls bind:settings idPrefix="lab-audio" />
  </section>
</div>
