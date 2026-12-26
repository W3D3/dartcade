<!-- Admin user management (`#/admin/users`): how many accounts there are and how the number grew, search accounts, set their role (admin, moderator, none), give them XP, ban and unban them. -->
<script lang="ts">
  import { debounced, SEARCH_DEBOUNCE_MS } from '$lib/utils'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import { untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { push } from 'svelte-spa-router'
  import { createColumnHelper, renderSnippet, type SortingState, type ColumnVisibilityState } from '@tanstack/svelte-table'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import { deviceStore } from '$lib/storage'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import RankedRatingModal from '$lib/components/admin/RankedRatingModal.svelte'
  import GrantXpModal from '$lib/components/admin/GrantXpModal.svelte'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import { reloadProgress } from '$lib/progress/store'
  import UserActivity from '$lib/components/admin/UserActivity.svelte'
  import UserStats from '$lib/components/admin/UserStats.svelte'
  import AdminUserCell from '$lib/components/admin/AdminUserCell.svelte'
  import UserAuditModal from '$lib/components/admin/UserAuditModal.svelte'
  import BanUserModal from '$lib/components/admin/BanUserModal.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import { fmtAvg } from '$lib/playerStats'
  import { usersTrail } from '$lib/admin/breadcrumbs'
  import { Button } from '$lib/components/ui/button/index.js'
  import { DataTable, ColumnToggle, type Features } from '$lib/components/ui/data-table/index.js'
  import { currentUser } from '$lib/auth'
  import { viewAs } from '$lib/admin/impersonate'
  import type { BanCategory } from '$shared/bans.js'
  import {
    createUserSearch,
    joinedDate,
    lastLoginText,
    compareLastLogin,
    bridgesText,
    loadColumnVisibility,
    saveColumnVisibility,
    roleChange,
    matchesFilter,
    USER_FILTERS,
    type UserFilter,
    setUserRole,
    setVerified,
    setSupporter,
    banUser,
    unbanUser,
    type AdminUser,
    type RankedMode,
    type Role,
  } from '$lib/admin/users'

  // Not an admin: nothing to see here (signed-out users are sent to the login page by App)
  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  let auditUser = $state<AdminUser | null>(null)
  let q = $state('')
  let users = $state<AdminUser[]>([])
  let loading = $state(false)
  let listError = $state('')

  // Guards against a stale response winning a race: a quick retype can leave an older search
  // in flight after a newer one starts, so only the latest search's result is ever applied.
  const userSearch = createUserSearch(result => {
    loading = false
    if (result) {
      users = result
      listError = ''
    } else {
      listError = "Couldn't load the accounts."
    }
  })
  function runSearch(query: string): void {
    loading = true
    userSearch.search(query)
  }

  const searchLater = debounced(() => runSearch(q), SEARCH_DEBOUNCE_MS)
  function onSearchInput(value: string): void {
    q = value
    searchLater.call()
  }

  $effect(() => {
    if ($currentUser?.isAdmin) untrack(() => runSearch(''))
  })

  // The row asking to confirm a promote/demote or verify/unverify, and the one mid-request
  let confirmAction = $state<
    { kind: 'role'; user: AdminUser; role: Role } | { kind: 'verified'; user: AdminUser } | { kind: 'unban'; user: AdminUser } | null
  >(null)
  let busyId = $state<string | null>(null)
  let xpUser = $state<AdminUser | null>(null)
  let supporterUser = $state<AdminUser | null>(null)
  async function confirmSupporter(note: string): Promise<void> {
    const user = supporterUser
    if (!user) return
    supporterUser = null
    busyId = user.id
    const result = await setSupporter(user.id, !user.supporter, note)
    busyId = null
    if ('error' in result) {
      rowError = { id: user.id, text: result.error }
      return
    }
    users = users.map(u => (u.id === user.id ? result.user : u))
    activityReload++
  }
  let ratingChange = $state<{ user: AdminUser; mode: RankedMode; kind: 'set' | 'reset'; rating: number } | null>(null)
  let rowError = $state<{ id: string; text: string } | null>(null)

  // Another admin can't be viewed as (the server refuses), and nor can yourself
  const canViewAs = (user: AdminUser): boolean => user.role !== 'admin' && user.id !== $currentUser?.id

  async function pickViewAs(user: AdminUser): Promise<void> {
    rowError = null
    busyId = user.id
    const result = await viewAs(user.id)
    busyId = null
    if (result) rowError = { id: user.id, text: result.error }
  }

  function askRole(user: AdminUser, role: Role): void {
    rowError = null
    confirmAction = { kind: 'role', user, role }
  }

  function askVerified(user: AdminUser): void {
    rowError = null
    confirmAction = { kind: 'verified', user }
  }

  async function confirmPick(): Promise<void> {
    const action = confirmAction
    if (!action) return
    confirmAction = null
    const { user } = action
    busyId = user.id
    const result =
      action.kind === 'role'
        ? await setUserRole(user.id, action.role)
        : action.kind === 'unban'
          ? await unbanUser(user.id)
          : await setVerified(user.id, !user.emailVerified)
    busyId = null
    if ('error' in result) {
      rowError = { id: user.id, text: result.error }
      return
    }
    users = users.map(u => (u.id === user.id ? result.user : u))
    // Demoting yourself: the guard above only redirects once $currentUser reflects it
    if (action.kind === 'role' && user.id === $currentUser?.id) await currentUser.refresh()
  }

  // The account the ban dialog is open for, and the server's refusal to show in it
  let banning = $state<AdminUser | null>(null)
  let banError = $state('')

  function askBan(user: AdminUser): void {
    rowError = null
    banError = ''
    banning = user
  }

  async function confirmBan(ban: { category: BanCategory; note: string | null; until: string | null }): Promise<void> {
    const user = banning
    if (!user) return
    busyId = user.id
    const result = await banUser(user.id, ban)
    busyId = null
    if ('error' in result) {
      banError = result.error
      return
    }
    banning = null
    users = users.map(u => (u.id === user.id ? result.user : u))
  }

  // Newest first by default; the columns menu can hide any of these but user
  const COLUMN_TOGGLES = [
    { id: 'joined', label: 'Joined' },
    { id: 'lastLogin', label: 'Last login' },
    { id: 'bridges', label: 'Bridges' },
    { id: 'email', label: 'Email' },
    { id: 'average', label: 'Average' },
    { id: 'country', label: 'Country' },
  ]

  let filter = $state<UserFilter>('all')
  const shown = $derived(users.filter(u => matchesFilter(u, filter)))

  let sorting = $state<SortingState>([{ id: 'joined', desc: true }])
  const storage = deviceStore()
  // Average and country show in the name cell, so their sortable columns start hidden; a stored choice wins
  let columnVisibility = $state<ColumnVisibilityState>({ average: false, country: false, ...loadColumnVisibility(storage) })
  $effect(() => saveColumnVisibility(storage, columnVisibility))

  // Rows opened for their activity; the detail loads when a row opens and is dropped when it closes
  // Bumped after giving XP: the open rows remount and fetch their numbers again
  let activityReload = $state(0)
  const expanded = new SvelteSet<string>()
  function toggleRow(id: string): void {
    if (!expanded.delete(id)) expanded.add(id)
  }

  const helper = createColumnHelper<Features, AdminUser>()
  const columns = helper.columns([
    helper.accessor('name', {
      id: 'user',
      header: 'User',
      enableHiding: false,
      cell: info => renderSnippet(userCell, info.row.original),
    }),
    helper.accessor('email', { header: 'Email' }),
    // No average sorts below every average, either way round
    helper.accessor(row => row.average ?? -1, {
      id: 'average',
      header: 'Average',
      cell: info => fmtAvg(info.row.original.average),
    }),
    helper.accessor(row => row.country ?? '', {
      id: 'country',
      header: 'Country',
      cell: info => info.row.original.country ?? '—',
    }),
    helper.accessor('createdAt', {
      id: 'joined',
      header: 'Joined',
      cell: info => joinedDate(info.getValue()),
    }),
    helper.accessor('lastLoginAt', {
      id: 'lastLogin',
      header: 'Last login',
      sortFn: (rowA, rowB) => compareLastLogin(rowA.original.lastLoginAt, rowB.original.lastLoginAt),
      cell: info => lastLoginText(info.getValue()),
    }),
    helper.accessor(row => row.bridges.connected, {
      id: 'bridges',
      header: 'Bridges',
      cell: info => bridgesText(info.row.original.bridges),
    }),
  ])
</script>

{#snippet userCell(user: AdminUser)}
  <AdminUserCell {user} expanded={expanded.has(user.id)} ontoggle={() => toggleRow(user.id)} />
{/snippet}

{#snippet narrowRow(user: AdminUser)}
  <div class="flex flex-col gap-1 p-3">
    <AdminUserCell {user} expanded={expanded.has(user.id)} ontoggle={() => toggleRow(user.id)} />
    <span class="truncate pl-9 text-small text-text-muted">{user.email}</span>
    <span class="pl-9 text-small text-text-muted"
      >Joined {joinedDate(user.createdAt)} · Last login {lastLoginText(user.lastLoginAt)} · Bridges {bridgesText(user.bridges)}</span
    >
  </div>
{/snippet}

{#snippet rowDetail(user: AdminUser)}
  <div class="sticky left-0 box-border w-[min(960px,calc(100vw-2rem))] px-4 pt-4">{@render actionsCell(user)}</div>
  {#key activityReload}
    <UserActivity
      {user}
      busy={busyId === user.id}
      canBan={user.role !== 'admin' && user.id !== $currentUser?.id}
      onrole={(role: Role) => askRole(user, role)}
      onverified={() => askVerified(user)}
      onxp={() => ((rowError = null), (xpUser = user))}
      onsupporter={() => ((rowError = null), (supporterUser = user))}
      onrating={(mode: RankedMode, kind: 'set' | 'reset', rating: number) => (
        (rowError = null),
        (ratingChange = { user, mode, kind, rating })
      )}
      onban={() => askBan(user)}
      onunban={() => {
        rowError = null
        confirmAction = { kind: 'unban', user }
      }}
    />
  {/key}
{/snippet}

{#snippet actionsCell(user: AdminUser)}
  <div class="flex flex-col items-start gap-2">
    <div class="flex flex-wrap gap-2" role="group" aria-label="Actions for {user.name}">
      <Button variant="outline" size="sm" onclick={() => void push(`/profile/${user.id}`)}>Profile</Button>
      <Button variant="outline" size="sm" onclick={() => (auditUser = user)}>Audit log</Button>
      {#if canViewAs(user)}
        <Button variant="outline" size="sm" disabled={busyId === user.id} onclick={() => void pickViewAs(user)}>View as</Button>
      {/if}
    </div>
    {#if rowError?.id === user.id}<ErrorText>{rowError.text}</ErrorText>{/if}
  </div>
{/snippet}

<Layout title="Users">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader
        trail={usersTrail()}
        title="Users"
        sub="How many accounts there are and how they grew; search them, set their role, ban them"
      />
      <UserStats />

      <div class="flex flex-wrap items-center gap-3">
        <SearchInput value={q} oninput={onSearchInput} label="Search by name or email" class="w-full max-w-[380px]" />
        <ColumnToggle columns={COLUMN_TOGGLES} bind:visibility={columnVisibility} />
        <SegmentedControl label="Show" size="sm" items={[...USER_FILTERS]} value={filter} onchange={(f: UserFilter) => (filter = f)} />
      </div>

      {#if listError}
        <div class="flex flex-wrap items-center gap-3">
          <ErrorText>{listError}</ErrorText>
          <Button variant="outline" size="sm" onclick={() => runSearch(q)}>Retry</Button>
        </div>
      {/if}

      <DataTable
        data={shown}
        {columns}
        bind:sorting
        bind:columnVisibility
        {narrowRow}
        {rowDetail}
        isExpanded={(u: AdminUser) => expanded.has(u.id)}
      >
        {#snippet emptyState()}
          {#if loading}
            <LoadingBlock label="Loading accounts" rows={5} onretry={() => runSearch(q)} />
          {:else if !listError}
            {q ? `No accounts match "${q}".` : filter !== 'all' ? 'No accounts here.' : 'No accounts yet.'}
          {/if}
        {/snippet}
      </DataTable>
    </PageMain>

    {#if auditUser}
      <UserAuditModal user={auditUser} onclose={() => (auditUser = null)} />
    {/if}

    {#if confirmAction?.kind === 'role'}
      {@const change = roleChange(confirmAction.user, confirmAction.role, confirmAction.user.id === $currentUser.id)}
      <ConfirmModal
        title={change.title}
        body={change.body}
        confirmLabel={change.confirm}
        danger={change.danger}
        onconfirm={() => void confirmPick()}
        oncancel={() => (confirmAction = null)}
      />
    {:else if confirmAction?.kind === 'unban'}
      <ConfirmModal
        title="Unban {confirmAction.user.name}?"
        body="They can sign in and play again straight away."
        confirmLabel="Unban"
        onconfirm={() => void confirmPick()}
        oncancel={() => (confirmAction = null)}
      />
    {:else if confirmAction?.kind === 'verified'}
      {@const user = confirmAction.user}
      <ConfirmModal
        title={user.emailVerified ? 'Mark email as unverified?' : 'Mark email as verified?'}
        body={user.emailVerified ? `${user.email} will be treated as unverified.` : `${user.email} will be treated as verified.`}
        confirmLabel={user.emailVerified ? 'Mark unverified' : 'Mark verified'}
        onconfirm={() => void confirmPick()}
        oncancel={() => (confirmAction = null)}
      />
    {/if}
    {#if xpUser}
      <GrantXpModal
        user={xpUser}
        onclose={() => (xpUser = null)}
        ongranted={() => {
          activityReload++
          // Your own XP: the progress bar and your card show it at once
          if (xpUser?.id === $currentUser.id) {
            reloadProgress()
            void currentUser.refresh()
          }
        }}
      />
    {/if}
    {#if supporterUser}
      {@const give = !supporterUser.supporter}
      <ReasonModal
        title={give ? `Give ${supporterUser.name} the Supporter badge?` : `Take back ${supporterUser.name}'s Supporter badge?`}
        subtitle={give
          ? 'A thank-you for a donation made elsewhere. They can wear it on Customise; nothing shows until they do.'
          : 'It comes off their card at once. Ko-fi sends no refunds, so this is the way to undo one.'}
        confirmLabel={give ? 'Give badge' : 'Take back'}
        danger={!give}
        placeholder="Where they donated, or why it was refunded. Only admins see this."
        onconfirm={(note: string) => void confirmSupporter(note)}
        oncancel={() => (supporterUser = null)}
      />
    {/if}
    {#if ratingChange}
      <RankedRatingModal {...ratingChange} onclose={() => (ratingChange = null)} ondone={() => activityReload++} />
    {/if}
    {#if banning}
      <BanUserModal name={banning.name} error={banError} onconfirm={confirmBan} oncancel={() => (banning = null)} />
    {/if}
  {/if}
</Layout>
