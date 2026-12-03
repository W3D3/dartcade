<!--
  The bar every Dungeon content page shares: what is saved, and Save, Reset to default, Export and
  Import. A save is what new runs play at once; Reset to default only resets the form until saved.
-->
<script lang="ts">
  import { inviteTime } from '$lib/lobby/format'
  import type { ContentState } from '$lib/dungeon/content/segments.svelte'
  import { BTN, CARD } from '$lib/dungeon/playground/ui'

  let {
    part,
    server,
    dirty,
    busy,
    problems,
    message,
    onsave,
    onreset,
    exportJson,
    onimport,
  }: {
    part: string
    server: ContentState | null
    dirty: boolean
    busy: boolean
    problems: string[]
    message: string
    onsave: () => Promise<void>
    onreset: () => void
    exportJson: () => string
    /** Returns the file's problems; empty when it replaced the form. */
    onimport: (text: string) => string[]
  } = $props()

  let importProblems = $state<string[]>([])
  let file = $state<HTMLInputElement>()

  function download() {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `dungeon-${part}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function picked(e: Event & { currentTarget: HTMLInputElement }) {
    const f = e.currentTarget.files?.[0]
    if (f) importProblems = onimport(await f.text())
    if (file) file.value = ''
  }
</script>

<section class={CARD} aria-label="Save">
  <p class="text-sm text-text-muted" data-testid="content-status">
    {#if !server}
      Loading…
    {:else if server.savedAt}
      Saved {inviteTime(server.savedAt, new Date())}{server.savedBy ? ` by ${server.savedBy}` : ''}: new runs play it.
    {:else}
      Nothing saved: runs play the built-in content.
    {/if}
    {dirty ? 'The form has unsaved changes.' : ''}
  </p>
  <div class="flex flex-wrap gap-2">
    <button class="{BTN} border-accent text-accent" disabled={busy || !dirty || problems.length > 0} onclick={() => void onsave()}
      >Save</button
    >
    <button class={BTN} disabled={busy} onclick={onreset}>Reset to default</button>
    <button class={BTN} onclick={download}>Export JSON</button>
    <button class={BTN} onclick={() => file?.click()}>Import JSON</button>
    <input bind:this={file} type="file" accept="application/json,.json" class="hidden" onchange={picked} aria-label="Import JSON file" />
  </div>
  <p class="text-xs text-text-muted">
    A prototyping tool: a save changes new runs at once and how stored runs replay. Final balance goes back into the code.
  </p>
  {#if message}<p class="text-sm text-danger-text" role="alert">{message}</p>{/if}
  {#each [...problems, ...importProblems.map(p => `Import: ${p}`), ...(server?.problems ?? []).map(p => `Saved: ${p}`)] as p (p)}
    <p class="text-sm text-danger-text" data-testid="content-problem">{p}</p>
  {/each}
</section>
