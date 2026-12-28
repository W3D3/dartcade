<script lang="ts">
  import { enterApp } from '$lib/enterApp'
  import { Spinner } from '$lib/components/ui/spinner'
  import ScrollPage from '$lib/components/ScrollPage.svelte'
  import { hrefs } from '$lib/routes'
  import { onMount } from 'svelte'
  import { FingerprintPattern } from '@lucide/svelte'
  import { Checkbox } from '$lib/components/ui/checkbox/index.js'
  import { push, querystring } from 'svelte-spa-router'
  import { Button } from '$lib/components/ui/button/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Input } from '$lib/components/ui/input/index.js'
  import AuthPanel from '$lib/components/AuthPanel.svelte'
  import AuthHero from '$lib/components/AuthHero.svelte'
  import { authClient } from '$lib/auth'
  import { authInfo } from '$lib/authInfo'
  import { flag } from '$lib/flags'
  import { passkeyFailure, passkeysRemembered, passkeysSupported, rememberPasskeys } from '$lib/passkeys'
  import { sessionStore, peekReturn } from '$lib/returnTo'
  import { verifyCallback, rememberCredentials } from '$lib/verify'
  import DevUserSwitch from '$lib/components/DevUserSwitch.svelte'
  import PreviewSignIn from '$lib/components/PreviewSignIn.svelte'
  import { preview } from '$lib/preview'
  import { takeAsParam } from '$lib/devUsers'
  import AuthFooter from '$lib/components/AuthFooter.svelte'
  import BanNotice from '$lib/components/BanNotice.svelte'
  import { banFromSignIn, type Ban } from '$lib/bans'
  import DiscordSignIn from '$lib/components/DiscordSignIn.svelte'
  import { socialError } from '$lib/authRedirect'

  const justReset = new URLSearchParams($querystring ?? '').get('reset') === '1'
  const justDeleted = new URLSearchParams($querystring ?? '').get('deleted') === '1'
  // A failed Sign in with Discord comes back here (authRedirect moves its ?error= into the hash)
  const discordError = new URLSearchParams($querystring ?? '').get('error')
  const autoUser = takeAsParam($querystring ?? '')

  let email = $state('')
  let password = $state('')
  let keepSignedIn = $state(true)
  let error = $state(discordError ? socialError(discordError) : '')
  let ban = $state<Ban | null>(null)
  let loading = $state(false)

  // The flag is off for signed-out visitors unless it is on for everyone; a device that has used a
  // passkey keeps the button, so whoever has the flag can sign out and try it.
  const passkeysOn = flag('auth.passkeys.enabled')
  const showPasskey = $derived(passkeysSupported() && ($passkeysOn || passkeysRemembered()))
  let passkeyBusy = $state(false)

  async function passkeySignIn(autoFill: boolean) {
    if (!autoFill) passkeyBusy = true
    error = ''
    ban = null
    try {
      const { error: err } = await authClient.signIn.passkey({ autoFill })
      if (err) {
        ban = banFromSignIn(err)
        const failure = passkeyFailure(err, 'Could not sign in with a passkey')
        if (!ban && failure.kind === 'error') error = failure.text
        return
      }
      rememberPasskeys()
      await enterApp()
    } finally {
      if (!autoFill) passkeyBusy = false
    }
  }

  // Conditional UI: the browser offers the account's passkeys in the email field's autofill
  async function startAutofill() {
    try {
      if (await PublicKeyCredential.isConditionalMediationAvailable()) await passkeySignIn(true)
    } catch {
      // A browser without conditional UI: the button is still there
    }
  }
  onMount(() => {
    if (showPasskey) void startAutofill()
  })

  async function submit() {
    loading = true
    error = ''
    ban = null
    try {
      const { error: err } = await authClient.signIn.email({ email, password })
      if (err) {
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          // sendOnSignIn is off (it would mail a link back to "/"); send our own, with the
          // right callbackURL. Don't pass callbackURL to signIn.email itself: the client then
          // does a full-page redirect on success instead of letting us route in the SPA.
          await authClient.sendVerificationEmail({ email, callbackURL: verifyCallback(peekReturn(sessionStore())) })
          rememberCredentials(email, password)
          void push(`/verify?email=${encodeURIComponent(email)}&sent=1`)
          return
        }
        ban = banFromSignIn(err)
        if (ban) return
        error = err.message ?? 'Invalid credentials'
        return
      }
      await enterApp()
    } finally {
      loading = false
    }
  }
</script>

<ScrollPage class="flex flex-col md:flex-row bg-bg">
  <AuthPanel />
  <AuthHero />

  <main class="flex grow md:items-center md:justify-center">
    <form
      onsubmit={e => {
        e.preventDefault()
        void submit()
      }}
      class="flex w-full md:w-[400px] flex-col gap-5 md:gap-[26px] xl:gap-7 box-border px-5 py-6 md:p-0"
    >
      <div class="flex flex-col gap-2">
        <h1 class="font-display font-bold text-[34px] md:text-[44px] xl:text-[48px] uppercase tracking-title leading-none">Sign in</h1>
        <p class="hidden md:block text-body-lg text-text-muted">Welcome back. Your boards are waiting.</p>
      </div>

      {#if $preview}
        <PreviewSignIn pr={$preview.pr} auto={autoUser} />
      {/if}

      {#if justReset}
        <p class="text-[14px] text-accent">Password changed. Sign in with the new one.</p>
      {/if}
      {#if justDeleted}
        <p class="text-[14px] text-accent">Your account was deleted.</p>
      {/if}

      <div class="flex flex-col gap-[18px]">
        <div class="flex flex-col gap-2">
          <label for="login-email" class="field-label">Email</label>
          <Input
            size="lg"
            id="login-email"
            name="email"
            type="email"
            bind:value={email}
            autocomplete={showPasskey ? 'username webauthn' : 'username'}
            placeholder="you@example.com"
            required
          />
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex justify-between items-baseline">
            <label for="login-password" class="field-label">Password</label>
            {#if $authInfo.mail}
              <a href={hrefs.forgot()} class="hidden md:inline text-[14px] no-underline">Forgot password?</a>
            {/if}
          </div>
          <Input
            size="lg"
            id="login-password"
            name="password"
            type="password"
            bind:value={password}
            autocomplete="current-password"
            placeholder="••••••••"
            required
          />
        </div>

        <div class="flex md:hidden justify-between items-center min-h-[44px]">
          <label class="flex items-center gap-[10px] text-[14px] text-ink-2 cursor-pointer">
            <Checkbox bind:checked={keepSignedIn} />
            Keep me signed in
          </label>
          {#if $authInfo.mail}
            <a href={hrefs.forgot()} class="text-[14px] no-underline">Forgot password?</a>
          {/if}
        </div>

        <label class="hidden md:flex items-center gap-[10px] text-body text-ink-2 min-h-[44px] cursor-pointer">
          <Checkbox bind:checked={keepSignedIn} />
          Keep me signed in on this device
        </label>
      </div>

      {#if ban}
        <BanNotice {ban} contactEmail={$authInfo.contactEmail} />
      {:else if error}
        <ErrorText>{error}</ErrorText>
      {/if}

      <div class="flex flex-col gap-3 mt-auto md:mt-0">
        <Button type="submit" variant="primary" disabled={loading} class="w-full">
          {#if loading}<Spinner />{/if}Sign in
        </Button>

        {#if showPasskey}
          <Button
            type="button"
            variant="outline"
            disabled={passkeyBusy || loading}
            onclick={() => void passkeySignIn(false)}
            class="w-full"
          >
            <FingerprintPattern size={18} />Sign in with a passkey
          </Button>
        {/if}
        <DiscordSignIn />

        {#if import.meta.env.DEV && !$preview}
          <DevUserSwitch markCurrent={false} />
        {/if}
      </div>

      <p class="text-body text-text-muted text-center">
        New to Dartcade?
        <a href={hrefs.register()} class="font-semibold no-underline">Create an account</a>
      </p>

      <AuthFooter />
    </form>
  </main>
</ScrollPage>
