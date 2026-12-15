<!-- Reported chat lines (`#/admin/chat`), for admins and moderators: the report, the lines around it, Remove message (for everyone, audited) or Dismiss. -->
<script lang="ts">
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { onMount } from 'svelte'
  import { push } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { api, type ChatReport } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { chatReportsTrail } from '$lib/admin/breadcrumbs'
  import { lineOf, listTime } from '$lib/chat/view'

  $effect(() => {
    if ($currentUser && !$currentUser.isModerator) void push('/')
  })

  let reports = $state<ChatReport[] | null>(null)
  let error = $state('')
  const now = new Date()
  const KIND = { dm: 'Direct message', group: 'Group chat', lobby: 'Lobby chat', game: 'Match chat' } as const

  async function refresh(): Promise<void> {
    const { data } = await api.GET('/api/admin/chat/reports')
    if (data) reports = data.reports
    else error = "Couldn't load the reports."
  }
  onMount(() => void refresh())

  async function act(run: () => Promise<{ response: Response }>): Promise<void> {
    const { response } = await run()
    error = response.ok ? '' : "That didn't work. It may be settled already."
    await refresh()
  }
</script>

<Layout title="Chat reports">
  {#if $currentUser?.isModerator}
    <PageMain>
      <PageHeader
        as="div"
        trail={chatReportsTrail()}
        title="Chat reports"
        sub="Messages players reported, oldest first, with the lines around them"
      />
      {#if error}<ErrorText>{error}</ErrorText>{/if}
      {#if reports === null}
        <LoadingBlock rows={3} label="Loading the reports" onretry={() => void refresh()} />
      {:else if reports.length === 0}
        <p class="text-label text-text-muted">No open reports.</p>
      {:else}
        {#each reports as r (r.id)}
          <article class="card flex flex-col gap-3 p-4" aria-label="Report by {r.reporter.name}">
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="text-body-lg font-semibold">{r.message.sender?.name ?? 'Someone'}</span>
              <span class="text-small text-text-muted"
                >{KIND[r.chat.kind]}{r.chat.title ? ` · ${r.chat.title}` : ''} · reported {listTime(r.createdAt, now)}</span
              >
            </div>
            <p class="text-label"><span class="font-semibold">{r.reporter.name}:</span> {r.reason || 'No reason given'}</p>
            <ol class="p-3 flex flex-col gap-1 rounded-md bg-surface-inset text-label">
              {#each r.context as m (m.id)}
                <li class="whitespace-pre-wrap wrap-break-word {m.id === r.message.id ? 'text-text font-semibold' : 'text-text-muted'}">
                  <span class="text-text-dim">{m.sender?.name ?? '·'}:</span>
                  {lineOf(m)}
                </li>
              {/each}
            </ol>
            <div class="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onclick={() =>
                  void act(() =>
                    api.POST('/api/admin/chat/messages/{messageId}/remove', { params: { path: { messageId: r.message.id } } }),
                  )}>Remove message</Button
              >
              <Button
                variant="outline"
                size="sm"
                onclick={() =>
                  void act(() => api.POST('/api/admin/chat/reports/{reportId}/dismiss', { params: { path: { reportId: r.id } } }))}
                >Dismiss</Button
              >
            </div>
          </article>
        {/each}
      {/if}
    </PageMain>
  {/if}
</Layout>
