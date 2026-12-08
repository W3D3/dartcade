<script lang="ts">
  // A lobby invite in a DM (Chat board): the lobby and its next game, then whether the friend
  // joined. The invitee opens it on the Invites page (which also handles leaving another lobby).
  import { Check } from '@lucide/svelte'
  import type { ChatMessage } from '$lib/api'
  import { rulesOf } from '$lib/gameViews/rules'
  import { me } from '$lib/lobby/sockets'
  import { hrefs } from '$lib/routes'
  import { gameTitle } from '$shared/gameNames'
  import { timeOf } from '$lib/chat/view'

  let { message, myId, inviteeName }: { message: ChatMessage; myId: string; inviteeName: string } = $props()

  const data = $derived(message.data ?? {})
  const mine = $derived(message.sender?.id === myId)
  const host = $derived(mine ? 'you' : (message.sender?.name ?? ''))
  const rules = $derived(data.mode ? [gameTitle(data.mode), rulesOf(data.mode, data.config ?? {}, 2)].filter(Boolean).join(' · ') : '')
  const inLobby = $derived($me?.lobby?.id === data.lobbyId)
  const pending = $derived(($me?.invites ?? []).some(i => i.id === data.inviteId))
</script>

<div
  class="flex flex-col gap-[10px] py-3 px-[14px] w-full max-w-[320px] box-border rounded-[16px_16px_6px_16px] bg-card-active border-[1.5px] border-accent"
>
  <span class="flex items-center gap-2">
    <span class="size-2 rounded-full bg-accent"></span>
    <span class="text-micro font-bold tracking-[.12em] uppercase text-accent">{mine ? 'You sent a lobby invite' : 'Lobby invite'}</span>
    <span class="ml-auto text-caption text-text-dim">{timeOf(message.createdAt)}</span>
  </span>
  <span class="flex flex-col gap-[2px]">
    <span class="type-section-title font-bold leading-none">{data.name}</span>
    <span class="text-small text-text-muted">{[rules, `hosted by ${host}`].filter(Boolean).join(' · ')}</span>
  </span>
  {#if data.joinedAt}
    <span class="flex items-center gap-2 h-8 px-3 rounded-md bg-accent-tint text-accent text-small font-semibold">
      <Check size={16} strokeWidth={2.6} />{mine ? inviteeName : 'You'} joined · {timeOf(data.joinedAt)}
      {#if inLobby}<a href={hrefs.lobby()} class="ml-auto text-small">Open lobby</a>{/if}
    </span>
  {:else if pending}
    <a
      href={hrefs.invites()}
      class="h-8 px-3 rounded-md bg-accent text-accent-fg text-small font-semibold flex items-center justify-center no-underline hover:text-accent-fg"
      >Open invite</a
    >
  {:else if inLobby}
    <a href={hrefs.lobby()} class="text-small">Open lobby</a>
  {/if}
</div>
