<!-- The editor's Trigger tab: the name, the event and its conditions, the cooldown. -->
<script lang="ts">
  import { Input } from '$lib/components/ui/input'
  import Select from '$lib/components/ui/select/select.svelte'
  import Chip from '$lib/components/ui/chip/chip.svelte'
  import { Switch } from '$lib/components/ui/switch'
  import { GAME_NAMES, isGameId, type GameId } from '$shared/gameNames.js'
  import { EVENT_KINDS, WEBHOOK_EVENTS } from '$shared/webhooks/events.js'
  import { COMPARISONS, WEBHOOK_LIMITS } from '$shared/webhooks/rules.js'
  import { pick, type Draft } from '$lib/webhooks/model'
  import Field from './Field.svelte'

  let { draft = $bindable(), problems }: { draft: Draft; problems: Map<string, string> } = $props()

  const meta = $derived(WEBHOOK_EVENTS[draft.event])
  const numbers = $derived(meta.numbers)
  const MODES = Object.keys(GAME_NAMES).filter(isGameId)

  const playerValue = $derived(
    typeof draft.conditions.player === 'string' ? draft.conditions.player : `seat-${draft.conditions.player.seat}`,
  )
  const PLAYERS = [
    { value: 'me', label: 'Only me' },
    { value: 'any', label: 'Any player' },
    ...Array.from({ length: 6 }, (_, i) => ({ value: `seat-${i + 1}`, label: `Seat ${i + 1}` })),
  ]

  function setEvent(picked: string) {
    const kind = pick(EVENT_KINDS, picked)
    if (!kind) return
    const next = WEBHOOK_EVENTS[kind]
    const c = draft.conditions
    // Keep what still applies to the new event, drop what doesn't
    const value = c.value && next.numbers.includes(c.value.field) ? c.value : null
    draft.event = kind
    draft.conditions = { ...c, value, player: next.subject ? c.player : 'any' }
  }

  function setPlayer(v: string) {
    draft.conditions.player = v === 'me' || v === 'any' ? v : { seat: Number(v.slice(5)) }
  }

  function setField(field: string) {
    draft.conditions.value =
      field === '' ? null : { field, op: draft.conditions.value?.op ?? '>=', value: draft.conditions.value?.value ?? 0 }
  }

  function toggleMode(m: GameId) {
    const now = draft.conditions.modes ?? []
    const next = now.includes(m) ? now.filter(x => x !== m) : [...now, m]
    draft.conditions.modes = next.length === 0 ? null : next
  }
</script>

<div class="flex flex-col gap-4">
  <Field label="Name" id="wh-name" error={problems.get('name')}>
    <Input id="wh-name" bind:value={draft.name} maxlength={WEBHOOK_LIMITS.name} placeholder="Flash the lights on 140+" />
  </Field>

  <Field label="When" id="wh-event">
    <Select
      label="Event"
      value={draft.event}
      onchange={setEvent}
      options={EVENT_KINDS.map(k => ({ value: k, label: WEBHOOK_EVENTS[k].label }))}
    />
  </Field>

  {#if meta.subject}
    <Field label="Whose" id="wh-player" error={problems.get('conditions.player')}>
      <Select label="Player" value={playerValue} onchange={setPlayer} options={PLAYERS} />
    </Field>
  {/if}

  {#if numbers.length > 0}
    <Field label="Only when" id="wh-value" error={problems.get('conditions.value.field') ?? problems.get('conditions.value.value')}>
      <div class="flex flex-wrap gap-2">
        <Select
          label="Number"
          value={draft.conditions.value?.field ?? ''}
          onchange={setField}
          options={[{ value: '', label: 'Always' }, ...numbers.map(n => ({ value: n, label: n }))]}
        />
        {#if draft.conditions.value}
          <Select
            label="Comparison"
            class="min-w-[90px]"
            value={draft.conditions.value.op}
            onchange={(op: string) =>
              draft.conditions.value && (draft.conditions.value.op = pick(COMPARISONS, op) ?? draft.conditions.value.op)}
            options={COMPARISONS.map(c => ({ value: c, label: c }))}
          />
          <Input
            id="wh-value"
            type="number"
            class="w-28"
            aria-label="Value"
            value={draft.conditions.value.value}
            oninput={(e: Event & { currentTarget: HTMLInputElement }) =>
              draft.conditions.value && (draft.conditions.value.value = Number(e.currentTarget.value))}
          />
        {/if}
      </div>
    </Field>
  {/if}

  <div class="flex flex-col gap-[6px]">
    <span class="text-small font-semibold text-text-muted" id="wh-modes">Game modes</span>
    <div class="flex flex-wrap gap-2" role="group" aria-labelledby="wh-modes">
      <Chip selected={draft.conditions.modes === null} onclick={() => (draft.conditions.modes = null)}>Every mode</Chip>
      {#each MODES as m (m)}
        <Chip selected={draft.conditions.modes?.includes(m) ?? false} onclick={() => toggleMode(m)}>{GAME_NAMES[m].short}</Chip>
      {/each}
    </div>
  </div>

  <label class="flex items-center justify-between gap-3">
    <span class="flex flex-col gap-[2px]">
      <span class="text-body">Only on my boards</span>
      <span class="text-small text-text-dim">Leave out darts thrown on a friend’s board in an online game</span>
    </span>
    <Switch bind:checked={draft.conditions.myBoard} />
  </label>

  <div class="flex flex-col gap-2 p-3 rounded-md border border-line-2" data-testid="webhook-others">
    <p class="text-small text-text-muted">
      This webhook sends the events of every game you play, or that runs on your board, including your opponents’ darts and scores.
    </p>
    <label class="flex items-center justify-between gap-3">
      <span class="flex flex-col gap-[2px]">
        <span class="text-body">Include other players’ names</span>
        <span class="text-small text-text-dim"
          >Off: they are sent as Seat 2, Seat 3 and so on. Turn it on only if the people you play with are happy for their names to go to
          this address.</span
        >
      </span>
      <Switch bind:checked={draft.othersNames} aria-label="Include other players’ names" />
    </label>
  </div>

  <Field
    label="Cooldown (seconds)"
    id="wh-cooldown"
    error={problems.get('cooldownS')}
    hint="The least time between two sends; useful for every-dart events"
  >
    <Input
      id="wh-cooldown"
      type="number"
      min={0}
      max={WEBHOOK_LIMITS.cooldownS}
      class="w-28"
      value={draft.cooldownS}
      oninput={(e: Event & { currentTarget: HTMLInputElement }) => (draft.cooldownS = Number(e.currentTarget.value))}
    />
  </Field>
</div>
