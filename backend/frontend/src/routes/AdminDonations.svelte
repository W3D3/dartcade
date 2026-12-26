<!-- Admin Donations page (`#/admin/donations`): donations a webhook reported that no account has
     yet (the donor's email matched no verified account), the email masked, and Give to… to hand
     one to the donor's account by hand. Amounts are never shown here. -->
<script lang="ts">
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { push } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import { currentUser } from '$lib/auth'
  import { donationsTrail } from '$lib/admin/breadcrumbs'
  import { createUserSearch, joinedDate, type AdminUser } from '$lib/admin/users'
  import { KIND_LABEL, assignDonation, listUnmatched, type UnmatchedDonations } from '$lib/supporters'

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  type Row = UnmatchedDonations['donations'][number]
  let data = $state<UnmatchedDonations | null>(null)
  let error = $state('')
  async function load() {
    data = await listUnmatched()
    if (!data) error = 'Could not load the donations.'
  }
  void load()

  let giving = $state<Row | null>(null)
  let q = $state('')
  let found = $state<AdminUser[]>([])
  let pickError = $state('')
  const search = createUserSearch(users => (found = users ?? []))

  async function give(user: AdminUser) {
    if (!giving) return
    pickError = (await assignDonation(giving.id, user.id)) ?? ''
    if (pickError) return
    giving = null
    await load()
  }
</script>

<Layout title="Donations">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader
        trail={donationsTrail()}
        title="Donations"
        sub="Donations whose email matched no verified account. Their donor can claim one from Settings, or give it to their account here."
      />
      {#if error}<ErrorText>{error}</ErrorText>{/if}
      {#if data}
        <section class="card p-4 md:p-5 flex flex-col gap-2" aria-labelledby="unmatched-title">
          <div class="flex items-baseline gap-3">
            <h2 id="unmatched-title" class="text-body-lg font-semibold">Not matched yet</h2>
            <span class="text-small text-text-muted tabular-nums">{data.total}</span>
          </div>
          <ul class="flex flex-col">
            {#each data.donations as d (d.id)}
              <li class="flex flex-wrap items-center gap-3 py-[10px] border-b border-line last:border-b-0 min-w-0">
                <span class="flex-1 min-w-0 flex flex-col gap-[2px]">
                  <span class="font-mono text-label truncate">{d.email ?? 'No email'}</span>
                  <span class="text-small text-text-muted"
                    >{KIND_LABEL[d.kind]} · {d.provider === 'kofi' ? 'Ko-fi' : d.provider} · {joinedDate(d.receivedAt)}</span
                  >
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onclick={() => {
                    giving = d
                    q = ''
                    found = []
                    pickError = ''
                  }}>Give to…</Button
                >
              </li>
            {:else}
              <li class="py-[10px] text-label text-text-muted">Every donation has its account.</li>
            {/each}
          </ul>
          <p class="text-small text-text-dim">Kept a year, then deleted. Amounts are for bookkeeping and stay in the database.</p>
        </section>
      {:else if !error}
        <LoadingBlock label="Loading the donations">
          {#snippet skeleton()}
            <Skeleton class="h-64 rounded-card" />
          {/snippet}
        </LoadingBlock>
      {/if}
    </PageMain>
    {#if giving}
      <Modal
        title="Give this donation to…"
        subtitle="{giving.email ?? 'No email'}: the account gets the Supporter badge."
        onclose={() => (giving = null)}
        dismissOnBackdrop={true}
        widthClass="max-w-[440px]"
        zClass="z-[200]"
      >
        <SearchInput
          value={q}
          oninput={(v: string) => {
            q = v
            if (v.trim()) search.search(v.trim())
            else found = []
          }}
          label="Search by name or email"
        />
        <ul class="flex flex-col max-h-[300px] overflow-y-auto">
          {#each found as u (u.id)}
            <li>
              <button
                type="button"
                onclick={() => void give(u)}
                class="w-full flex items-center gap-3 p-2 rounded-md text-left cursor-pointer hover:bg-surface-active"
              >
                <Avatar name={u.name} face={{ avatar: u.avatar, userId: u.id }} size={28} />
                <span class="flex-1 min-w-0 flex flex-col">
                  <span class="text-label font-semibold truncate">{u.name}</span>
                  <span class="text-small text-text-muted truncate">{u.email}</span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
        {#if pickError}<ErrorText>{pickError}</ErrorText>{/if}
      </Modal>
    {/if}
  {/if}
</Layout>
