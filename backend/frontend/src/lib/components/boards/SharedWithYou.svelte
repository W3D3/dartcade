<script lang="ts">
  // Boards friends shared with you (boards.sharing.enabled): you pick them for a lobby seat; Leave
  // takes one off your list. Nothing shows while none is shared.
  import { Share2 } from '@lucide/svelte'
  import { onMount } from 'svelte'
  import { api } from '$lib/api'
  import type { components } from '$lib/api/schema'
  import { currentUser } from '$lib/auth'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import SectionCard from './SectionCard.svelte'

  type SharedBoard = components['schemas']['SharedBoardList']['boards'][number]
  let boards = $state<SharedBoard[]>([])
  let error = $state('')

  async function load() {
    const { data } = await api.GET('/api/boards/shared').catch(() => ({ data: undefined }))
    if (data) boards = data.boards
  }
  onMount(load)

  async function leave(b: SharedBoard) {
    const userId = $currentUser?.id
    if (!userId) return
    error = ''
    const { response } = await api
      .DELETE('/api/boards/{id}/shares/{userId}', { params: { path: { id: b.id, userId } } })
      .catch(() => ({ response: undefined }))
    if (!response?.ok) error = `Couldn't leave ${b.name}. Try again.`
    await load()
  }
</script>

{#if boards.length > 0}
  <SectionCard title="Shared with you" icon={Share2}>
    <p class="text-small text-text-muted">Friends' boards you can pick for your seat in a lobby.</p>
    <ul class="flex flex-col gap-2" aria-label="Boards shared with you">
      {#each boards as b (b.id)}
        <li class="flex items-center gap-3 min-h-11 px-3 rounded-lg bg-surface-inset border border-line">
          <span class="grow min-w-0 flex flex-col">
            <span class="truncate text-body">{b.name}</span>
            <span class="text-small text-text-muted">{b.ownerName}'s board · {b.online ? 'online' : 'offline'}</span>
          </span>
          <button
            type="button"
            onclick={() => leave(b)}
            class="h-9 px-3 rounded-md border border-line-strong text-label font-semibold cursor-pointer transition-colors hover:bg-surface-active"
          >
            Leave
          </button>
        </li>
      {/each}
    </ul>
    {#if error}<ErrorText class="text-small">{error}</ErrorText>{/if}
  </SectionCard>
{/if}
