<script lang="ts">
  // Settings (Settings, Settings-Game, Settings-Caller (Caller & sounds), Settings-Boards-Empty, Settings-Phone boards):
  // a section nav over Profile, Game preferences, Boards, Lights and Caller & sounds, each its own
  // route (`#/settings/<section>`). Lights only shows behind its flag. Tablets and desktops open
  // on Profile; phones get a list of the sections first.
  import { replace } from 'svelte-spa-router'
  import { hrefs } from '$lib/routes'
  import { deviceStore } from '$lib/storage'
  import { onMount, untrack, type Component } from 'svelte'
  import { ChevronLeft, ChevronRight, Lightbulb, Mic, Monitor, SlidersHorizontal, User, Webhook } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import AccountCard from '$lib/components/settings/AccountCard.svelte'
  import PasskeysCard from '$lib/components/settings/PasskeysCard.svelte'
  import FriendsPrivacyCard from '$lib/components/settings/FriendsPrivacyCard.svelte'
  import FeedbackCard from '$lib/components/settings/FeedbackCard.svelte'
  import SupporterCard from '$lib/components/settings/SupporterCard.svelte'
  import CallerDefaults from '$lib/components/settings/CallerDefaults.svelte'
  import CallerVoices from '$lib/components/settings/CallerVoices.svelte'
  import SoundEffects from '$lib/components/settings/SoundEffects.svelte'
  import WinSounds from '$lib/components/settings/WinSounds.svelte'
  import GamePrefs from '$lib/components/settings/GamePrefs.svelte'
  import NameCard from '$lib/components/settings/NameCard.svelte'
  import YourCard from '$lib/components/settings/YourCard.svelte'
  import BoardsSection from '$lib/components/boards/BoardsSection.svelte'
  import LightsSection from '$lib/components/lights/LightsSection.svelte'
  import WebhooksSection from '$lib/components/settings/webhooks/WebhooksSection.svelte'
  import { currentUser } from '$lib/auth'
  import { flag } from '$lib/flags'
  import { loadVoiceLibrary } from '$lib/caller/voices.js'
  import { loadSettings, saveSettings } from '$lib/gameSettings.js'
  import { accountSettings, writeThrough } from '$lib/accountSettings'
  import { SETTINGS_SECTIONS, movedSection, sectionOf } from '$lib/settings/sections'
  import { sectionVisible } from '$lib/lights/view'
  import { commitUrl, serverVersion, shortCommit } from '$lib/version'
  import ConsentLink from '$lib/components/ConsentLink.svelte'
  import { rumUrl } from '$lib/consent'

  let { params = {} }: { params?: { section?: string; mode?: string } } = $props()

  const lightsOn = flag('lights.enabled')
  const webhooksOn = flag('webhooks.enabled')
  const winSoundsOn = flag('winsounds.enabled')
  const passkeysOn = flag('auth.passkeys.enabled')
  // Sound packs are progression rewards
  const progression = flag('progression.enabled')
  const visible = $derived(
    SETTINGS_SECTIONS.filter(s => sectionVisible(s, { 'lights.enabled': $lightsOn, 'webhooks.enabled': $webhooksOn })),
  )

  const rawSection = $derived(sectionOf(params.section))
  // A section whose flag is off falls back to the bare route, same as any other unknown section
  const section = $derived(visible.some(s => s.id === rawSection) ? rawSection : null)
  const shown = $derived(section ?? 'profile')
  const title = $derived(SETTINGS_SECTIONS.find(s => s.id === section)?.label ?? 'Settings')

  const ICONS: Record<(typeof SETTINGS_SECTIONS)[number]['id'], Component<{ size?: number; strokeWidth?: number; class?: string }>> = {
    profile: User,
    game: SlidersHorizontal,
    boards: Monitor,
    lights: Lightbulb,
    caller: Mic,
    webhooks: Webhook,
  }
  // The phone list's line under each section
  const SUBS = $derived({
    profile: $currentUser ? `@${$currentUser.name} · how friends see you` : 'How friends see you',
    game: 'General options and settings for each game mode',
    boards: 'Pair and manage your Autodarts boards',
    lights: 'Board lights that react to your game',
    caller: 'Voices, the caller, sound effects and win sounds',
    webhooks: 'Send game events to Home Assistant and more',
  })

  // An old section's address (`#/settings/sounds`) is replaced by where it lives now
  $effect(() => {
    const moved = movedSection(params.section)
    if (moved) void replace(hrefs.settings(moved).slice(1))
  })

  // The game settings: the account's (once loaded) over this device's; changes go to both
  let settings = $state(loadSettings(deviceStore()))
  $effect(() => {
    const account = $accountSettings
    if (account) untrack(() => (settings = { ...settings, ...account }))
  })
  $effect(() => {
    saveSettings(deviceStore(), settings)
    writeThrough($state.snapshot(settings))
  })

  onMount(() => {
    void loadVoiceLibrary()
  })
</script>

<Layout {title}>
  <PageMain>
    <header class="hidden md:flex flex-col gap-[18px]">
      <PageHeader as="div" title="Settings" sub="Account settings follow you to every board and device." />
      <nav aria-label="Settings sections" class="flex gap-1 border-b border-line overflow-x-auto scrollbar-none">
        {#each visible as s (s.id)}
          {@const Icon = ICONS[s.id]}
          {@const on = s.id === shown}
          <a
            href={hrefs.settings(s.id)}
            aria-current={on ? 'page' : undefined}
            class="h-[46px] px-4 -mb-px flex items-center gap-[9px] shrink-0 whitespace-nowrap text-[15px] no-underline border-b-2
                   transition-colors {on
              ? 'border-accent text-text! font-semibold'
              : 'border-transparent text-text-muted! font-medium hover:text-text!'}"
          >
            <Icon size={18} strokeWidth={1.8} class={on ? 'text-accent' : ''} />{s.label}
          </a>
        {/each}
      </nav>
    </header>

    {#if section === null}
      <!-- Phones: the sections as a list -->
      <nav aria-label="Settings sections" class="md:hidden flex flex-col gap-[14px]">
        {#each visible as s (s.id)}
          {@const Icon = ICONS[s.id]}
          <a href={hrefs.settings(s.id)} class="flex items-center gap-[14px] p-4 card no-underline text-text! hover:bg-surface-active">
            <span class="size-10 shrink-0 flex items-center justify-center rounded-md bg-surface-active text-accent">
              <Icon size={20} strokeWidth={1.8} />
            </span>
            <span class="flex flex-col gap-[2px] grow min-w-0">
              <span class="text-[17px] font-semibold">{s.label}</span>
              <span class="text-[13px] text-text-muted truncate">{SUBS[s.id]}</span>
            </span>
            <ChevronRight size={18} class="text-text-muted shrink-0" />
          </a>
        {/each}
      </nav>
    {:else}
      <a
        href={hrefs.settings()}
        class="md:hidden self-start -my-1 min-h-10 inline-flex items-center gap-1 text-[14px] font-semibold no-underline"
      >
        <ChevronLeft size={16} strokeWidth={2.2} />Settings
      </a>
    {/if}

    <!-- Phones on the list see no section; larger screens open on Profile -->
    <div class="{section === null ? 'hidden md:flex' : 'flex'} flex-col grow">
      {#if shown === 'profile'}
        <div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 md:gap-5 items-start">
          <div class="flex flex-col gap-4 md:gap-5">
            <YourCard />
            <NameCard />
            <FriendsPrivacyCard />
          </div>
          <div class="flex flex-col gap-4 md:gap-5">
            <AccountCard />
            {#if $passkeysOn}<PasskeysCard />{/if}
            <SupporterCard />
            <FeedbackCard />
          </div>
        </div>
      {:else if shown === 'game'}
        <GamePrefs bind:settings focus={params.mode} />
      {:else if shown === 'boards'}
        <BoardsSection />
      {:else if shown === 'lights'}
        <LightsSection />
      {:else if shown === 'webhooks'}
        <WebhooksSection />
      {:else if shown === 'caller'}
        <!-- Caller (on, voice, volume) and its voice packs, then the sound effects and win sounds -->
        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-5 items-start">
          <div class="flex flex-col gap-4 md:gap-5">
            <CallerDefaults bind:settings />
            <CallerVoices current={settings.callerVoice} volume={settings.volume} />
          </div>
          <div class="flex flex-col gap-4 md:gap-5">
            <SoundEffects bind:settings packs={$progression} />
            {#if $winSoundsOn}<WinSounds bind:settings />{/if}
          </div>
        </div>
      {/if}
    </div>

    {#if $serverVersion}
      <p class="m-0 mt-auto pt-2 text-[12px] text-text-dim">
        dartcade {$serverVersion.version}{#if $serverVersion.commit}
          · <a
            href={commitUrl($serverVersion.commit)}
            target="_blank"
            rel="noopener noreferrer"
            class="font-mono text-text-dim! hover:text-text-muted!">{shortCommit($serverVersion.commit)}</a
          >{/if}
        {#if rumUrl()}· <ConsentLink class="text-text-dim hover:text-text-muted" />{/if}
      </p>
    {/if}
  </PageMain>
</Layout>
