<script lang="ts">
  // A PR preview's sign-in, above the normal form (Login.svelte): one tap as a seeded account, or
  // straight in with ?as=<name> (`auto`).
  import { onMount } from 'svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Spinner } from '$lib/components/ui/spinner'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { signInAs } from '$lib/devUsers'
  import { DEV_ACCOUNTS, type DevAccount } from '$shared/devAccounts'

  let { pr, auto }: { pr: number; auto?: DevAccount } = $props()

  const [admin, ...players] = DEV_ACCOUNTS
  let busy = $state<string | null>(null)
  let error = $state('')

  async function pick(user: DevAccount) {
    busy = user.email
    error = ''
    try {
      error = (await signInAs(user)) ?? ''
    } finally {
      busy = null
    }
  }

  onMount(() => {
    if (auto) void pick(auto)
  })
</script>

<section aria-labelledby="preview-sign-in" class="flex flex-col gap-3 rounded-lg border border-warn-line bg-warn-soft p-4">
  <div class="flex flex-col gap-1">
    <h2 id="preview-sign-in" class="type-eyebrow text-warn">Preview of PR #{pr}</h2>
    <p class="text-small text-text-muted">
      Skip the sign-in with a test account. Their passwords, emails and the accounts themselves can't be changed here.
    </p>
  </div>
  <Button type="button" variant="accent" disabled={busy !== null} onclick={() => void pick(admin)} class="w-full">
    {#if busy === admin.email}<Spinner />{/if}Continue as {admin.name}
  </Button>
  <div class="flex flex-wrap gap-2">
    {#each players as player (player.email)}
      <Button type="button" variant="outline" size="sm" disabled={busy !== null} onclick={() => void pick(player)}>
        {#if busy === player.email}<Spinner />{/if}{player.name}
      </Button>
    {/each}
  </div>
  {#if error}<ErrorText>{error}</ErrorText>{/if}
</section>
