<!-- Where a webhook is sent from: our server (Remote) or the board's bridge on the player's own network
     (Local), and for Local the board whose bridge sends it. -->
<script lang="ts">
  import { Globe, House } from '@lucide/svelte'
  import * as RadioGroup from '$lib/components/ui/radio-group'
  import Select from '$lib/components/ui/select/select.svelte'
  import { WEBHOOK_LIMITS } from '$shared/webhooks/rules.js'
  import { hrefs } from '$lib/routes'
  import type { Draft, WebhookBoard } from '$lib/webhooks/model'
  import Field from './Field.svelte'

  let { draft = $bindable(), boards, problems }: { draft: Draft; boards: WebhookBoard[]; problems: Map<string, string> } = $props()

  const picked = $derived(boards.find(b => b.id === draft.boardId))

  function setTarget(v: string) {
    if (v !== 'remote' && v !== 'local') return
    draft.target = v
    // Keep the timing inside what the new target allows
    const t = WEBHOOK_LIMITS.timeoutMs[v]
    if (draft.timeoutMs < t.min || draft.timeoutMs > t.max) draft.timeoutMs = t.default
    draft.retries = Math.min(draft.retries, WEBHOOK_LIMITS.retries[v])
    if (v === 'local' && draft.boardId === null) draft.boardId = (boards.find(b => b.canSendWebhooks) ?? boards.at(0))?.id ?? null
  }
</script>

<div class="flex flex-col gap-[6px]">
  <span class="text-small font-semibold text-text-muted" id="wh-target">Sent from</span>
  <RadioGroup.Root value={draft.target} onValueChange={setTarget} aria-labelledby="wh-target" class="grid grid-cols-2 gap-2">
    <RadioGroup.Item variant="card" value="remote">
      <span class="flex items-center gap-2 text-body font-semibold"><Globe size={16} aria-hidden="true" />Remote</span>
      <span class="text-small text-text-dim">Dartcade’s server sends it, to an address on the internet</span>
    </RadioGroup.Item>
    <RadioGroup.Item variant="card" value="local">
      <span class="flex items-center gap-2 text-body font-semibold"><House size={16} aria-hidden="true" />Local</span>
      <span class="text-small text-text-dim">Your board’s bridge sends it, to Home Assistant or a device on your network</span>
    </RadioGroup.Item>
  </RadioGroup.Root>
</div>

{#if draft.target === 'local'}
  {#if boards.length === 0}
    <p class="text-small text-text-dim" data-testid="webhook-no-board">
      A local webhook needs a paired board: its bridge sends it. <a href={hrefs.settings('boards')}>Pair a board</a>
    </p>
  {:else}
    <Field label="Board" id="wh-board" error={problems.get('boardId')}>
      <Select
        label="Board"
        value={draft.boardId ?? ''}
        onchange={(id: string) => (draft.boardId = id || null)}
        options={boards.map(b => ({ value: b.id, label: b.online ? b.name : `${b.name} (offline)` }))}
      />
    </Field>
    {#if picked && !picked.canSendWebhooks}
      <p role="status" class="text-small text-warn" data-testid="webhook-bridge-old">
        Update this board’s bridge to send local webhooks: Settings › Boards › Bridge updates. Until then nothing is sent.
      </p>
    {:else}
      <p class="text-small text-text-dim">
        Only addresses on your own network: 192.168.x.x, 10.x.x.x, homeassistant.local and the like. The bridge refuses anything on the
        internet.
      </p>
    {/if}
  {/if}
{/if}
