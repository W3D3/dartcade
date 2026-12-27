<!-- Creates or edits a webhook: Trigger, Request and (once saved) Log tabs, checked with the server's
     schema as you type, saved together. A new signing secret is shown once by the section. -->
<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity'
  import Select from '$lib/components/ui/select/select.svelte'
  import { PRESETS, fromPreset } from '$lib/webhooks/presets'
  import { Modal } from '$lib/components/ui/modal'
  import * as Tabs from '$lib/components/ui/tabs'
  import { Button } from '$lib/components/ui/button/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import {
    draftProblems,
    rotateSecret,
    saveWebhook,
    testWebhook,
    type Draft,
    type TestResult,
    type Webhook,
    type WebhookBoard,
  } from '$lib/webhooks/model'
  import TriggerFields from './TriggerFields.svelte'
  import RequestFields from './RequestFields.svelte'
  import DeliveryLog from './DeliveryLog.svelte'

  let {
    id,
    initial,
    boards,
    onclose,
    onsaved,
    onsecret,
  }: {
    id: string | null
    initial: Draft
    boards: WebhookBoard[]
    onclose: () => void
    onsaved: (w: Webhook, signingSecret: string | null) => void
    onsecret: (signingSecret: string) => void
  } = $props()

  // svelte-ignore state_referenced_locally
  let draft: Draft = $state($state.snapshot(initial))
  let tab = $state('trigger')
  let tried = $state(false)
  let saving = $state(false)
  let testing = $state(false)
  let result: TestResult | null = $state(null)
  let serverProblems = $state(new Map<string, string>())
  let error: string | null = $state(null)

  const local = $derived(draftProblems(draft))
  // Field errors show once Save was tried, or while the field has something in it worth checking
  const problems = $derived.by(() => {
    const out = new SvelteMap(serverProblems)
    for (const [k, v] of local) if (tried || (k === 'url' && draft.url !== '') || k === 'body' || k.startsWith('headers.')) out.set(k, v)
    return out
  })
  const TRIGGER_FIELDS = ['name', 'conditions', 'cooldownS']

  async function save() {
    tried = true
    error = null
    if (local.size > 0) {
      // Show the tab with the first problem
      const first = [...local.keys()][0]
      tab = TRIGGER_FIELDS.some(f => first.startsWith(f)) ? 'trigger' : 'request'
      return
    }
    saving = true
    const r = await saveWebhook(id, draft)
    saving = false
    if (r.ok) return onsaved(r.webhook, r.signingSecret)
    serverProblems = r.problems
    error = r.error ?? (r.problems.size > 0 ? null : 'Couldn’t save it. Try again.')
  }

  async function rotate() {
    if (!id) return
    const s = await rotateSecret(id)
    if (s) onsecret(s)
    else error = 'Couldn’t make a new secret. Try again.'
  }

  async function test() {
    testing = true
    result = null
    const r = await testWebhook(id, draft)
    testing = false
    if ('problems' in r) {
      tried = true
      serverProblems = r.problems
      if (r.problems.size === 0) error = 'Couldn’t send the test. Try again in a moment.'
    } else result = r
  }
</script>

<Modal {onclose} title={id ? 'Edit webhook' : 'New webhook'} widthClass="max-w-2xl" class="md:p-6">
  {#if id === null}
    <Select
      label="Start from"
      value=""
      onchange={(picked: string) => {
        const p = PRESETS.find(x => x.id === picked)
        if (p) draft = fromPreset(p, boards)
      }}
      options={[{ value: '', label: 'Start from a preset…' }, ...PRESETS.map(p => ({ value: p.id, label: p.label }))]}
    />
  {/if}
  <Tabs.Root bind:value={tab} class="flex flex-col gap-4">
    <Tabs.List aria-label="Webhook" class="flex border-b border-line-2">
      <Tabs.Trigger variant="line" value="trigger">Trigger</Tabs.Trigger>
      <Tabs.Trigger variant="line" value="request">Request</Tabs.Trigger>
      {#if id}<Tabs.Trigger variant="line" value="log">Log</Tabs.Trigger>{/if}
    </Tabs.List>
    <Tabs.Content value="trigger"><TriggerFields bind:draft {problems} /></Tabs.Content>
    <Tabs.Content value="request"
      ><RequestFields
        bind:draft
        {boards}
        {problems}
        {testing}
        {result}
        ontest={test}
        onrotate={id && initial.signing ? rotate : undefined}
      /></Tabs.Content
    >
    {#if id}<Tabs.Content value="log"
        ><!-- Mounted while shown, so it fetches the log afresh each time: a test just sent is in it -->{#if tab === 'log'}<DeliveryLog
            {id}
          />{/if}</Tabs.Content
      >{/if}
  </Tabs.Root>
  {#snippet footer()}
    <div class="flex flex-col gap-2 w-full">
      {#if error}<ErrorText>{error}</ErrorText>{/if}
      {#if tried && local.size > 0}<ErrorText>Some fields need a look before it can be saved.</ErrorText>{/if}
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={onclose}>Cancel</Button>
        <Button variant="accent" disabled={saving} onclick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>
    </div>
  {/snippet}
</Modal>
