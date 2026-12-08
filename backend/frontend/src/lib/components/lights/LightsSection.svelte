<script lang="ts">
  // Settings' Lights section (Settings-Lights board): pick a board, turn its lights on or off,
  // manage its paired WLED devices and the ones the bridge found, and its light profile with the
  // rule editor. Pairing and editing a device open PairWledDialog, which reloads this section on save.
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { onDestroy, onMount } from 'svelte'
  import { querystring } from 'svelte-spa-router'
  import { RotateCcw } from '@lucide/svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import LightsBoardPicker from './LightsBoardPicker.svelte'
  import WledDeviceRow from './WledDeviceRow.svelte'
  import FoundDevices from './FoundDevices.svelte'
  import LightProfileCard from './LightProfileCard.svelte'
  import PairWledDialog from './PairWledDialog.svelte'
  import ImportResultDialog from './ImportResultDialog.svelte'
  import DeleteProfileDialog from './DeleteProfileDialog.svelte'
  import RenameProfileDialog from './RenameProfileDialog.svelte'
  import RuleEditor from './RuleEditor.svelte'
  import { api, type Board, type BoardLights, type FoundWledDevice, type LightRule, type WledDevice } from '$lib/api'
  import { downloadJson } from '$lib/lights/download'
  import { changedRule, DEFAULT_PROFILE, profileFileName, type EffectChange } from '$shared/lights/index.js'
  import { NEW_RULE } from '$lib/lights/rules'
  import { lightsLoadState } from '$lib/lights/view'

  let boards = $state<Board[]>([])
  // The board list has come back; until then, show neither it nor the empty state
  let loaded = $state(false)
  let boardsError = $state<string | null>(null)
  let selectedId = $state<string | null>(null)
  const selected = $derived(boards.find(b => b.id === selectedId) ?? null)
  let deviceCounts = $state<Record<string, number>>({})
  let lights = $state<BoardLights | null>(null)
  let now = $state(new Date())
  // A monotonic token: each loadLights call takes the next one, and only applies its response
  // if it's still the most recent call issued (newer than any later call, for any board) — so a
  // late response from a superseded request (e.g. A → B → A, where the first A request was
  // slow) can never overwrite a fresher one. `pendingReq` separately tracks whether the latest
  // call is still unresolved, so a poll tick can skip while one is already in flight; a board
  // switch always calls loadLights directly, bypassing that check.
  let lightsReq = 0
  let pendingReq: number | null = null
  // The most recent completed loadLights call for the selected board failed (any non-2xx or a
  // network error); a later successful poll clears it.
  let loadFailed = $state(false)
  let seatColorError = $state<string | null>(null)
  let profileError = $state<string | null>(null)
  let effectError = $state<string | null>(null)
  let importResult = $state<{ name: string; imported: number; ignored: string[]; adjusted: string[] } | null>(null)
  let confirmDelete = $state(false)
  let renaming = $state(false)
  /** The rule open in the editor: its place in the profile, null for a new one. */
  let editing = $state<{ index: number | null; rule: LightRule } | null>(null)
  /** The rules were saved a moment ago: the card says so. */
  let saved = $state(false)
  let savedTimer: ReturnType<typeof setTimeout> | null = null
  const panelState = $derived(lightsLoadState(!!lights, loadFailed))

  let deviceError = $state<string | null>(null)
  let testError = $state<string | null>(null)
  /** A test was just sent to the board: says so while it plays. */
  let testPlaying = $state(false)
  let playingTimer: ReturnType<typeof setTimeout> | null = null
  let enabledError = $state<string | null>(null)

  /** Which pair/edit dialog is open, if any. */
  let dialog = $state<{ mode: 'pair'; device: FoundWledDevice } | { mode: 'edit'; device: WledDevice } | null>(null)

  let pollTimer: ReturnType<typeof setInterval> | null = null
  let nowTimer: ReturnType<typeof setInterval> | null = null

  async function loadLights(id: string) {
    const req = ++lightsReq
    pendingReq = req
    const res = await api.GET('/api/boards/{id}/lights', { params: { path: { id } } }).catch(() => null)
    // A newer call has been issued since: this response is stale, no matter the board
    if (req === lightsReq && id === selectedId) {
      if (!res || res.error) {
        loadFailed = true
      } else {
        loadFailed = false
        lights = res.data
        deviceCounts = { ...deviceCounts, [id]: res.data.devices.length }
      }
    }
    // Only clear the pending marker if no newer call has already taken it
    if (pendingReq === req) pendingReq = null
  }

  function startPoll(id: string) {
    void loadLights(id)
    pollTimer = setInterval(() => {
      // Skip this tick while the previous one is still in flight, rather than piling up requests
      if (!document.hidden && pendingReq === null) void loadLights(id)
    }, 3000)
  }
  function stopPoll() {
    if (pollTimer) clearInterval(pollTimer)
    pollTimer = null
  }

  $effect(() => {
    const id = selectedId
    lights = null
    loadFailed = false
    deviceError = null
    testError = null
    enabledError = null
    editing = null
    if (!id) return
    startPoll(id)
    return stopPoll
  })

  async function loadBoards() {
    boardsError = null
    const res = await api.GET('/api/boards').catch(() => null)
    if (!res || res.error) {
      boardsError = "Couldn't load your boards"
      loaded = true
      return
    }
    boards = res.data.boards
    loaded = true
    const fromQuery = new URLSearchParams($querystring).get('board')
    const matched = fromQuery ? boards.find(b => b.id === fromQuery) : undefined
    selectedId = matched?.id ?? (boards.length ? boards[0].id : null)
    for (const b of boards) {
      void api
        .GET('/api/boards/{id}/lights', { params: { path: { id: b.id } } })
        .then(({ data: d }) => {
          if (d) deviceCounts = { ...deviceCounts, [b.id]: d.devices.length }
        })
        .catch(() => {})
    }
  }

  onMount(() => {
    void loadBoards()
    nowTimer = setInterval(() => {
      now = new Date()
    }, 30_000)
  })
  onDestroy(() => {
    stopPoll()
    if (savedTimer) clearTimeout(savedTimer)
    if (playingTimer) clearTimeout(playingTimer)
    if (nowTimer) clearInterval(nowTimer)
  })

  async function setEnabled(enabled: boolean) {
    if (!selectedId || !lights) return
    const id = selectedId
    const prev = lights.enabled
    enabledError = null
    lights = { ...lights, enabled }
    const { error } = await api
      .PUT('/api/boards/{id}/lights', { params: { path: { id } }, body: { enabled } })
      .catch(() => ({ error: true }))
    if (!error) return
    // The board (or its lights) may have moved on while this was in flight; only undo our own change
    const current: BoardLights | null = id === selectedId ? lights : null
    if (current) {
      lights = { ...current, enabled: prev }
      enabledError = 'Could not save that'
    }
  }

  /** Saves the board's seat colours and shows them at once; a failed save puts the old ones back. */
  async function saveSeatColors(seatColors: string[]) {
    if (!selectedId || !lights) return
    const id = selectedId
    const prev = lights.profile.seatColors
    seatColorError = null
    lights = { ...lights, profile: { ...lights.profile, seatColors } }
    const { error } = await api
      .PUT('/api/boards/{id}/lights/seat-colors', { params: { path: { id } }, body: { seatColors } })
      .catch(() => ({ error: true }))
    if (!error) return
    if (id === selectedId) {
      lights = { ...lights, profile: { ...lights.profile, seatColors: prev } }
      seatColorError = 'Could not save the seat colours'
    }
  }

  /** Back to the built-in colours: the server knows them, so show what it answers. */
  async function resetSeatColors() {
    if (!selectedId) return
    const id = selectedId
    seatColorError = null
    const { error } = await api.DELETE('/api/boards/{id}/lights/seat-colors', { params: { path: { id } } }).catch(() => ({ error: true }))
    if (error) seatColorError = 'Could not reset the seat colours'
    else await loadLights(id)
  }

  const noAnswer: { data?: undefined; error: true } = { error: true }

  /** Runs a profile call; on failure shows `fallback` (or the server's own reason, for a bad file), else reloads what the board shows. */
  async function profileCall<T>(call: Promise<{ data?: T; error?: { error: string } }>, fallback: string): Promise<T | null> {
    if (!selectedId) return null
    const id = selectedId
    profileError = null
    const res = await call.catch(() => noAnswer)
    if (res.error) {
      profileError = typeof res.error === 'object' ? res.error.error : fallback
      return null
    }
    await loadLights(id)
    return res.data ?? null
  }

  const boardPath = (id: string) => ({ params: { path: { id } } })

  const selectProfile = (profileId: string) =>
    selectedId &&
    profileCall(api.PUT('/api/boards/{id}/lights/profile', { ...boardPath(selectedId), body: { profileId } }), 'Could not switch profile')

  const duplicateProfile = () =>
    selectedId &&
    profileCall(api.POST('/api/boards/{id}/lights/profiles/duplicate', boardPath(selectedId)), 'Could not duplicate the profile')

  async function importProfile(file: File) {
    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object')
      body = Object.fromEntries(Object.entries(parsed))
    } catch {
      profileError = 'That file is not a Dartcade light profile (it is not JSON).'
      return
    }
    if (!selectedId) return
    const made = await profileCall(
      api.POST('/api/boards/{id}/lights/profiles/import', { ...boardPath(selectedId), body }),
      'Could not import that file',
    )
    if (made) importResult = made
  }

  async function exportProfile() {
    if (!selectedId || !lights) return
    const res = await api.GET('/api/boards/{id}/lights/profile/export', boardPath(selectedId)).catch(() => null)
    if (!res?.data) profileError = 'Could not export the profile'
    else downloadJson(profileFileName(lights.profile.name), res.data)
  }

  async function deleteProfile() {
    confirmDelete = false
    if (!selectedId || !lights || lights.profile.builtIn) return
    await profileCall(
      api.DELETE('/api/boards/{id}/lights/profiles/{profileId}', { params: { path: { id: selectedId, profileId: lights.profile.id } } }),
      'Could not delete the profile',
    )
  }

  /** Switches an effect on or off, showing it at once; a failed save puts the switch back. */
  /** Switches an effect or sets its reset, shown at once; a failed save puts it back. */
  async function changeEffect(index: number, change: EffectChange) {
    if (!selectedId || !lights) return
    const id = selectedId
    const show = (rule: LightRule) => {
      if (lights && id === selectedId)
        lights = { ...lights, profile: { ...lights.profile, rules: lights.profile.rules.map((r, i) => (i === index ? rule : r)) } }
    }
    const prev = lights.profile.rules[index]
    effectError = null
    show(changedRule(prev, change))
    const { error } = await api
      .PUT('/api/boards/{id}/lights/effects/{index}', { params: { path: { id, index } }, body: change })
      .catch(() => ({ error: true }))
    if (!error) return
    show(prev)
    if (id === selectedId) effectError = 'Could not change that effect'
  }

  async function setResetBoard(resetBoard: boolean) {
    if (!selectedId || !lights) return
    const id = selectedId
    enabledError = null
    lights = { ...lights, resetBoard }
    const { error } = await api
      .PUT('/api/boards/{id}/lights', { params: { path: { id } }, body: { resetBoard } })
      .catch(() => ({ error: true }))
    if (!error) return
    const current: BoardLights | null = id === selectedId ? lights : null
    if (current) {
      lights = { ...current, resetBoard: !resetBoard }
      enabledError = 'Could not save that'
    }
  }

  function setSeatColor(seat: number, hex: string) {
    if (lights) return saveSeatColors(lights.profile.seatColors.map((c, i) => (i === seat ? hex : c)))
  }

  async function rescan() {
    if (!selectedId) return
    deviceError = null
    const { error } = await api
      .POST('/api/boards/{id}/lights/scan', { params: { path: { id: selectedId } } })
      .catch(() => ({ error: true }))
    if (error) deviceError = "Couldn't ask the bridge to scan"
    else await loadLights(selectedId)
  }

  /** Resolves to whether the bridge accepted the request; the probe result itself arrives via polling. */
  async function probe(host: string): Promise<boolean> {
    if (!selectedId || !host) return false
    deviceError = null
    const { error } = await api
      .POST('/api/boards/{id}/lights/probe', { params: { path: { id: selectedId } }, body: { host } })
      .catch(() => ({ error: true }))
    if (error) {
      deviceError = "Couldn't ask the bridge to probe that address"
      return false
    }
    await loadLights(selectedId)
    return true
  }

  async function blink(device: WledDevice) {
    if (!selectedId) return
    deviceError = null
    const { error } = await api
      .POST('/api/boards/{id}/lights/blink', { params: { path: { id: selectedId } }, body: { deviceId: device.id } })
      .catch(() => ({ error: true }))
    if (error) deviceError = "Couldn't blink that device"
  }

  async function remove(device: WledDevice) {
    if (!selectedId) return
    deviceError = null
    const { error } = await api
      .DELETE('/api/boards/{id}/lights/devices/{deviceId}', { params: { path: { id: selectedId, deviceId: device.id } } })
      .catch(() => ({ error: true }))
    if (error) deviceError = 'Could not remove that device'
    else await loadLights(selectedId)
  }

  /** Plays a saved rule by its place, or a rule as the editor has it. */
  async function test(rule: number | LightRule) {
    if (!selectedId || !lights) return
    testError = null
    testPlaying = false
    const body = typeof rule === 'number' ? { rule } : { draft: rule }
    const shown = typeof rule === 'number' ? lights.profile.rules[rule] : rule
    const res = await api.POST('/api/boards/{id}/lights/test', { params: { path: { id: selectedId } }, body }).catch(() => null)
    if (!res || res.error) {
      const status = res?.response.status
      testError =
        status === 409
          ? 'Lights are off'
          : status === 503
            ? 'The bridge is offline'
            : status === 429
              ? 'Slow down: too many tests in a minute'
              : 'Could not play that rule'
      return
    }
    testPlaying = true
    if (playingTimer) clearTimeout(playingTimer)
    // A scene is held 3 s for a test, a flash for its own hold time
    playingTimer = setTimeout(() => (testPlaying = false), shown.type === 'flash' ? (shown.holdMs ?? 3000) : 3000)
  }

  /** Saves the rules of the player's profile in use, showing them at once; a failed save puts the old ones back and says
   *  why. Resolves to the problem, or null once saved. */
  async function saveRules(rules: LightRule[]): Promise<string | null> {
    if (!selectedId || !lights || lights.profile.builtIn) return 'The built-in profile cannot be changed'
    const id = selectedId
    const profileId = lights.profile.id
    const prev = lights.profile.rules
    const show = (r: LightRule[]) => {
      if (lights && id === selectedId && lights.profile.id === profileId) lights = { ...lights, profile: { ...lights.profile, rules: r } }
    }
    show(rules)
    const res = await api
      .PUT('/api/boards/{id}/lights/profiles/{profileId}', { params: { path: { id, profileId } }, body: { rules } })
      .catch(() => noAnswer)
    if (res.error) {
      show(prev)
      return typeof res.error === 'object' ? res.error.error : 'Could not save the rules'
    }
    saved = true
    if (savedTimer) clearTimeout(savedTimer)
    savedTimer = setTimeout(() => (saved = false), 2500)
    await loadLights(id)
    return null
  }

  async function saveRule(rule: LightRule): Promise<string | null> {
    if (!lights || !editing) return null
    const { index } = editing
    const rules = index === null ? [...lights.profile.rules, rule] : lights.profile.rules.map((r, i) => (i === index ? rule : r))
    const problem = await saveRules(rules)
    if (!problem) editing = null
    return problem
  }

  async function deleteRule() {
    if (!lights || editing?.index == null) return
    const { index } = editing
    const problem = await saveRules(lights.profile.rules.filter((_, i) => i !== index))
    if (problem) profileError = problem
    else editing = null
  }

  async function moveRule(from: number, to: number): Promise<boolean> {
    if (!lights) return false
    const rules = lights.profile.rules.filter((_, i) => i !== from)
    rules.splice(to, 0, lights.profile.rules[from])
    const problem = await saveRules(rules)
    if (problem) profileError = problem
    return !problem
  }

  async function resetRules() {
    profileError = await saveRules(DEFAULT_PROFILE.rules)
  }

  async function renameProfile(name: string): Promise<string | null> {
    if (!selectedId || !lights || lights.profile.builtIn) return null
    const id = selectedId
    const res = await api
      .PUT('/api/boards/{id}/lights/profiles/{profileId}', { params: { path: { id, profileId: lights.profile.id } }, body: { name } })
      .catch(() => noAnswer)
    if (res.error)
      return 'response' in res && res.response.status === 409 ? 'You already have a profile with that name' : 'Could not rename the profile'
    await loadLights(id)
    return null
  }
</script>

{#if selected}
  <div class="flex flex-col gap-[18px]">
    <div class="flex flex-col md:flex-row md:flex-wrap md:items-center gap-4">
      <LightsBoardPicker {boards} {selectedId} {deviceCounts} onselect={(id: string) => (selectedId = id)} />
      {#if lights}
        <div class="flex flex-col gap-1 md:items-end md:ml-auto">
          <div class="w-full md:w-auto flex items-center gap-3 px-[10px] py-2 pl-[14px] rounded-lg card [&>div]:flex-1">
            <SettingSwitch
              id="lights-enabled"
              label="Lights on {selected.name}"
              sub="Off keeps devices and rules"
              checked={lights.enabled}
              onchange={(checked: boolean) => void setEnabled(checked)}
            />
          </div>
          <div class="w-full md:w-auto flex items-center gap-3 px-[10px] py-2 pl-[14px] rounded-lg card [&>div]:flex-1">
            <SettingSwitch
              id="lights-reset"
              label="Reset the board after lights"
              sub="Board Manager sees the empty board again once an effect settles"
              checked={lights.resetBoard}
              onchange={(checked: boolean) => void setResetBoard(checked)}
            />
          </div>
          {#if enabledError}<ErrorText>{enabledError}</ErrorText>{/if}
        </div>
      {/if}
    </div>

    {#if lights?.bridgeOutdated}
      <p class="text-[13px] text-warn">Update your bridge to use lights.</p>
    {:else if lights && !lights.bridgeOnline}
      <p class="text-[13px] text-live-text">The bridge is offline.</p>
    {/if}

    {#if panelState === 'error'}
      <div class="flex items-center gap-3">
        <ErrorText>Couldn't load this board's lights.</ErrorText>
        <Button variant="outline" size="sm" onclick={() => selectedId && void loadLights(selectedId)}>Retry</Button>
      </div>
    {:else if lights}
      {@const canAct = lights.bridgeOnline && !lights.bridgeOutdated}
      {@const canTest = canAct && lights.enabled}
      <div class="grid grid-cols-1 xl:grid-cols-[1fr_1.08fr] gap-[18px] items-start">
        <section aria-label="WLED devices · {lights.devices.length}" class="box-border p-4 md:p-[22px] card flex flex-col gap-[14px]">
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-[17px] font-semibold">WLED devices · {lights.devices.length}</h2>
            <Button variant="outline" size="sm" disabled={!canAct} onclick={() => void rescan()}>
              <RotateCcw size={14} />Rescan
            </Button>
          </div>
          {#if deviceError}<ErrorText>{deviceError}</ErrorText>{/if}
          <ul class="flex flex-col gap-2">
            {#each lights.devices as device (device.id)}
              <WledDeviceRow
                {device}
                {now}
                disabled={!canAct}
                onblink={() => void blink(device)}
                onedit={() => {
                  dialog = { mode: 'edit', device }
                }}
                onremove={() => remove(device)}
              />
            {:else}
              <li class="text-[13px] text-text-dim">No devices paired yet.</li>
            {/each}
          </ul>
          <FoundDevices
            found={lights.found}
            lastScanAt={lights.lastScanAt}
            scanError={lights.scanError}
            probe={lights.probe}
            disabled={!canAct}
            {now}
            onpair={(device: FoundWledDevice) => {
              dialog = { mode: 'pair', device }
            }}
            onprobe={(host: string) => probe(host)}
          />
        </section>

        <div class="flex flex-col gap-3">
          {#if testError}<ErrorText>{testError}</ErrorText>{/if}
          {#if testPlaying && !editing}<p role="status" class="text-small font-semibold text-accent">▶ Playing on the board now</p>{/if}
          {#if seatColorError}<ErrorText>{seatColorError}</ErrorText>{/if}
          {#if profileError}<ErrorText>{profileError}</ErrorText>{/if}
          {#if effectError}<ErrorText>{effectError}</ErrorText>{/if}
          <LightProfileCard
            profile={lights.profile}
            profiles={lights.profiles}
            {canTest}
            ontest={(rule: number) => void test(rule)}
            {saved}
            onrename={() => (renaming = true)}
            onreset={() => void resetRules()}
            onedit={(index: number) => lights && (editing = { index, rule: lights.profile.rules[index] })}
            onadd={() => (editing = { index: null, rule: NEW_RULE })}
            onmove={moveRule}
            onseatcolor={(seat: number, hex: string) => void setSeatColor(seat, hex)}
            onresetseatcolors={() => void resetSeatColors()}
            onenabled={(index: number, enabled: boolean) => void changeEffect(index, { enabled })}
            onresetafter={(index: number, resetAfterMs: number | null) => void changeEffect(index, { resetAfterMs })}
            onselect={(profileId: string) => void selectProfile(profileId)}
            onduplicate={() => void duplicateProfile()}
            onimport={(file: File) => void importProfile(file)}
            onexport={() => void exportProfile()}
            ondelete={() => (confirmDelete = true)}
          />
        </div>
      </div>
    {:else}
      <LoadingBlock label="Loading the lights">
        {#snippet skeleton()}
          <div class="grid grid-cols-1 xl:grid-cols-[1fr_1.08fr] gap-[18px] items-start">
            <Skeleton class="h-56 rounded-card" />
            <Skeleton class="h-96 rounded-card" />
          </div>
        {/snippet}
      </LoadingBlock>
    {/if}
  </div>
  {#if importResult}
    <ImportResultDialog result={importResult} onclose={() => (importResult = null)} />
  {/if}
  {#if confirmDelete && lights}
    <DeleteProfileDialog name={lights.profile.name} onconfirm={() => void deleteProfile()} onclose={() => (confirmDelete = false)} />
  {/if}
  {#if renaming && lights}
    <RenameProfileDialog name={lights.profile.name} onsave={renameProfile} onclose={() => (renaming = false)} />
  {/if}
  {#if editing && lights}
    <RuleEditor
      rule={editing.rule}
      profileName={lights.profile.name}
      position={(editing.index ?? lights.profile.rules.length) + 1}
      count={lights.profile.rules.length + (editing.index === null ? 1 : 0)}
      devices={lights.devices}
      seatColors={lights.profile.seatColors}
      canTest={lights.bridgeOnline && !lights.bridgeOutdated && lights.enabled}
      {testError}
      {testPlaying}
      ontest={(rule: LightRule) => void test(rule)}
      onsave={saveRule}
      ondelete={editing.index === null ? undefined : () => void deleteRule()}
      onclose={() => (editing = null)}
    />
  {/if}
  {#if dialog && selectedId}
    {@const id = selectedId}
    <PairWledDialog
      boardId={id}
      {boards}
      found={lights?.found ?? []}
      device={dialog.mode === 'edit' ? dialog.device : undefined}
      mac={dialog.mode === 'pair' ? dialog.device.mac : undefined}
      onclose={() => {
        dialog = null
      }}
      onsaved={() => void loadLights(id)}
    />
  {/if}
{:else if boardsError}
  <div class="flex items-center gap-3">
    <ErrorText>{boardsError}</ErrorText>
    <Button variant="outline" size="sm" onclick={() => void loadBoards()}>Retry</Button>
  </div>
{:else if loaded}
  <p class="text-[14px] text-text-muted">Pair a board first, in the Boards section, to set up its lights.</p>
{/if}
