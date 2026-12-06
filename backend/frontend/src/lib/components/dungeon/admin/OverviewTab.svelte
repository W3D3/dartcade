<!--
  The Overview tab (#/admin/dungeon/overview): what the game has, what the saved content overrides and who saved it last, and what each tab
  does. Reset all puts the code's content back for every part that has overrides.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '$lib/api'
  import { flag } from '$lib/flags'
  import { artLibrary, loadArtLibrary } from '$lib/dungeon/art/library'
  import { DUNGEON_TABS, tabHref } from '$lib/admin/dungeon/tabs'
  import { summarize, type PartState } from '$lib/admin/dungeon/overview'
  import { BTN, CARD, H2 } from '$lib/dungeon/playground/ui'
  import { EMPTY_ENEMIES, EMPTY_SEGMENTS } from '$shared/dungeon/content/overrides.js'

  const enabled = flag('gamemode.dungeon.enabled')

  let states = $state<{ segments: PartState | null; enemies: PartState | null }>({ segments: null, enemies: null })
  let loaded = $state(false)
  let message = $state('')
  let busy = $state(false)

  const overview = $derived(summarize(states))
  const when = (iso: string) => new Date(iso).toLocaleString()

  async function load() {
    try {
      const [segments, enemies] = await Promise.all([
        api.GET('/api/admin/dungeon/content/{part}', { params: { path: { part: 'segments' } } }),
        api.GET('/api/admin/dungeon/content/{part}', { params: { path: { part: 'enemies' } } }),
        loadArtLibrary(),
      ])
      states = { segments: segments.data ?? null, enemies: enemies.data ?? null }
      if (!segments.data || !enemies.data) message = "Couldn't load the saved content"
    } catch {
      message = "Couldn't load the saved content (no connection)"
    }
    loaded = true
  }

  async function resetAll() {
    if (!confirm(`Put the code's content back for ${overview.overridden.map(p => p.title).join(' and ')}? New runs play it at once.`))
      return
    busy = true
    message = ''
    try {
      for (const p of overview.overridden) {
        const r =
          p.part === 'enemies'
            ? await api.PUT('/api/admin/dungeon/content/{part}', { params: { path: { part: 'enemies' } }, body: EMPTY_ENEMIES })
            : await api.PUT('/api/admin/dungeon/content/{part}', { params: { path: { part: 'segments' } }, body: EMPTY_SEGMENTS })
        if (r.error) message = `Resetting ${p.title} failed (${r.error.error})`
      }
    } catch {
      message = 'Resetting failed (no connection)'
    }
    busy = false
    await load()
  }

  onMount(() => void load())
</script>

<p class="text-sm text-text-muted">
  Internal: Dungeons &amp; Darts is {$enabled ? 'on' : 'off'} for you (the <code>gamemode.dungeon.enabled</code> flag). The editors here are for
  prototyping and balancing; the code stays the source of truth for the final numbers.
</p>

<section class={CARD} aria-label="Content" data-testid="overview-content">
  <h2 class={H2}>Content</h2>
  <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
    <dt class="text-text-muted">Enemies</dt>
    <dd data-testid="count-enemies">{overview.counts.enemies}</dd>
    <dt class="text-text-muted">Artifacts</dt>
    <dd data-testid="count-artifacts">{overview.counts.artifacts}</dd>
    <dt class="text-text-muted">Segment items</dt>
    <dd data-testid="count-items">{overview.counts.segmentItems}</dd>
    <dt class="text-text-muted">Art</dt>
    <dd data-testid="count-art">{$artLibrary.loaded ? $artLibrary.items.length : '…'}</dd>
  </dl>
</section>

<section class={CARD} aria-label="Overrides" data-testid="overview-overrides">
  <h2 class={H2}>Overrides</h2>
  {#if !loaded}
    <p class="text-sm text-text-muted">Loading…</p>
  {:else}
    <p class="text-sm" data-testid="overrides-state">
      {overview.overridden.length
        ? 'Overrides active: new runs play the saved content over the code.'
        : 'None: runs play the code’s content.'}
    </p>
    <ul class="flex flex-col gap-1 text-sm">
      {#each overview.parts as p (p.part)}
        <li>
          <a href={`#${tabHref(p.part)}`} class="font-medium text-text">{p.title}</a>:
          {p.overrides ? `${p.overrides} overridden` : 'code'}
          {#if p.broken}<span class="text-warn"> · the stored document no longer passes the checks, runs play the code</span>{/if}
          {#if p.overrides && p.savedAt}<span class="text-text-muted"> · saved by {p.savedBy ?? 'someone'}, {when(p.savedAt)}</span>{/if}
        </li>
      {/each}
    </ul>
    {#if overview.last}
      <p class="text-xs text-text-muted" data-testid="last-edit">Last edit: {overview.last.by ?? 'someone'}, {when(overview.last.at)}</p>
    {/if}
    {#if overview.overridden.length}
      <div><button class={BTN} disabled={busy} onclick={resetAll}>Reset all to the code's content</button></div>
    {/if}
  {/if}
  {#if message}<p class="text-sm text-danger-text" role="alert">{message}</p>{/if}
</section>

<section class={CARD} aria-label="Tabs">
  <h2 class={H2}>What each tab does</h2>
  <ul class="flex flex-col gap-1 text-sm">
    {#each DUNGEON_TABS.filter(t => t.id !== 'overview') as t (t.id)}
      <li><a href={`#${tabHref(t.id)}`} class="font-medium text-text">{t.title}</a> <span class="text-text-muted">· {t.blurb}</span></li>
    {/each}
  </ul>
</section>
