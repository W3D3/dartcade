<!-- The editor's Request tab: where it goes, its headers and body (with the variables and a preview
     from a sample event), timing and signing, and Send test. -->
<script lang="ts">
  import { Plus, Send, Trash } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Input } from '$lib/components/ui/input'
  import Select from '$lib/components/ui/select/select.svelte'
  import { Switch } from '$lib/components/ui/switch'
  import { BODY_TYPES, METHODS, WEBHOOK_LIMITS } from '$shared/webhooks/rules.js'
  import { VARIABLES } from '$shared/webhooks/template.js'
  import { pick, preview, type Draft, type TestResult, type WebhookBoard } from '$lib/webhooks/model'
  import Field from './Field.svelte'
  import TargetFields from './TargetFields.svelte'

  let {
    draft = $bindable(),
    boards,
    problems,
    testing,
    result,
    ontest,
    onrotate,
  }: {
    draft: Draft
    boards: WebhookBoard[]
    problems: Map<string, string>
    testing: boolean
    result: TestResult | null
    ontest: () => void
    /** Makes a new signing secret; only for a saved webhook that signs. */
    onrotate?: () => void
  } = $props()

  let bodyEl: HTMLTextAreaElement | undefined = $state()
  const insecure = $derived(draft.url.startsWith('http://'))
  const shown = $derived(preview(draft, 'body'))
  const limits = $derived(WEBHOOK_LIMITS.timeoutMs[draft.target])
  const BODY_LABELS: Record<(typeof BODY_TYPES)[number], string> = { json: 'JSON', form: 'Form', text: 'Plain text', none: 'No body' }

  /** Puts `{{name}}` at the cursor in the body. */
  function insert(name: string) {
    if (!name) return
    const at = bodyEl?.selectionStart ?? draft.body.length
    const end = bodyEl?.selectionEnd ?? at
    draft.body = `${draft.body.slice(0, at)}{{${name}}}${draft.body.slice(end)}`
    requestAnimationFrame(() => {
      bodyEl?.focus()
      bodyEl?.setSelectionRange(at + name.length + 4, at + name.length + 4)
    })
  }
</script>

<div class="flex flex-col gap-4">
  <TargetFields bind:draft {boards} {problems} />
  <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-2 items-start">
    <Field label="Method" id="wh-method">
      <Select
        label="Method"
        class="min-w-[100px]"
        value={draft.method}
        onchange={(m: string) => (draft.method = pick(METHODS, m) ?? draft.method)}
        options={METHODS.map(m => ({ value: m, label: m }))}
      />
    </Field>
    <Field label="Address" id="wh-url" error={problems.get('url')} hint={insecure ? 'http:// is sent unencrypted' : undefined}>
      <Input id="wh-url" bind:value={draft.url} placeholder="https://example.com/hook" spellcheck={false} autocomplete="off" />
    </Field>
  </div>

  <div class="flex flex-col gap-2">
    <span class="text-small font-semibold text-text-muted">Headers</span>
    {#each draft.headers as h, i (i)}
      <div class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2 items-start">
        <div class="flex flex-col gap-1">
          <Input aria-label="Header {i + 1} name" bind:value={h.name} placeholder="Authorization" spellcheck={false} />
          {#if problems.get(`headers.${i}.name`)}<p role="alert" class="text-small text-live-text">
              {problems.get(`headers.${i}.name`)}
            </p>{/if}
        </div>
        <div class="flex flex-col gap-1">
          <Input
            aria-label="Header {i + 1} value"
            type="password"
            bind:value={h.value}
            placeholder={h.set ? 'Saved · type to replace' : 'Bearer …'}
            autocomplete="off"
          />
          {#if problems.get(`headers.${i}.value`)}<p role="alert" class="text-small text-live-text">
              {problems.get(`headers.${i}.value`)}
            </p>{/if}
        </div>
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label="Remove header {i + 1}"
          onclick={() => (draft.headers = draft.headers.filter((_, j) => j !== i))}><Trash size={16} /></Button
        >
      </div>
    {/each}
    {#if draft.headers.length < WEBHOOK_LIMITS.headers}
      <Button variant="ghost" class="self-start" onclick={() => (draft.headers = [...draft.headers, { name: '', value: '', set: false }])}
        ><Plus size={16} />Add header</Button
      >
    {/if}
    <p class="text-small text-text-dim">Header values are never shown again after you save.</p>
  </div>

  <div class="flex flex-wrap items-end gap-2">
    <Field label="Body" id="wh-bodytype" error={problems.get('bodyType')}>
      <Select
        label="Body type"
        value={draft.bodyType}
        onchange={(t: string) => (draft.bodyType = pick(BODY_TYPES, t) ?? draft.bodyType)}
        options={BODY_TYPES.map(t => ({ value: t, label: BODY_LABELS[t] }))}
      />
    </Field>
    {#if draft.bodyType !== 'none'}
      <Select
        label="Insert a variable"
        value=""
        onchange={insert}
        options={[{ value: '', label: 'Insert variable' }, ...VARIABLES.map(v => ({ value: v.name, label: `${v.name} · ${v.about}` }))]}
      />
    {/if}
  </div>
  {#if draft.bodyType !== 'none'}
    <textarea
      bind:this={bodyEl}
      bind:value={draft.body}
      rows="7"
      spellcheck="false"
      aria-label="Body template"
      aria-describedby={problems.get('body') ? 'wh-body-error' : undefined}
      maxlength={WEBHOOK_LIMITS.body}
      class="p-3 rounded-sm border border-line-3 bg-bg font-mono text-caption/normal resize-y"></textarea>
    {#if problems.get('body')}<p id="wh-body-error" role="alert" class="text-small text-live-text">{problems.get('body')}</p>{/if}
    <div class="flex flex-col gap-1">
      <span class="text-small font-semibold text-text-muted">Preview with a sample event</span>
      <pre
        data-testid="webhook-preview"
        class="p-3 rounded-sm bg-surface-2 font-mono text-caption/normal whitespace-pre-wrap break-all max-h-48 overflow-auto">{shown}</pre>
    </div>
  {/if}

  <div class="grid grid-cols-2 gap-3">
    <Field label="Timeout (seconds)" id="wh-timeout" error={problems.get('timeoutMs')} hint="{limits.min / 1000} to {limits.max / 1000}">
      <Input
        id="wh-timeout"
        type="number"
        min={limits.min / 1000}
        max={limits.max / 1000}
        value={draft.timeoutMs / 1000}
        oninput={(e: Event & { currentTarget: HTMLInputElement }) => (draft.timeoutMs = Math.round(Number(e.currentTarget.value) * 1000))}
      />
    </Field>
    <Field label="Retries" id="wh-retries" error={problems.get('retries')} hint="After a timeout or a server error">
      <Select
        label="Retries"
        value={String(draft.retries)}
        onchange={r => (draft.retries = Number(r))}
        options={Array.from({ length: WEBHOOK_LIMITS.retries[draft.target] + 1 }, (_, i) => ({
          value: String(i),
          label: i === 0 ? 'None' : `${i}`,
        }))}
      />
    </Field>
  </div>

  <label class="flex items-center justify-between gap-3">
    <span class="flex flex-col gap-[2px]">
      <span class="text-body">Sign requests</span>
      <span class="text-small text-text-dim">Adds X-Dartcade-Signature, an HMAC-SHA256 your receiver can check</span>
    </span>
    <Switch bind:checked={draft.signing} />
  </label>
  {#if onrotate && draft.signing}
    <Button variant="ghost" class="self-start" onclick={onrotate}>Make a new secret</Button>
  {/if}

  <div class="flex flex-col gap-2">
    <Button variant="outline" class="self-start" disabled={testing} onclick={ontest}
      ><Send size={16} />{testing ? 'Sending…' : 'Send test'}</Button
    >
    {#if result}
      <div
        data-testid="webhook-test-result"
        class="flex flex-col gap-1 p-3 rounded-sm border {result.ok ? 'border-accent' : 'border-live-text'}"
      >
        <span class="text-body font-semibold {result.ok ? 'text-accent' : 'text-live-text'}">
          {result.ok ? `Sent · ${result.status}` : (result.error ?? 'Failed')} · {result.durationMs} ms
        </span>
        {#if result.excerpt}<pre
            class="font-mono text-caption/normal whitespace-pre-wrap break-all text-text-dim">{result.excerpt}</pre>{/if}
      </div>
    {/if}
  </div>
</div>
