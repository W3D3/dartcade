<script lang="ts">
  // Joining a lobby by its code: typed, or from a join link or QR code (#/join/K7Q4MD). It shows
  // which lobby the code opens first; someone in another lobby can leave it first. Signed out, a
  // link shows its invite (InviteLink) with sign-in and sign-up that come back here.
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { hrefs } from '$lib/routes'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { untrack } from 'svelte'
  import { push, querystring } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import RefusalNotice from '$lib/components/lobby/RefusalNotice.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import LobbyPreviewCard from '$lib/components/lobby/LobbyPreviewCard.svelte'
  import SwitchLobbyConfirm from '$lib/components/lobby/SwitchLobbyConfirm.svelte'
  import { api } from '$lib/api'
  import type { components } from '$lib/api/schema'
  import InviteLink from '$lib/components/lobby/InviteLink.svelte'
  import { currentUser, signOut } from '$lib/auth'
  import { formatCode, joinPath } from '$lib/lobby/format'
  import { describeConflict, type Refusal } from '$lib/lobby/input'
  import { normalizeCode } from '$shared/lobbyCode'
  import { me } from '$lib/lobby/sockets'
  import { rememberReturn, sessionStore } from '$lib/returnTo'

  let { params = {} }: { params?: { code?: string } } = $props()

  // Filled from the link; typing changes it from there, and another link fills that one in
  const fromLink = (c: string | undefined) => formatCode(normalizeCode(c ?? ''))
  let text = $state(untrack(() => fromLink(params.code)))
  let linkCode = untrack(() => params.code)
  $effect(() => {
    const c = params.code
    if (c === linkCode) return
    linkCode = c
    if (c) text = fromLink(c)
  })
  const code = $derived(normalizeCode(text))
  // Scanned from the host's QR code (and not retyped since): you stand at the host's board
  const viaQr = $derived(new URLSearchParams($querystring ?? '').get('via') === 'qr' && code === normalizeCode(params.code ?? ''))
  let preview = $state<components['schemas']['LobbyPreview'] | null>(null)
  // No open lobby has the code (a 404), or the check itself failed
  let missing = $state(false)
  let failed = $state(false)
  let error = $state('')
  let busy = $state(false)
  let leaveFirst = $state<string | null>(null)
  // Your game is running: finish or end it before joining
  let runningSessionId = $state<string | null>(null)
  const you = $derived($currentUser?.name ?? 'you')

  /** Looks the code up; again from "Try again" after a failed check. */
  function check(c: string) {
    preview = null
    missing = false
    failed = false
    if (c.length !== 6) return
    api
      .GET('/api/lobby-codes/{code}', { params: { path: { code: c } } })
      .then(({ data, response }) => {
        if (code !== c) return
        preview = data ?? null
        if (!data) {
          if (response.status === 404 || response.ok) missing = true
          else failed = true
        }
      })
      .catch(() => {
        if (code === c) failed = true
      })
  }
  $effect(() => {
    check(code)
  })

  async function join() {
    if (!preview) return
    busy = true
    error = ''
    runningSessionId = null
    try {
      const res = await api.POST('/api/lobbies/{id}/join', { params: { path: { id: preview.id } }, body: { code, atHostBoard: viaQr } })
      if (res.data) {
        void push('/lobby')
        return
      }
      const r: Refusal = res.error
      if (r.code === 'in_lobby' && r.lobbyId && r.lobbyId !== preview.id) leaveFirst = r.lobbyId
      else {
        error = describeConflict(r)
        if (r.code === 'active_session' && r.sessionId) runningSessionId = r.sessionId
      }
    } finally {
      busy = false
    }
  }

  /** Signs out; signing in as someone else comes back here with the code. */
  function switchAccount() {
    rememberReturn(sessionStore(), code.length === 6 ? joinPath(code, viaQr).slice(1) : hrefs.join())
    void signOut()
  }

  async function leaveAndJoin() {
    const current = leaveFirst
    leaveFirst = null
    if (!current) return
    await api.POST('/api/lobbies/{id}/leave', { params: { path: { id: current } } })
    await join()
  }
</script>

{#if !$currentUser}
  <InviteLink {code} {viaQr} {preview} missing={missing || code.length !== 6} {failed} onretry={() => check(code)} />
{:else}
  <Layout title="Join lobby">
    <main
      class="flex grow min-h-0 flex-col gap-[22px] box-border w-full max-w-[480px] min-w-0 overflow-y-auto px-5 py-7 md:px-8 xl:px-11 md:py-10"
    >
      <div class="flex flex-col gap-2">
        <h2 class="font-display font-bold text-[34px] leading-none uppercase">Enter the lobby code</h2>
        <p class="text-[15px] leading-[1.45] text-text-muted">The host sees it at the top of their lobby screen.</p>
      </div>
      <div class="flex flex-col gap-2">
        <label for="lobby-code" class="field-label">Lobby code</label>
        <input
          id="lobby-code"
          bind:value={text}
          autocomplete="one-time-code"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="K7Q4-MD"
          maxlength="12"
          class="h-[60px] box-border px-4 bg-surface-2 border-2 rounded-lg text-text font-mono text-[26px] tracking-[0.16em] text-center uppercase
               {missing || failed ? 'border-live' : 'border-accent'}"
        />
        {#if missing}<ErrorText class="text-[13px]">No open lobby with that code. Check it with the host.</ErrorText>{/if}
        {#if failed}
          <span class="text-[13px] text-live-text"
            >Couldn't check the code.
            <button type="button" onclick={() => check(code)} class="border-0 text-live-text underline cursor-pointer">Try again.</button
            ></span
          >
        {/if}
      </div>
      {#if preview}<LobbyPreviewCard
          name={preview.name}
          host={preview.host}
          boardNames={preview.boardNames}
          peopleCount={preview.peopleCount}
        />{:else if code.length === 6 && !missing && !failed}<Skeleton class="h-[72px] rounded-lg" />{/if}
      <p class="text-[13px] text-text-dim">Or point your phone's camera at the QR code on the host's lobby screen.</p>
      <RefusalNotice {error} sessionId={runningSessionId} />
      <Button size="xl" class="mt-auto" disabled={!preview || busy} onclick={() => void join()}
        >{busy ? 'Joining…' : `Join as ${you}`}</Button
      >
      <p class="text-[13px] text-center text-text-muted">
        Not {you}?
        <button type="button" onclick={switchAccount} class="border-0 text-accent font-semibold cursor-pointer">Switch account</button>
      </p>
    </main>
  </Layout>
{/if}

{#if leaveFirst && preview}
  <SwitchLobbyConfirm
    from={$me?.lobby?.name ?? 'your lobby'}
    to={preview.name}
    onconfirm={() => void leaveAndJoin()}
    oncancel={() => (leaveFirst = null)}
  />
{/if}
