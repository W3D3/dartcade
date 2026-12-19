<script lang="ts">
  // Settings' Profile: claim the Supporter badge for a donation made with another email than the
  // account's (a matching, verified one gets it by itself). The link mailed there lands back here
  // with `?supporter=<token>`, which this card opens. Behind support.badge.enabled and mail.
  import { Heart } from '@lucide/svelte'
  import { querystring, replace } from 'svelte-spa-router'
  import SettingsCard from './SettingsCard.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Input } from '$lib/components/ui/input/index.js'
  import { authInfo } from '$lib/authInfo'
  import { flag } from '$lib/flags'
  import { progress, reloadProgress } from '$lib/progress/store'
  import { hrefs } from '$lib/routes'
  import { CLAIM_PARAM, confirmClaim, requestClaim } from '$lib/supporters'
  import { SUPPORTER_PERK } from '$shared/progression.js'

  const badgeFlag = flag('support.badge.enabled')
  const holds = $derived(($progress?.perks.unlocked ?? []).includes(SUPPORTER_PERK))

  let email = $state('')
  let busy = $state(false)
  let sent = $state(false)
  let error = $state('')

  async function send() {
    if (busy || !email.trim()) return
    busy = true
    error = ''
    const problem = await requestClaim(email)
    busy = false
    if (problem) error = problem
    else sent = true
  }

  // A claim link: opened once, then the token leaves the address
  const token = $derived(new URLSearchParams($querystring ?? '').get(CLAIM_PARAM))
  $effect(() => {
    if (!token || !$badgeFlag) return
    void replace('/settings/profile')
    void confirmClaim(token).then(problem => {
      error = problem ?? ''
      if (!problem) reloadProgress()
    })
  })
</script>

{#if $badgeFlag && $authInfo.mail}
  <SettingsCard
    id="supporter-title"
    title="Donated to Dartcade?"
    description="Thank you! Supporters get a badge to wear next to their name. It's a thank-you, not a purchase: nothing in a game changes."
  >
    {#if holds}
      <p class="flex items-center gap-2 text-body text-text">
        <Heart size={16} fill="currentColor" class="text-accent" aria-hidden="true" />You have the Supporter badge.
      </p>
      <a href={hrefs.customise('badge')} class="self-start text-label font-semibold">Wear it on Customise</a>
    {:else if sent}
      <p class="text-body text-text" role="status">
        If a donation was made with that email, a link is on its way to it. Open it here, signed in, within an hour.
      </p>
    {:else}
      <p class="text-small text-text-muted">
        Donated on Ko-fi with this account's email? The badge is already yours. Used another email? Enter it and we'll mail a link to it.
      </p>
      <form
        class="flex flex-wrap gap-2"
        onsubmit={e => {
          e.preventDefault()
          void send()
        }}
      >
        <Input
          type="email"
          bind:value={email}
          placeholder="The email you donated with"
          aria-label="Email you donated with"
          class="flex-1 min-w-[220px]"
        />
        <Button type="submit" variant="outline" size="md" disabled={busy || !email.trim()}>Send link</Button>
      </form>
    {/if}
    {#if error}<ErrorText>{error}</ErrorText>{/if}
  </SettingsCard>
{/if}
