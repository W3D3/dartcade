<script lang="ts">
  // Settings' Sounds: the sounds a leg and a match win play, the built-in ones or an MP3 of the player's
  // own, and the storage they share with the caller's voice packs (what each takes). The switch follows
  // the account, the volume is the device's. Only this player ever hears their uploads.
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { onMount } from 'svelte'
  import { Trash, Upload } from '@lucide/svelte'
  import SettingsCard from '$lib/components/settings/SettingsCard.svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import PreviewButton from '$lib/components/PreviewButton.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js'
  import VolumeSlider from './VolumeSlider.svelte'
  import StorageBar from './StorageBar.svelte'
  import type { GameSettings } from '$lib/gameSettings.js'
  import { audioContext, createSounds } from '$lib/sounds.js'
  import { createCaller } from '$lib/caller/player.js'
  import { formatMB, loadVoiceLibrary, voiceLibrary } from '$lib/caller/voices.js'
  import { fetchWinSounds, removeWinSound, uploadClips, uploadWinSound, type WinKind, type WinSounds } from '$lib/caller/winSounds.js'

  let { settings = $bindable() }: { settings: GameSettings } = $props()

  const ROWS = [
    { kind: 'leg', label: 'Leg won', builtinSeconds: 0.7 },
    { kind: 'match', label: 'Match won', builtinSeconds: 1.6 },
  ] as const

  let sounds = $state<WinSounds | null>(null)
  let busy = $state<WinKind | null>(null)
  let error = $state<string | null>(null)

  const beeps = createSounds(() => settings.winVolume)
  const files = createCaller(() => settings.winVolume)

  // Until the first answer, a row can't say whether its sound is yours or the built-in one
  let soundsLoaded = $state(false)
  async function reload() {
    sounds = await fetchWinSounds().catch(() => null)
    soundsLoaded = true
  }
  onMount(() => {
    void reload()
    return () => files.stop()
  })

  async function preview(kind: WinKind, builtinSeconds: number): Promise<number> {
    audioContext()
    if (sounds?.[kind]) {
      await files.say([[kind]], uploadClips(sounds))
      return files.remaining()
    }
    if (kind === 'leg') beeps.legWin()
    else beeps.matchWin()
    return builtinSeconds
  }

  /** After an upload or a removal: the rows and the storage bar the voice packs share. */
  async function changed(kind: WinKind, run: () => Promise<string | null>) {
    busy = kind
    error = await run()
    await Promise.all([reload(), loadVoiceLibrary()])
    busy = null
  }
  function upload(kind: WinKind, file: File | undefined) {
    if (file) void changed(kind, () => uploadWinSound(kind, file))
  }
  function remove(kind: WinKind) {
    void changed(kind, async () => ((await removeWinSound(kind)) ? null : "The sound couldn't be removed."))
  }
</script>

<SettingsCard
  id="win-sounds"
  title="Win sounds"
  description="A sound when a leg or the match is won. Upload an MP3 of your own (up to 10 seconds, 1 MB); only you hear it."
  class="gap-5"
>
  {#if !$voiceLibrary.loaded && !$voiceLibrary.error}<Skeleton class="h-[62px] w-full" />
  {:else if $voiceLibrary.usage.limitBytes > 0}<StorageBar usage={$voiceLibrary.usage} breakdown />{/if}
  <SettingSwitch
    id="pref-winSounds"
    label="Win sounds"
    sub="Plays on your screens and your board's big screen"
    bind:checked={settings.winSounds}
    onchange={() => {
      audioContext()
    }}
  />
  {#each ROWS as row (row.kind)}
    {@const own = sounds?.[row.kind] ?? null}
    <div class="flex flex-wrap items-center justify-between gap-3">
      <span class="flex flex-col gap-[2px] min-w-0">
        <span id="win-{row.kind}" class="text-body text-text">{row.label}</span>
        {#if soundsLoaded}
          <span class="text-small text-text-dim">{own ? `Your sound · ${formatMB(own.bytes)} MB` : 'Built-in'}</span>
        {:else}
          <Skeleton class="w-32 text-small">Built-in</Skeleton>
        {/if}
      </span>
      <span class="flex items-center gap-2">
        <PreviewButton label="Preview {row.label}" onplay={() => preview(row.kind, row.builtinSeconds)} />
        <label class="{buttonVariants({ variant: 'outline', size: 'sm' })} relative {busy ? 'opacity-50 pointer-events-none' : ''}">
          <Upload class="size-4" />
          {own ? 'Replace' : 'Upload MP3'}
          <input
            type="file"
            accept=".mp3,audio/mpeg"
            disabled={busy !== null}
            aria-describedby="win-{row.kind}"
            onchange={e => {
              const input = e.currentTarget
              upload(row.kind, input.files?.[0])
              input.value = ''
            }}
            class="absolute size-px opacity-0 pointer-events-none"
          />
        </label>
        {#if own}
          <Button
            variant="quiet"
            size="icon-sm"
            aria-label="Remove your {row.label.toLowerCase()} sound"
            disabled={busy !== null}
            onclick={() => remove(row.kind)}
          >
            <Trash class="size-4" />
          </Button>
        {/if}
      </span>
    </div>
  {/each}
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  <VolumeSlider bind:value={settings.winVolume} label="Win volume" />
  <p class="-mt-3 text-caption text-text-dim">Set on each device.</p>
</SettingsCard>
