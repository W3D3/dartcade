<script lang="ts">
  // Install the bridge (Bridge-Install board), at `#/settings/boards?install` (`?install=autodarts` picks
  // Autodarts): 1 choose detection, 2 run the install command on the board's computer (its one-time install
  // token signs the bridge in), 3 the board shows up here and is named. A pairing code still works.
  import { onDestroy, onMount } from 'svelte'
  import { RadioGroup } from 'bits-ui'
  import { Check, Copy } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Input } from '$lib/components/ui/input/index.js'
  import { Spinner } from '$lib/components/ui/spinner'
  import * as Tabs from '$lib/components/ui/tabs/index.js'
  import { api } from '$lib/api'
  import { createCopy } from '$lib/clipboard.svelte'
  import { hrefs } from '$lib/routes'
  import { OSES, OS_NOTES, detectOs, installCommand, visionRunsOn, type Detection, type Os } from '$lib/bridgeInstall'
  import { InstallWatch } from '$lib/bridgeInstallWatch.svelte'
  import VisionMark from './VisionMark.svelte'

  let {
    detection: initial,
    onpaired,
    onpaircode,
  }: {
    detection: Detection
    onpaired: (info: { boardId: string; name: string }) => void
    /** Pair with a code from the bridge's log instead (the pairing dialog) */
    onpaircode: () => void
  } = $props()

  // svelte-ignore state_referenced_locally
  let detection = $state<Detection>(initial)
  let os = $state<Os>(detectOs(navigator.userAgent))
  const install = new InstallWatch()
  onMount(() => void install.start())
  onDestroy(() => install.stop())

  const clip = createCopy(1500)
  const runsHere = $derived(detection === 'autodarts' || visionRunsOn(os))
  const command = $derived(install.token ? installCommand(os, install.token, location.origin, detection) : '')

  let name = $state('')
  let saving = $state(false)
  let saveError = $state<string | null>(null)
  async function save() {
    const found = install.found
    if (!found || !name.trim()) return
    saving = true
    saveError = null
    const res = await api.PATCH('/api/boards/{id}', { params: { path: { id: found.id } }, body: { name: name.trim() } }).catch(() => null)
    saving = false
    if (res && !res.error) onpaired({ boardId: found.id, name: name.trim() })
    else saveError = 'Could not save the name'
  }

  const OS_TABS: Record<Os, string> = { linux: 'Linux · Raspberry Pi', macos: 'macOS', windows: 'Windows' }
  const CHOICES: { value: Detection; title: string; tag: string; text: string; points: string[] }[] = [
    {
      value: 'vision',
      title: 'Dartcade Vision',
      tag: 'Recommended',
      text: 'Our own detection, built into the bridge. One install, nothing else to run.',
      points: ['Cameras plug into the bridge computer', 'Calibration right in Dartcade', 'Updates with the bridge'],
    },
    {
      value: 'autodarts',
      title: 'Autodarts',
      tag: 'Supported',
      text: 'Already have an Autodarts setup? The bridge reads throws from your Board Manager.',
      points: ['Needs the Autodarts Board Manager', 'Bridge on the same network', 'Calibrate in Autodarts'],
    },
  ]
  const NEEDS: Record<Detection, { items: string[]; note: string }> = {
    vision: {
      items: ['A Linux computer next to the board (a Raspberry Pi works)', 'Cameras around the board, plugged into that computer'],
      note: 'Already running Autodarts on this computer? Choose Autodarts instead; you can switch the board to its cameras later in its settings.',
    },
    autodarts: {
      items: ['A working Autodarts setup with its Board Manager', 'The bridge on the same network as the Board Manager'],
      note: 'Calibration stays in Autodarts. Want to try Dartcade Vision later? Switch the board to its cameras in its settings; it stays paired.',
    },
  }
</script>

{#snippet step(n: number, title: string, sub: string)}
  <div class="flex items-start gap-3">
    <span class="size-7 shrink-0 flex items-center justify-center rounded-full bg-accent-tint text-accent text-small font-bold">{n}</span>
    <div class="flex flex-col gap-1">
      <h3 class="type-section-title font-bold leading-none">{title}</h3>
      <p class="text-label text-text-muted">{sub}</p>
    </div>
  </div>
{/snippet}

<div class="flex flex-col gap-5">
  <a href={hrefs.settings('boards')} class="self-start text-label font-semibold no-underline">‹ Boards</a>

  <div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
    <div class="flex flex-col gap-5 min-w-0">
      <section aria-label="Choose detection" class="card p-5 md:p-6 flex flex-col gap-4">
        {@render step(1, 'Choose detection', "You can switch later in the board's settings. Your boards, stats and pairing stay.")}
        <RadioGroup.Root bind:value={detection} aria-label="Detection" class="grid md:grid-cols-2 gap-3">
          {#each CHOICES as c (c.value)}
            <RadioGroup.Item
              value={c.value}
              class="flex flex-col gap-2 text-left p-4 rounded-lg border-[1.5px] border-line-2 bg-surface-panel cursor-pointer
                     transition-colors hover:border-line-popover data-[state=checked]:border-accent data-[state=checked]:bg-card-active"
            >
              <span class="flex items-center gap-2">
                {#if c.value === 'vision'}<VisionMark size={20} />{/if}
                <span class="text-body-lg font-semibold text-text">{c.title}</span>
                <span
                  class="h-5 px-2 inline-flex items-center rounded-full text-micro font-bold uppercase tracking-wide
                         {c.value === 'vision' ? 'bg-accent-tint text-accent' : 'border border-line-chip text-text-muted'}">{c.tag}</span
                >
              </span>
              <span class="text-small leading-[1.45] text-text-muted">{c.text}</span>
              <ul class="flex flex-col gap-1">
                {#each c.points as p (p)}
                  <li class="flex items-center gap-2 text-small text-ink-2"><Check size={14} class="text-accent shrink-0" />{p}</li>
                {/each}
              </ul>
            </RadioGroup.Item>
          {/each}
        </RadioGroup.Root>
      </section>

      <section aria-label="Install the bridge" class="card p-5 md:p-6 flex flex-col gap-4">
        {@render step(2, 'Install the bridge', 'On the computer next to your board.')}
        <Tabs.Root bind:value={os}>
          <Tabs.List aria-label="The board's computer" class="inline-flex gap-1 p-1 rounded-md bg-surface-inset">
            {#each OSES as o (o)}
              <Tabs.Trigger value={o} variant="pill" class="h-9 px-3 text-label">{OS_TABS[o]}</Tabs.Trigger>
            {/each}
          </Tabs.List>
        </Tabs.Root>
        {#if !runsHere}
          <p class="px-4 py-3 rounded-lg bg-warn-soft border border-warn-line text-label text-ink-2" role="status">
            Dartcade Vision runs on Linux for now; a Raspberry Pi next to the board works. On this computer, choose Autodarts.
          </p>
        {:else if install.failed}
          <p class="text-label text-live-text" role="alert">Could not get an install command. Reload the page to try again.</p>
        {:else}
          <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <span class="text-label font-semibold">Then run on that computer</span>
              <Button variant="outline" size="sm" disabled={!command} onclick={() => void clip.copy(command)}>
                <Copy size={14} />{clip.state === 'copied' ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <pre
              class="px-4 py-3 rounded-lg bg-bg-deep border border-line font-mono text-small text-text break-all whitespace-pre-wrap">{command ||
                'Getting your install command…'}</pre>
            <p class="text-small leading-[1.45] text-text-muted">
              {detection === 'vision'
                ? 'Installs a systemd service with ffmpeg for the cameras: it starts at boot and restarts if it stops. It also sets up Big screen for the logged-in desktop user.'
                : OS_NOTES[os]}
            </p>
          </div>
        {/if}
      </section>

      <section aria-label="Pair the board" class="card p-5 md:p-6 flex flex-col gap-4">
        {@render step(3, 'Pair the board', 'The command signs the bridge in to your account: the board shows up here to be named.')}
        {#if install.found}
          <form
            class="flex flex-col sm:flex-row gap-2"
            onsubmit={e => {
              e.preventDefault()
              void save()
            }}
          >
            <Input bind:value={name} aria-label="Board name" placeholder="Board name, e.g. Living room" size="lg" class="grow" />
            <Button variant="primary" type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save board'}</Button>
          </form>
          {#if saveError}<p class="text-small text-live-text" role="alert">{saveError}</p>{/if}
          {#if detection === 'vision'}
            <p class="text-small text-text-muted">Next: switch the board's dart source to its cameras, then calibrate them.</p>
          {/if}
        {:else}
          <span class="flex items-center gap-2 text-label text-text-muted" role="status"><Spinner />Waiting for the bridge…</span>
        {/if}
        <button
          type="button"
          onclick={onpaircode}
          class="self-start border-0 bg-transparent p-0 text-label font-semibold text-accent cursor-pointer"
          >Have a pairing code from the bridge's log? Enter it ›</button
        >
      </section>
    </div>

    <aside aria-label="What you need" class="card p-5 flex flex-col gap-3">
      <h3 class="type-section-title font-bold leading-none">What you need</h3>
      <ul class="flex flex-col gap-2">
        {#each NEEDS[detection].items as item (item)}
          <li class="flex gap-2 text-label text-ink-2"><Check size={16} class="text-accent shrink-0 mt-[2px]" />{item}</li>
        {/each}
      </ul>
      <p class="text-small leading-[1.45] text-text-muted">{NEEDS[detection].note}</p>
      <p class="pt-3 border-t border-line text-small leading-[1.45] text-text-muted">
        Both run through the same bridge. Games, lobbies, stats and tournaments work the same either way.
      </p>
    </aside>
  </div>
</div>
