<!-- Settings › Webhooks (behind webhooks.enabled): the player's webhooks, the editor, a new signing
     secret shown once. Design: docs/superpowers/specs/2026-12-26-webhooks-design.md -->
<script lang="ts">
  import { onMount } from 'svelte'
  import { Copy, Plus, Webhook as WebhookIcon } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Modal } from '$lib/components/ui/modal'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import SettingsCard from '$lib/components/settings/SettingsCard.svelte'
  import {
    blankDraft,
    deleteWebhook,
    draftOf,
    duplicateWebhook,
    listBoards,
    listWebhooks,
    setWebhookEnabled,
    type Draft,
    type Webhook,
    type WebhookBoard,
  } from '$lib/webhooks/model'
  import { PRESETS, fromPreset } from '$lib/webhooks/presets'
  import WebhookRow from './WebhookRow.svelte'
  import WebhookEditor from './WebhookEditor.svelte'

  let webhooks = $state<Webhook[] | null>(null)
  let limit = $state(20)
  let boards = $state<WebhookBoard[]>([])
  let failed = $state(false)
  let error: string | null = $state(null)
  let editing: { id: string | null; draft: Draft } | null = $state(null)
  let secret: string | null = $state(null)
  let deleting: Webhook | null = $state(null)

  async function load() {
    failed = false
    try {
      const [r, b] = await Promise.all([listWebhooks(), listBoards()])
      boards = b
      webhooks = r.webhooks
      limit = r.limit
    } catch {
      failed = true
    }
  }
  onMount(load)

  const full = $derived((webhooks?.length ?? 0) >= limit)

  function replace(w: Webhook) {
    webhooks = webhooks?.some(x => x.id === w.id) ? webhooks.map(x => (x.id === w.id ? w : x)) : [...(webhooks ?? []), w]
  }

  function saved(w: Webhook, signingSecret: string | null) {
    replace(w)
    editing = null
    secret = signingSecret
  }

  async function toggle(w: Webhook, on: boolean) {
    error = null
    const r = await setWebhookEnabled(w.id, on)
    if (r) replace(r)
    else error = 'Couldn’t change it. Try again.'
  }

  async function duplicate(w: Webhook) {
    error = null
    const r = await duplicateWebhook(w.id)
    if ('error' in r) error = r.error
    else saved(r.webhook, r.signingSecret)
  }

  async function remove(w: Webhook) {
    deleting = null
    if (await deleteWebhook(w.id)) webhooks = webhooks?.filter(x => x.id !== w.id) ?? null
    else error = 'Couldn’t delete it. Try again.'
  }
</script>

<SettingsCard
  id="webhooks-title"
  title="Webhooks"
  description="Send your game’s events to your own addresses: flash Home Assistant’s lights on a 140, post a win to a chat."
>
  {#if failed}
    <ErrorText
      >Couldn’t load your webhooks. <button
        type="button"
        class="underline bg-transparent border-0 p-0 text-inherit cursor-pointer"
        onclick={load}>Try again</button
      ></ErrorText
    >
  {:else if webhooks === null}
    <LoadingBlock label="Loading your webhooks" rows={3} onretry={load} />
  {:else if webhooks.length === 0}
    <div class="flex flex-col items-start gap-3 py-2" data-testid="webhooks-empty">
      <WebhookIcon size={28} class="text-text-muted" aria-hidden="true" />
      <p class="text-body text-text-muted">
        A webhook sends a request when something happens in your game. For example: when you score 140 or more, call your Home Assistant,
        which flashes the living room lights.
      </p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full" role="group" aria-label="Start from a preset">
        {#each PRESETS as p (p.id)}
          <button
            type="button"
            class="flex flex-col gap-1 p-3 text-left rounded-md border border-line-2 bg-transparent text-text cursor-pointer hover:border-text-dim"
            onclick={() => (editing = { id: null, draft: fromPreset(p, boards) })}
          >
            <span class="text-body font-semibold">{p.label}</span>
            <span class="text-small text-text-dim">{p.about}</span>
          </button>
        {/each}
      </div>
      <Button variant="accent" onclick={() => (editing = { id: null, draft: blankDraft() })}><Plus size={16} />New webhook</Button>
    </div>
  {:else}
    <ul class="p-0 flex flex-col" aria-label="Your webhooks">
      {#each webhooks as w (w.id)}
        <WebhookRow
          webhook={w}
          board={boards.find(b => b.id === w.boardId) ?? null}
          ontoggle={(on: boolean) => toggle(w, on)}
          onedit={() => (editing = { id: w.id, draft: draftOf(w) })}
          onduplicate={() => duplicate(w)}
          ondelete={() => (deleting = w)}
        />
      {/each}
    </ul>
    <div class="flex items-center gap-3">
      <Button variant="outline" disabled={full} onclick={() => (editing = { id: null, draft: blankDraft() })}
        ><Plus size={16} />New webhook</Button
      >
      {#if full}<span class="text-small text-text-dim">You have the most webhooks you can ({limit})</span>{/if}
    </div>
  {/if}
  {#if error}<ErrorText>{error}</ErrorText>{/if}
</SettingsCard>

{#if editing}
  <WebhookEditor
    id={editing.id}
    initial={editing.draft}
    {boards}
    onclose={() => (editing = null)}
    onsaved={saved}
    onsecret={(s: string) => (secret = s)}
  />
{/if}

{#if secret}
  <Modal title="Signing secret" subtitle="Copy it now: it isn’t shown again." onclose={() => (secret = null)}>
    <code data-testid="webhook-secret" class="block p-3 rounded-sm bg-surface-2 type-mono-sm break-all">{secret}</code>
    <p class="text-small text-text-dim">
      Each request carries <code>X-Dartcade-Signature: t=…,v1=…</code>, the HMAC-SHA256 of <code>t.body</code> with this secret.
    </p>
    {#snippet footer()}
      <Button variant="ghost" onclick={() => void navigator.clipboard.writeText(secret ?? '')}><Copy size={16} />Copy</Button>
      <Button variant="accent" onclick={() => (secret = null)}>Done</Button>
    {/snippet}
  </Modal>
{/if}

{#if deleting}
  {@const w = deleting}
  <Modal title="Delete webhook" subtitle="“{w.name}” and its log go for good." onclose={() => (deleting = null)}>
    {#snippet footer()}
      <Button variant="ghost" onclick={() => (deleting = null)}>Cancel</Button>
      <Button variant="danger" onclick={() => remove(w)}>Delete</Button>
    {/snippet}
  </Modal>
{/if}
