<!-- Admin Maintenance notice page (`#/admin/maintenance`): post, edit or clear the one notice every
     user sees over the app, with a live preview of the banner. -->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import DateTimeField from '$lib/components/tournaments/DateTimeField.svelte'
  import MaintenanceBar from '$lib/components/maintenance/MaintenanceBar.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Chip } from '$lib/components/ui/chip/index.js'
  import { currentUser } from '$lib/auth'
  import { maintenanceTrail } from '$lib/admin/breadcrumbs'
  import { joinedDate } from '$lib/admin/users'
  import { bannerState, clock, maintenanceNotice } from '$lib/maintenance'
  import { MAINTENANCE_MAX, noticeShown } from '$shared/maintenance'
  import {
    clearMaintenance,
    formOf,
    formProblem,
    loadMaintenance,
    previewOf,
    saveMaintenance,
    type AdminMaintenance,
    type NoticeForm,
  } from '$lib/admin/maintenance'

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  let current = $state<AdminMaintenance | null>(null)
  let form = $state<NoticeForm>(formOf(undefined))
  let error = $state('')
  let saving = $state(false)
  let confirmClear = $state(false)

  function show(data: AdminMaintenance) {
    current = data
    form = formOf(data.notice)
  }
  void loadMaintenance().then(d => (d ? show(d) : (error = 'Could not load the notice.')))

  const problem = $derived(formProblem(form, new Date($clock)))
  const preview = $derived(bannerState(previewOf(form), $clock))
  const length = $derived(Array.from(form.message.trim()).length)

  async function save() {
    saving = true
    const res = await saveMaintenance(form)
    saving = false
    if (typeof res === 'string') error = res
    else {
      error = ''
      show(res)
      // This tab's own banner follows at once (the push reaches it too, when its socket is up)
      maintenanceNotice.set(res.notice ?? null)
    }
  }

  async function clear() {
    confirmClear = false
    if (!(await clearMaintenance())) {
      error = 'Could not clear the notice.'
      return
    }
    error = ''
    show({})
    maintenanceNotice.set(null)
  }
</script>

<Layout title="Maintenance">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader
        trail={maintenanceTrail()}
        title="Maintenance notice"
        sub="One notice over every page for everyone, signed in or not, from when you save it until you clear it or its end has passed."
      />
      {#if current}
        <section class="card p-4 md:p-5 flex flex-col gap-2" aria-labelledby="current-title">
          <h2 id="current-title" class="text-body-lg font-semibold">Now</h2>
          {#if current.notice}
            {@const shown = noticeShown(current.notice, new Date($clock))}
            <p class="text-label">{shown ? 'Shown to everyone.' : 'Its end has passed: nobody sees it any more.'}</p>
            <p class="text-small text-text-muted">
              Saved {joinedDate(current.notice.updatedAt)}{#if current.updatedBy}<span> by {current.updatedBy.name}</span>{/if}
            </p>
          {:else}
            <p class="text-label text-text-muted">No notice is up.</p>
          {/if}
        </section>

        <section class="card p-4 md:p-5 flex flex-col gap-4" aria-labelledby="edit-title">
          <h2 id="edit-title" class="text-body-lg font-semibold">{current.notice ? 'Edit the notice' : 'Post a notice'}</h2>
          <div class="flex flex-col gap-[6px]">
            <label for="maintenance-message" class="text-caption font-semibold text-text-muted">Message</label>
            <textarea
              id="maintenance-message"
              bind:value={form.message}
              rows="3"
              maxlength={MAINTENANCE_MAX}
              aria-describedby="maintenance-count"
              class="p-3 rounded-sm border border-line-3 bg-bg text-label resize-y"></textarea>
            <span id="maintenance-count" class="text-caption text-text-dim tabular-nums"
              >{length} / {MAINTENANCE_MAX}, shown as written</span
            >
          </div>
          <div class="flex flex-col gap-[6px]">
            <span class="text-caption font-semibold text-text-muted" id="tone-label">Tone</span>
            <div class="flex gap-2" role="group" aria-labelledby="tone-label">
              <Chip selected={form.tone === 'warning'} onclick={() => (form.tone = 'warning')}>Warning</Chip>
              <Chip selected={form.tone === 'info'} onclick={() => (form.tone = 'info')}>Info</Chip>
            </div>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <div class="flex flex-col gap-[6px]">
              <span class="text-caption font-semibold text-text-muted">Starts (optional)</span>
              <DateTimeField label="Starts" value={form.startsAt} onchange={(v: string) => (form.startsAt = v)} />
            </div>
            <div class="flex flex-col gap-[6px]">
              <span class="text-caption font-semibold text-text-muted">Ends (optional)</span>
              <DateTimeField label="Ends" value={form.endsAt} onchange={(v: string) => (form.endsAt = v)} />
            </div>
          </div>
          <p class="text-small text-text-dim">
            Times are in your time zone; everyone sees them in theirs. With a start the banner counts down to it, and can't be dismissed in
            its last 15 minutes. After the end nobody sees it.
          </p>

          <div class="flex flex-col gap-[6px]">
            <span class="text-caption font-semibold text-text-muted">Preview</span>
            {#if preview}
              <div class="rounded-sm overflow-hidden border border-line"><MaintenanceBar state={preview} ondismiss={() => {}} /></div>
            {/if}
          </div>

          {#if problem && form.message.trim()}<ErrorText>{problem}</ErrorText>{/if}
          {#if error}<ErrorText>{error}</ErrorText>{/if}
          <div class="flex flex-wrap gap-2">
            <Button onclick={() => void save()} disabled={!!problem || saving}>{current.notice ? 'Save changes' : 'Post notice'}</Button>
            {#if current.notice}
              <Button variant="outline" onclick={() => (confirmClear = true)}>Clear notice</Button>
            {/if}
          </div>
        </section>
      {:else if error}
        <ErrorText>{error}</ErrorText>
      {/if}
    </PageMain>
    {#if confirmClear}
      <ConfirmModal
        title="Clear the notice?"
        body="Everyone stops seeing it at once."
        confirmLabel="Clear notice"
        danger
        onconfirm={() => void clear()}
        oncancel={() => (confirmClear = false)}
      />
    {/if}
  {/if}
</Layout>
