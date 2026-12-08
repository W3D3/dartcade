<!--
  One Killer player in any layout (Killer-Party, Killer-Phone): the party row (name and pills, the
  number, the hearts, then Can hit / Last visit and the lives taken), the duel panel, the phone's
  thrower card and its compact rows for everyone else.
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { KillerGame } from '$lib/api/game-ws'
  import { Crosshair } from '@lucide/svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import Hearts from '$lib/components/Hearts.svelte'
  import PanelShell from '$lib/components/PanelShell.svelte'
  import PhoneCardShell from '$lib/components/PhoneCardShell.svelte'
  import RowShell from '$lib/components/RowShell.svelte'
  import { ordinal } from '$lib/fmt'
  import { playerCard } from '$lib/playerCard'
  import { canHitLine, lastVisitLine, needsLine, phoneLine, ringOf } from '$lib/killer/view'

  let {
    game,
    seat,
    who,
    names,
    active,
    upNext,
    justLost,
    variant,
  }: {
    game: KillerGame
    seat: number
    who: Who
    names: readonly string[]
    active: boolean
    upNext: boolean
    justLost: boolean
    variant: 'panel' | 'row' | 'phone'
  } = $props()

  const s = $derived(game.seats[seat])
  const outLabel = $derived(`Out${s.place ? ` · ${ordinal(s.place)}` : ''}`)
  const pill = $derived(s.out ? 'out' : active ? 'throwing' : upNext ? 'up-next' : null)
  const label = $derived(
    [who.name, s.out ? outLabel.toLowerCase() : active ? 'throwing' : upNext ? 'up next' : null, s.killer ? 'killer' : null]
      .filter(Boolean)
      .join(', ') + `, number ${s.number ?? 'not drawn'}, ${s.lives} of ${game.config.lives} lives`,
  )
  const hearts = $derived({ lives: s.lives, total: game.config.lives, tone: active || justLost ? 'accent' : 'muted', justLost } as const)
  const lastLine = $derived(lastVisitLine(game, seat, names))
</script>

{#snippet badge()}
  {#if s.killer && !s.out}
    <span
      class="inline-flex h-[26px] shrink-0 items-center gap-[6px] whitespace-nowrap rounded-full bg-live-soft px-[10px] text-caption font-bold uppercase tracking-cta text-live-text"
      ><Crosshair size={14} strokeWidth={2.2} />Killer</span
    >
  {:else if !s.out && !active}
    <span
      class="inline-flex h-[26px] shrink-0 items-center rounded-full border border-line-chip px-[10px] text-caption font-semibold uppercase tracking-cta text-text-dim whitespace-nowrap"
      >Needs {ringOf(game, seat)}</span
    >
  {/if}
{/snippet}

{#snippet number(size: string)}
  <span
    aria-label="Number {s.number}"
    class="font-display font-bold leading-[0.85] tracking-score {size} {s.out ? 'text-text-faint' : 'text-text'}">{s.number ?? '—'}</span
  >
{/snippet}

{#snippet info(row: boolean)}
  <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_64px] items-center gap-4 {row ? '@max-lg:grid-cols-[48px]' : ''}">
    <!-- A narrow row (a landscape phone) keeps the lives taken and drops this line -->
    <div class="flex min-w-0 flex-col gap-1 {row ? '@max-lg:hidden' : ''}">
      {#if active}
        <span class="text-small label-caps text-text-muted">{s.killer ? 'Can hit' : 'Needs'}</span>
        <span class="truncate font-display text-2xl font-bold leading-none text-accent xl:text-3xl"
          >{s.killer ? canHitLine(game, seat) : needsLine(game, seat).replace(/^Needs /, '')}</span
        >
      {:else if lastLine}
        <span class="text-caption label-caps {s.out ? 'text-text-faint' : 'text-text-dim'}">Last visit</span>
        <span class="truncate text-body-lg {s.out ? 'text-text-dim' : 'text-ink-2'}">{lastLine}</span>
      {/if}
    </div>
    <div class="flex flex-col gap-1">
      <span class="text-small label-caps text-text-muted">Taken</span>
      <span class="font-display text-3xl font-bold leading-none xl:text-4xl">{s.livesTaken}</span>
    </div>
  </div>
{/snippet}

{#if variant === 'row'}
  <div class="shrink-0 {active ? 'grow-[1.4]' : 'grow'} flex min-h-0 flex-col">
    <RowShell
      {who}
      {active}
      {pill}
      {badge}
      pillLabel={s.out ? outLabel : undefined}
      tone={s.out ? 'out' : null}
      {label}
      class="{active
        ? 'py-5'
        : 'py-4'} grid-cols-[minmax(0,150px)_72px_auto_minmax(0,1fr)] xl:grid-cols-[190px_100px_148px_minmax(0,1fr)] @max-lg:grid-cols-[minmax(0,1fr)_auto_auto_48px] @max-lg:gap-3"
    >
      {@render number(active ? 'text-8xl xl:text-9xl' : 'text-7xl xl:text-8xl')}
      <Hearts {...hearts} size={active ? 'w-8 h-8 xl:w-11 xl:h-11' : 'w-7 h-7 xl:w-9 xl:h-9'} />
      {@render info(true)}
    </RowShell>
  </div>
{:else if variant === 'panel'}
  <PanelShell {who} {active} {pill} pillLabel={s.out ? outLabel : undefined} {label} class="min-w-[220px]">
    <div class="flex flex-wrap gap-2">{@render badge()}</div>
    {@render number('text-9xl')}
    <Hearts {...hearts} size="w-9 h-9 xl:w-11 xl:h-11" />
    {@render info(false)}
  </PanelShell>
{:else if active}
  <PhoneCardShell {who} {label} {pill} seat={null} class="gap-[10px]">
    {#snippet aside()}{@render badge()}{/snippet}
    <div class="flex items-center gap-4">
      {@render number('text-6xl')}
      <div class="flex min-w-0 flex-col gap-2">
        <Hearts {...hearts} size="w-6 h-6" />
        <span class="flex min-w-0 flex-col gap-[2px]">
          <span class="text-caption label-caps text-text-muted"
            >{s.killer ? `Can hit${game.config.ownHit === 'lose' ? ` · not ${ringOf(game, seat)}` : ''}` : 'Needs'}</span
          >
          <span class="truncate font-display text-player-name font-bold leading-none text-accent"
            >{s.killer ? canHitLine(game, seat) : ringOf(game, seat)}</span
          >
        </span>
      </div>
    </div>
  </PhoneCardShell>
{:else}
  <section
    aria-label={label}
    class="box-border flex h-[58px] shrink-0 items-center gap-[10px] rounded-lg px-[14px] {playerCard(false, s.out ? 'out' : null)}"
  >
    <Avatar name={who.name} face={who.face} size={32} class={s.out ? 'opacity-50' : ''} />
    <span class="flex min-w-0 flex-col gap-[2px]">
      <span class="truncate text-sm font-semibold {s.out ? 'text-text-dim' : 'text-ink-2'}">{who.name}</span>
      <span class="truncate text-caption {s.killer && !s.out ? 'text-live-text' : 'text-text-dim'}">{phoneLine(game, seat, upNext)}</span>
    </span>
    <span class="ml-auto shrink-0"><Hearts {...hearts} size="w-[17px] h-[17px]" /></span>
    <span class="w-8 shrink-0 text-right font-display text-2xl font-bold leading-none {s.out ? 'text-text-faint' : ''}">{s.number}</span>
  </section>
{/if}
