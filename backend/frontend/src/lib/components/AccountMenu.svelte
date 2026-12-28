<script lang="ts">
  // The account badge and its menu (User-Badge board): who you are (with progression, a compact
  // version of your profile card that opens your profile), your status (Online /
  // Invisible), Friends (the drawer; on phones without chat the Friends page), Progress and Settings (phones only, the rail and side nav list them), Sign out.
  // Phones: the avatar in the header (menu below it); the other pages are in the burger menu
  // (`MobileMenu.svelte`). Tablets: the avatar at the foot of the rail (menu beside
  // it). Desktops: a row with your name and status at the foot of the side nav (menu above it).
  // A bits-ui DropdownMenu: focus moves in on open and back to the badge on close, arrow keys and
  // typeahead move through the items, and Escape closes only the menu (the Friends drawer under
  // it is a lower layer and stays open).
  import { hrefs } from '$lib/routes'
  import { authInfo } from '$lib/authInfo'
  import { DropdownMenu } from 'bits-ui'
  import { ChevronUp, Heart, LogOut, Settings, TrendingUp, UsersRound } from '@lucide/svelte'
  import { currentUser, signOut } from '$lib/auth'
  import { friendsDrawerOpen, friendsNav } from '$lib/friends/drawer'
  import { flag } from '$lib/flags'
  import { progressXp } from '$lib/progress/store'
  import { levelOf } from '$shared/progression.js'
  import { STATUS_COPY, setInvisible } from '$lib/presence'
  import { profileOf } from '$lib/progress/profiles'
  import { CARD_SURFACE, accentOf, bannerClass, bannerStyle, cardColors, colorsClass, nameClass, titleName } from '$lib/progress/look'
  import AvgBadge from './AvgBadge.svelte'
  import CardFrame from './progress/CardFrame.svelte'
  import NameBadge from './progress/NameBadge.svelte'
  import Flag from './Flag.svelte'
  import Avatar from './Avatar.svelte'
  import DevUserSwitch from './DevUserSwitch.svelte'
  import { devSignIn } from '$lib/devUsers'
  import ErrorText from './ErrorText.svelte'
  import NavBadge from './NavBadge.svelte'
  import StatusOption from './friends/StatusOption.svelte'
  import StatusRing from './friends/StatusRing.svelte'

  let { placement = 'header' }: { placement?: 'header' | 'rail' | 'sidebar' } = $props()

  const name = $derived($currentUser?.name ?? '')
  const email = $derived($currentUser?.email ?? '')
  const invisible = $derived($currentUser?.invisible ?? false)
  const friends = $derived($friendsNav.entry)
  const chatOn = flag('chat.friends.enabled')
  const requestsText = $derived(friends.badge ? `, ${friends.badgeLabel}` : '')
  const triggerLabel = $derived(`Account${name ? `: ${name}` : ''}, ${invisible ? 'Invisible' : 'Online'}${requestsText}`)
  const level = $derived($progressXp === null ? null : levelOf($progressXp).level)
  // Your card, once progression is on and it has loaded
  const profile = $derived($currentUser && level !== null ? profileOf($currentUser.id) : null)
  let statusError = $state('')
  let menuEl = $state<HTMLElement | null>(null)

  // Below the header avatar, beside the rail, above the side nav's row
  const POSITION = {
    header: { side: 'bottom', align: 'end', sideOffset: 8, width: 'w-[min(296px,calc(100vw-32px))]' },
    rail: { side: 'right', align: 'end', sideOffset: 24, width: 'w-[296px]' },
    sidebar: { side: 'top', align: 'start', sideOffset: 8, width: 'w-[296px]' },
  } as const
  const position = $derived(POSITION[placement])
  const ITEM =
    'h-11 flex items-center gap-3 px-3 rounded-md text-text no-underline text-[15px] font-medium outline-none cursor-pointer data-[highlighted]:bg-surface-hover hover:text-text'

  async function pick(next: boolean) {
    if (next === invisible) return
    statusError = (await setInvisible(next)) ?? ''
  }
</script>

{#snippet avatar(size: number)}
  <span class="relative shrink-0 m-1">
    <Avatar {name} {size} face={$currentUser ? { avatar: $currentUser.avatar, userId: $currentUser.id } : null} />
    <StatusRing kind={invisible ? 'offline' : 'online'} />
  </span>
{/snippet}

{#snippet plainHeader()}
  <div class="flex items-center gap-3 min-w-0 px-1">
    {@render avatar(40)}
    <span class="flex flex-col gap-[2px] min-w-0">
      <span class="text-[15px] font-semibold truncate">{name || '…'}</span>
      <span class="font-mono text-[12px] text-text-dim truncate">{`@${name}`}{email ? ` · ${email}` : ''}</span>
    </span>
  </div>
{/snippet}

{#snippet friendsRow()}
  <UsersRound size={18} strokeWidth={1.8} />
  Friends
  <span class="ml-auto text-[13px] text-text-muted">{friends.online} online</span>
  {#if friends.badge > 0}<NavBadge count={friends.badge} label={friends.badgeLabel} />{/if}
{/snippet}

<div class="relative {placement === 'sidebar' ? 'w-full' : 'shrink-0'}">
  <DropdownMenu.Root>
    {#if placement === 'sidebar'}
      <DropdownMenu.Trigger
        aria-label={triggerLabel}
        class="w-full box-border flex items-center gap-[10px] p-[6px] rounded-key border-0 bg-transparent text-left text-text cursor-pointer hover:bg-surface-active"
      >
        {@render avatar(36)}
        <span class="flex flex-col gap-[2px] min-w-0 grow">
          <span class="text-[14px] font-semibold truncate">{name}</span>
          <span class="flex items-center gap-[5px] whitespace-nowrap text-[12px] text-text-muted"
            >{#if level !== null}<span class="font-medium text-accent">LV {level}</span><span aria-hidden="true">·</span>
            {/if}{invisible ? 'Invisible' : 'Online'}<ChevronUp size={12} strokeWidth={2.4} class="text-text-dim" /></span
          >
        </span>
      </DropdownMenu.Trigger>
    {:else}
      <DropdownMenu.Trigger
        aria-label={triggerLabel}
        class="{placement === 'rail'
          ? 'size-14  rounded-lg'
          : 'size-11 '} relative flex items-center justify-center bg-transparent border-0 cursor-pointer"
      >
        {@render avatar(placement === 'rail' ? 40 : 36)}
        {#if placement === 'header' && friends.badge > 0}
          <NavBadge count={friends.badge} hidden label="" class="absolute top-0 right-0 border-2 border-surface-1" />
        {/if}
      </DropdownMenu.Trigger>
    {/if}
    <DropdownMenu.Portal>
      <!-- Above the Friends drawer (z-40/50), so the menu opens over it and the drawer stays open. -->
      <DropdownMenu.Content
        aria-label="Account"
        side={position.side}
        align={position.align}
        sideOffset={position.sideOffset}
        collisionPadding={16}
        preventScroll={false}
        bind:ref={menuEl}
        onOpenAutoFocus={e => {
          // Onto the first item (your status), not the first tabbable control (the dev switcher)
          e.preventDefault()
          menuEl?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus()
        }}
        class="{position.width} z-70 box-border p-3 rounded-card bg-surface-2 border border-line-3 shadow-popover flex flex-col gap-2 outline-none"
      >
        {#if profile && $profile}
          {@const p = $profile}
          {@const colors = cardColors(p.look.colors)}
          <DropdownMenu.Item textValue="Your profile">
            {#snippet child({ props })}
              <a
                {...props}
                href={hrefs.profile()}
                aria-label="Your profile: {p.name}"
                style="background: {CARD_SURFACE}"
                class="block overflow-hidden rounded-lg border border-line-popover text-text no-underline outline-none data-highlighted:border-accent hover:text-text {colorsClass(
                  p.look.colors,
                )}"
              >
                <span class="block h-[44px] {bannerClass(p.look.banner)}" style={bannerStyle(p.look.banner, colors)}></span>
                <span class="flex items-end gap-3 px-3 pb-3">
                  <span class="relative -mt-6 flex size-[52px] shrink-0 rounded-full" style="box-shadow: 0 0 0 3px {CARD_SURFACE}">
                    <Avatar name={p.name} face={{ avatar: p.avatar, userId: p.id }} size={52} />
                    <CardFrame frame={p.look.frame} />
                    <StatusRing kind={invisible ? 'offline' : 'online'} />
                  </span>
                  <span class="flex min-w-0 flex-col gap-[2px] pt-2">
                    <span class="flex min-w-0 items-center gap-2">
                      <span
                        class="truncate text-[17px] font-semibold leading-tight {nameClass(p.look.name)}"
                        style="color: {accentOf(colors)}">{p.name}</span
                      >
                      <Flag code={p.country} />
                      <AvgBadge average={p.average} size="sm" />
                      <NameBadge badge={p.look.badge} accent={accentOf(colors)} />
                    </span>
                    <span class="truncate font-display text-[13px] font-bold uppercase tracking-[0.14em] text-ink-2"
                      >{titleName(p.look)} · Level {p.level}</span
                    >
                  </span>
                </span>
              </a>
            {/snippet}
          </DropdownMenu.Item>
        {:else if level !== null}
          <!-- The way in to your profile until your card has loaded (or if it never does) -->
          <DropdownMenu.Item textValue="Your profile">
            {#snippet child({ props })}
              <a
                {...props}
                href={hrefs.profile()}
                aria-label="Your profile: {name}"
                class="block rounded-md p-1 text-text no-underline outline-none data-highlighted:bg-surface-hover hover:text-text"
                >{@render plainHeader()}</a
              >
            {/snippet}
          </DropdownMenu.Item>
        {:else}
          {@render plainHeader()}
        {/if}
        <DropdownMenu.RadioGroup
          aria-label="Your status"
          value={invisible ? 'invisible' : 'online'}
          onValueChange={v => void pick(v === 'invisible')}
          class="flex flex-col gap-1"
        >
          <DropdownMenu.GroupHeading class="px-1 pt-1 text-[12px] font-semibold label-caps text-text-muted"
            >Your status</DropdownMenu.GroupHeading
          >
          <StatusOption title="Online" text={STATUS_COPY.menu.online} kind="online" value="online" />
          <StatusOption title="Invisible" text={STATUS_COPY.menu.invisible} kind="offline" value="invisible" />
        </DropdownMenu.RadioGroup>
        {#if statusError}<ErrorText>{statusError}</ErrorText>{/if}
        <DropdownMenu.Separator class="h-px bg-line-3" />
        <!-- The Friends drawer: beside the nav on desktops and tablets, a full-height sheet on phones while
             chat is on (the drawer is chat's home); phones without chat go to the Friends page -->
        {#if placement === 'header' && !$chatOn}
          <DropdownMenu.Item textValue="Friends">
            {#snippet child({ props })}<a {...props} href={hrefs.friends()} class={ITEM}>{@render friendsRow()}</a>{/snippet}
          </DropdownMenu.Item>
        {:else}
          <DropdownMenu.Item textValue="Friends" onSelect={() => friendsDrawerOpen.set(true)} class={ITEM}
            >{@render friendsRow()}</DropdownMenu.Item
          >
        {/if}
        {#if placement === 'header'}
          {#if level !== null}
            <DropdownMenu.Item textValue="Progress">
              {#snippet child({ props })}
                <a {...props} href={hrefs.progress()} class={ITEM}
                  ><TrendingUp size={18} strokeWidth={1.8} />Progress<span
                    class="ml-auto rounded-full bg-surface-chip px-[9px] py-[3px] text-[12px] font-semibold text-accent">LV {level}</span
                  ></a
                >
              {/snippet}
            </DropdownMenu.Item>
          {/if}
          <DropdownMenu.Item textValue="Settings">
            {#snippet child({ props })}
              <a {...props} href={hrefs.settings()} class={ITEM}><Settings size={18} strokeWidth={1.8} />Settings</a>
            {/snippet}
          </DropdownMenu.Item>
          {#if $authInfo.support}
            <DropdownMenu.Item textValue="Support Dartcade">
              {#snippet child({ props })}
                <a {...props} href={hrefs.support()} class="support-link {ITEM}"
                  ><Heart class="support-heart" size={18} strokeWidth={1.8} />Support Dartcade</a
                >
              {/snippet}
            </DropdownMenu.Item>
          {/if}
        {/if}
        <DropdownMenu.Separator class="h-px bg-line-3" />
        <DropdownMenu.Item
          onSelect={() => void signOut()}
          class="h-11 flex items-center gap-3 px-3 rounded-md text-live-text text-[15px] font-medium cursor-pointer outline-none data-highlighted:bg-surface-hover"
        >
          <LogOut size={17} />
          Sign out
        </DropdownMenu.Item>
        {#if $devSignIn}
          <DevUserSwitch label="Dev: switch to" />
        {/if}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
</div>
