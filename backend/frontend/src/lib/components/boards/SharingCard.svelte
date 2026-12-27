<script lang="ts">
  // The board's Shared with card (boards.sharing.enabled): the friends its owner lets play on it, and
  // adding or removing one. A friend picks the board for a game and runs its commands while playing at it; the settings stay the owner's.
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { Users, X } from '@lucide/svelte'
  import { api, type Board } from '$lib/api'
  import type { Friend } from '$lib/api/lobby-ws'
  import FriendCombobox from '$lib/components/guestClaims/FriendCombobox.svelte'
  import PlayerRow from '$lib/components/friends/PlayerRow.svelte'
  import { me } from '$lib/lobby/sockets'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import SectionCard from './SectionCard.svelte'

  let { board, class: className = '' }: { board: Board; class?: string } = $props()

  let shares = $state<{ userId: string }[] | null>(null)
  let error = $state('')
  // Shares are with friends only (unfriending deletes them): each row is that friend as the Friends list shows them
  const sharedFriends = $derived((shares ?? []).flatMap(s => ($me?.friends?.friends ?? []).filter(f => f.id === s.userId)))

  async function load(id: string) {
    const { data } = await api.GET('/api/boards/{id}/shares', { params: { path: { id } } }).catch(() => ({ data: undefined }))
    if (id === board.id) shares = data?.shares ?? []
  }

  $effect(() => {
    shares = null
    error = ''
    void load(board.id)
  })

  async function change(userId: string, add: boolean) {
    error = ''
    const params = { params: { path: { id: board.id, userId } } }
    const { response } = await (
      add ? api.PUT('/api/boards/{id}/shares/{userId}', params) : api.DELETE('/api/boards/{id}/shares/{userId}', params)
    ).catch(() => ({ response: undefined }))
    if (!response?.ok) error = add ? "Couldn't share the board. Try again." : "Couldn't stop sharing. Try again."
    await load(board.id)
  }
</script>

<SectionCard title="Shared with" icon={Users} class={className}>
  <p class="text-small text-text-muted">
    Friends you share {board.name} with can pick it for their games, and while they play at it they can start, stop, reset and calibrate it. They
    can't change its settings. Remove someone any time; a game they're playing still finishes.
  </p>
  {#if shares !== null}
    {#if sharedFriends.length > 0}
      <ul class="flex flex-col gap-2" aria-label="Friends with access">
        {#each sharedFriends as f (f.id)}
          <PlayerRow friend={f}>
            {#snippet actions()}
              <button
                type="button"
                aria-label="Stop sharing with {f.name}"
                onclick={() => change(f.id, false)}
                class="relative shrink-0 flex size-9 items-center justify-center rounded-md text-text-muted cursor-pointer transition-colors hover:bg-surface-active hover:text-text"
              >
                <X size={16} />
              </button>
            {/snippet}
          </PlayerRow>
        {/each}
      </ul>
    {/if}
    <FriendCombobox label="Share with a friend" exclude={shares.map(s => s.userId)} onpick={(f: Friend) => change(f.id, true)} />
  {:else}
    <Skeleton class="h-11 rounded-lg md:h-9" />
  {/if}
  {#if error}<ErrorText class="text-small">{error}</ErrorText>{/if}
</SectionCard>
