<!-- Admin Seasons page (`#/admin/seasons`): the current season, every season with its status and
     players, scheduling a new one (with its rewards track's preview), changing one, starting the next
     now and deleting a scheduled one. Rules $shared/seasons; calls lib/admin/seasons.ts. -->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import DateTimeField from '$lib/components/tournaments/DateTimeField.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Chip } from '$lib/components/ui/chip/index.js'
  import { currentUser } from '$lib/auth'
  import { seasonsTrail } from '$lib/admin/breadcrumbs'
  import { seasonTrack } from '$lib/progress/track'
  import { seasonView } from '$lib/progress/season'
  import { isTrack } from '$shared/progression.js'
  import { SEASON_NAME_MAX } from '$shared/seasons'
  import {
    deleteSeason,
    formOf,
    formProblem,
    loadSeasons,
    newForm,
    saveSeason,
    startSeasonNow,
    type AdminSeason,
    type AdminSeasons,
    type SeasonForm,
  } from '$lib/admin/seasons'

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  let data = $state<AdminSeasons | null>(null)
  let editing = $state<AdminSeason | null>(null)
  let form = $state<SeasonForm | null>(null)
  let error = $state('')
  let saving = $state(false)
  let confirm = $state<{ kind: 'start' | 'delete'; season: AdminSeason } | null>(null)

  async function reload() {
    const d = await loadSeasons()
    if (d) data = d
    else error = 'Could not load the seasons.'
  }
  void reload()

  const now = () => new Date()
  const current = $derived(data?.seasons.find(s => s.status === 'current') ?? null)
  const nextScheduled = $derived(data?.seasons.filter(s => s.status === 'scheduled').at(-1) ?? null)
  const lastId = $derived(data?.seasons[0]?.id ?? null)
  const problem = $derived(data && form ? formProblem(form, editing, data.seasons, now()) : null)
  const started = $derived(editing !== null && editing.status !== 'scheduled')
  const preview = $derived(form && isTrack(form.track) ? seasonTrack(form.track) : null)

  function open(season: AdminSeason | null) {
    if (!data) return
    error = ''
    editing = season
    form = season ? formOf(season) : newForm(data.seasons, data.tracks, now())
  }

  async function save() {
    if (!form) return
    saving = true
    const refused = await saveSeason(editing?.id ?? null, form)
    saving = false
    if (refused) error = refused
    else {
      form = null
      editing = null
      await reload()
    }
  }

  async function act() {
    if (!confirm) return
    const { kind, season } = confirm
    confirm = null
    const refused = kind === 'start' ? await startSeasonNow(season.id) : await deleteSeason(season.id)
    error = refused ?? ''
    await reload()
  }

  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const STATUS = { current: 'Current', scheduled: 'Scheduled', past: 'Past' } as const
</script>

<Layout title="Seasons">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader
        trail={seasonsTrail()}
        title="Seasons"
        sub={current
          ? `${seasonView(current, now()).line}. XP, levels and the rewards track count per season.`
          : 'XP, levels and the rewards track count per season.'}
      >
        {#snippet actions()}
          <Button onclick={() => open(null)} disabled={!data}>New season</Button>
        {/snippet}
      </PageHeader>

      {#if data}
        <section class="card p-4 md:p-5 flex flex-col gap-3" aria-labelledby="seasons-title">
          <h2 id="seasons-title" class="text-body-lg font-semibold">Every season</h2>
          <ul class="flex flex-col divide-y divide-line">
            {#each data.seasons as s (s.id)}
              <li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" aria-label="Season {s.id}: {s.name}">
                <span class="type-cta">Season {s.id}</span>
                <span class="text-label font-semibold">{s.name}</span>
                <Chip selected={s.status === 'current'}>{STATUS[s.status]}</Chip>
                <span class="text-small text-text-muted">{day(s.startsAt)} to {day(s.endsAt)} · {s.track}</span>
                <span class="text-small text-text-muted tabular-nums">{s.players} {s.players === 1 ? 'player' : 'players'}</span>
                <span class="ml-auto flex flex-wrap gap-2">
                  {#if s.status !== 'past'}<Button variant="outline" size="sm" onclick={() => open(s)}>Edit</Button>{/if}
                  {#if s.id === nextScheduled?.id}
                    <Button variant="outline" size="sm" onclick={() => (confirm = { kind: 'start', season: s })}>Start now</Button>
                  {/if}
                  {#if s.status === 'scheduled' && s.id === lastId}
                    <Button variant="outline" size="sm" onclick={() => (confirm = { kind: 'delete', season: s })}>Delete</Button>
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        </section>

        {#if form}
          <section class="card p-4 md:p-5 flex flex-col gap-4" aria-labelledby="season-form-title">
            <h2 id="season-form-title" class="text-body-lg font-semibold">
              {editing ? `Season ${editing.id}: ${editing.name}` : `New season ${(lastId ?? 0) + 1}`}
            </h2>
            <div class="grid gap-4 md:grid-cols-2">
              <div class="flex flex-col gap-[6px]">
                <label for="season-name" class="text-caption font-semibold text-text-muted">Name</label>
                <input
                  id="season-name"
                  bind:value={form.name}
                  maxlength={SEASON_NAME_MAX}
                  class="h-10 px-3 rounded-sm border border-line-3 bg-bg text-label"
                />
              </div>
              <div class="flex flex-col gap-[6px]">
                <label for="season-track" class="text-caption font-semibold text-text-muted">Rewards track</label>
                <select
                  id="season-track"
                  bind:value={form.track}
                  disabled={started}
                  class="h-10 px-3 rounded-sm border border-line-3 bg-bg text-label"
                >
                  {#each data.tracks as t (t)}<option value={t}>{t}</option>{/each}
                </select>
              </div>
              <div class="flex flex-col gap-[6px]">
                <span class="text-caption font-semibold text-text-muted">Starts</span>
                {#if started}
                  <span class="text-label">{day(editing?.startsAt ?? '')}, started</span>
                {:else}
                  <DateTimeField label="Starts" value={form.startsAt} onchange={(v: string) => form && (form.startsAt = v)} />
                {/if}
              </div>
              <div class="flex flex-col gap-[6px]">
                <span class="text-caption font-semibold text-text-muted">Planned end</span>
                <DateTimeField label="Planned end" value={form.endsAt} onchange={(v: string) => form && (form.endsAt = v)} />
              </div>
            </div>
            <p class="text-small text-text-dim">
              Times are in your time zone. A season runs until the next one starts; its planned end is what players see. When a season
              starts, everyone's level, XP and rewards track start over (rewards they unlocked stay theirs), so turn
              progression.seasons.enabled on for everyone first.
            </p>
            {#if preview}
              <div class="flex flex-col gap-2" aria-label="Track preview">
                <span class="text-caption font-semibold text-text-muted">The track: {preview.top} levels</span>
                <ol class="grid grid-cols-2 gap-1 sm:grid-cols-5 text-small">
                  {#each preview.levels.filter(l => l.level === 1 || l.level % 5 === 0) as l (l.level)}
                    <li class="rounded-sm border border-line-2 px-2 py-1">
                      <span class="font-semibold tabular-nums">{l.level}</span>
                      {l.label}
                    </li>
                  {/each}
                </ol>
              </div>
            {/if}
            {#if problem}<ErrorText>{problem}</ErrorText>{/if}
            {#if error}<ErrorText>{error}</ErrorText>{/if}
            <div class="flex flex-wrap gap-2">
              <Button onclick={() => void save()} disabled={!!problem || saving}>{editing ? 'Save changes' : 'Schedule season'}</Button>
              <Button variant="outline" onclick={() => ((form = null), (editing = null))}>Cancel</Button>
            </div>
          </section>
        {:else if error}
          <ErrorText>{error}</ErrorText>
        {/if}
      {:else if error}
        <ErrorText>{error}</ErrorText>
      {/if}
    </PageMain>
    {#if confirm}
      <ConfirmModal
        title={confirm.kind === 'start' ? `Start Season ${confirm.season.id} now?` : `Delete Season ${confirm.season.id}?`}
        body={confirm.kind === 'start'
          ? `${current ? `Season ${current.id} ends now. ` : ''}Everyone's level and XP start over in ${confirm.season.name}; rewards they unlocked stay theirs.`
          : 'It hasn’t started, so nobody has played it.'}
        confirmLabel={confirm.kind === 'start' ? 'Start now' : 'Delete season'}
        danger
        onconfirm={() => void act()}
        oncancel={() => (confirm = null)}
      />
    {/if}
  {/if}
</Layout>
