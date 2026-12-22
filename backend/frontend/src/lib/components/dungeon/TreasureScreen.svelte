<script lang="ts">
  // A treasure room (Dungeon-Pixel-Treasure, -Phone): each living hero takes one of the artifacts they
  // were offered, or passes. A shop is the same room with a price on each artifact, paid from the party's
  // shared gold (DUNGEON_RULES.shop.prices); what the party cannot pay for stays shut, and a hero buys
  // as many as the gold pays for until they leave the shop. A seat's pick is the host's or that seat's
  // controller's. The seat choosing now shows its cards (what it bought so far first); a viewer's later
  // seats wait behind "?" until it is their turn, and a seat that is done shows what it took.
  import { ArrowUp, Check, Coins } from '@lucide/svelte'
  import type { DungeonGame, UserAction } from '$lib/api/game-ws'
  import { choosesFor } from '$lib/dungeon/battle'
  import { classOf, RARITY_COLOR } from '$lib/dungeon/view'
  import { artifactInfo } from '$lib/dungeon/artifactInfo.svelte'
  import { DUNGEON_RULES } from '$shared/dungeon/rules'
  import ArtifactArt from './ArtifactArt.svelte'
  import PixelSprite from './PixelSprite.svelte'
  import { termEntry } from '$lib/dungeon/glossary'
  import RoomStage from './RoomStage.svelte'
  import Tip from './Tip.svelte'

  let {
    game,
    names,
    mySeats,
    host,
    viewOnly,
    send,
  }: { game: DungeonGame; names: string[]; mySeats: number[]; host: boolean; viewOnly: boolean; send: (a: UserAction) => void } = $props()

  const who = $derived({ mySeats, host, viewOnly })
  const seats = $derived(game.heroes.filter(h => h.hp > 0))
  const offers = $derived(game.offers ?? [])
  const pending = $derived(seats.filter(h => offers[h.seat]))
  // The first seat the viewer picks for that still has to pick; with none (a spectator) the first to pick
  const mine = $derived((pending.find(h => choosesFor(h.seat, who)) ?? pending.at(0))?.seat ?? null)
  const state = (seat: number): 'picked' | 'choosing' | 'waiting' =>
    !offers[seat] ? 'picked' : !choosesFor(seat, who) || seat === mine ? 'choosing' : 'waiting'
  const takenIds = (seat: number): string[] => (game.taken?.[seat] ?? []).filter(id => artifactInfo(id))
  const takenLine = (ids: string[]): string =>
    ids.length === 0
      ? game.shop
        ? 'Bought nothing'
        : 'Took nothing'
      : `${game.shop ? 'Bought' : 'Picked'} ${ids.map(id => artifactInfo(id)?.name ?? id).join(', ')}`
  const room = $derived(game.shop ? 'roomShop' : game.elite ? 'eliteReward' : 'roomTreasure')
  const title = $derived(game.shop ? 'Shop' : game.elite ? 'Elite reward' : 'Treasure')
  // The run's own rarity (an admin may change it); a class artifact is never for sale
  const priceFor = (id: string): number | null => {
    const rarity = artifactInfo(id)?.rarity
    return game.shop && rarity && rarity !== 'class' ? DUNGEON_RULES.shop.prices[rarity] : null
  }
</script>

{#snippet card(id: string, seat: number, index: number | null, picked: boolean)}
  {@const a = artifactInfo(id)}
  {@const colour = a ? RARITY_COLOR[a.rarity] : RARITY_COLOR.common}
  {@const price = priceFor(id)}
  {@const open = index !== null && choosesFor(seat, who) && seat === mine && (price ?? 0) <= game.gold}
  {#snippet body()}
    <span
      class="flex size-[52px] shrink-0 items-center justify-center rounded-xl bg-dg-bg md:size-[72px]"
      style:filter="drop-shadow(0 0 8px {colour}66)"
    >
      {#if a}<span class="max-md:scale-[.7]"><ArtifactArt {id} scale={4} /></span>{/if}
    </span>
    <span class="flex min-w-0 flex-col gap-1">
      <span class="flex flex-wrap items-baseline gap-x-2">
        <span class="font-display text-lg font-bold uppercase tracking-wider md:text-xl">{a?.name ?? id}</span>
        <span class="font-display text-xs font-bold uppercase tracking-wider" style:color={colour}>{a?.rarity}</span>
        {#if price !== null && !picked}
          <span class="flex items-center gap-1 font-display text-sm font-bold text-dg-gold" data-testid="price"
            ><Coins class="size-3.5" aria-hidden="true" />{price}<span class="sr-only">gold</span></span
          >
        {/if}
      </span>
      <span class="text-sm text-dg-muted">{a?.description}</span>
      {#if a}
        <span class="mt-0.5 flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-dg-gold max-md:hidden"
          ><ArrowUp class="size-2.5" />{a.trigger}</span
        >
      {/if}
    </span>
    {#if picked}
      <span
        class="absolute right-2.5 top-2.5 flex h-6 items-center gap-1 rounded-full bg-dg-gold px-2 font-display text-xs font-bold uppercase tracking-wider text-dg-bg"
        ><Check class="size-2.5" />{game.shop ? 'Bought' : 'Picked'}</span
      >
    {/if}
  {/snippet}
  {@const frame = [
    'relative flex min-w-0 flex-1 items-start gap-3 rounded-xl p-3 text-left text-dg-text md:h-[150px] md:gap-3.5 md:px-3.5 portrait:h-auto portrait:p-2',
    picked ? 'border-2 border-dg-gold bg-[#2c2410]' : 'border bg-dg-raised',
    open && 'cursor-pointer transition hover:-translate-y-1 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-dg-gold',
  ]}
  {@const border = picked ? undefined : open ? colour : 'var(--color-dg-line)'}
  {#if open}
    <button
      type="button"
      onclick={() => send({ type: 'dungeon_choose_reward', seat, index })}
      data-testid="offer"
      aria-label="{a?.name ?? id}, {a?.rarity}{price !== null ? `, ${price} gold` : ''}. {a?.description}"
      class={frame}
      style:border-color={border}>{@render body()}</button
    >
  {:else}
    <div data-testid="offer" class={frame} style:border-color={border}>{@render body()}</div>
  {/if}
{/snippet}

<main
  class="flex min-h-0 grow flex-col gap-3 overflow-y-auto bg-dg-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-dg-text md:p-5 portrait:gap-2 portrait:overflow-hidden portrait:p-2 lg:overflow-hidden"
  data-testid="dungeon-treasure"
>
  <header class="md:hidden portrait:block">
    <h2 class="font-display text-2xl font-bold uppercase tracking-wider text-dg-gold">
      <Tip entry={termEntry(room)}>{title}</Tip>
    </h2>
    <p class="text-sm text-dg-muted portrait:sr-only">
      {game.shop
        ? `Each hero may buy as many artifacts as the party's ${game.gold} gold pays for.`
        : game.elite
          ? 'The elite is down: each hero picks one of three artifacts.'
          : 'Each hero picks one of three artifacts.'}
    </p>
  </header>
  <RoomStage
    class="h-[260px] shrink-0 md:h-[220px] [--stage-h:clamp(80px,13dvh,200px)] portrait:h-(--stage-h) portrait:md:h-(--stage-h)"
    label={game.shop ? 'Shop: a chest of wares in front of the party' : 'Treasure room: an open chest in front of the party'}
    heroes={game.heroes}
    prop="chest"
    glow="242,193,78"
  >
    <div class="absolute left-6 top-5 hidden max-w-[420px] flex-col gap-1.5 md:flex portrait:hidden">
      <h2 class="font-display text-3xl font-bold uppercase tracking-wider text-dg-gold">
        <Tip entry={termEntry(room)}>{title}</Tip>
      </h2>
      <p class="text-sm text-dg-muted">
        {game.shop
          ? `Every hero may buy as many of their artifacts as the gold pays for, in throwing order. The party has ${game.gold} gold.`
          : game.elite
            ? 'The elite is down. Every hero picks one of three artifacts, one after another in throwing order.'
            : 'Every hero picks one of three artifacts, one after another in throwing order.'}
      </p>
    </div>
  </RoomStage>
  <div
    class="flex flex-col gap-3 portrait:min-h-0 portrait:flex-1 portrait:gap-1.5 portrait:overflow-y-auto lg:min-h-0 lg:overflow-y-auto"
    data-testid="seats"
  >
    {#each seats as h (h.seat)}
      {@const s = state(h.seat)}
      {@const classId = classOf(h)}
      {@const taken = takenIds(h.seat)}
      <section
        aria-label="{names[h.seat]}'s {game.shop ? 'shopping' : 'treasure'}"
        class="flex flex-col gap-3 rounded-xl bg-dg-panel p-3 md:grid md:grid-cols-[150px_minmax(0,1fr)] md:items-center md:gap-4 md:px-3.5 portrait:flex portrait:flex-col portrait:gap-1.5 portrait:p-2 {s ===
          'choosing' && offers[h.seat]
          ? 'border-2 border-dg-gold'
          : 'border border-dg-line'}"
      >
        <div class="flex items-center gap-3 md:flex-col md:items-start md:gap-1.5 portrait:flex-row portrait:items-center portrait:gap-3">
          <span
            class="flex h-[60px] w-16 items-center justify-center overflow-hidden rounded-xl border border-dg-line bg-dg-bg max-md:h-9 max-md:w-10 portrait:h-9 portrait:w-10"
          >
            {#if classId}<PixelSprite id={classId} scale={3} class="max-md:scale-50 portrait:scale-50" />{/if}
          </span>
          <span class="font-display text-base font-bold uppercase tracking-wider">{names[h.seat]}</span>
          <span
            class="text-sm max-md:ml-auto portrait:ml-auto {s === 'picked'
              ? 'text-dg-gold'
              : s === 'choosing'
                ? 'text-dg-text'
                : 'text-dg-muted'}"
          >
            {#if s === 'picked'}{takenLine(taken)}
            {:else if s === 'waiting'}Up next<span class="max-md:hidden portrait:hidden">: revealed on their turn</span>
            {:else if choosesFor(h.seat, who)}<span class="md:hidden">Tap a card</span><span class="max-md:hidden"
                >Choosing now: tap one</span
              >
            {:else}Choosing now{/if}
          </span>
        </div>
        {#if s === 'picked'}
          <div class="flex gap-3 portrait:hidden">
            {#each taken as id (id)}{@render card(id, h.seat, null, true)}{/each}<span class="hidden flex-2 md:block"></span>
          </div>
        {:else if s === 'waiting'}
          <div class="hidden gap-3 md:flex portrait:hidden">
            {#each [0, 1, 2] as i (i)}
              <div
                aria-label="Hidden artifact"
                class="flex h-[150px] flex-1 items-center justify-center rounded-xl border border-dg-line bg-[repeating-linear-gradient(45deg,#1f1828_0_10px,#1a1522_10px_20px)] font-display text-5xl font-bold text-[#5a4e6c]"
              >
                ?
              </div>
            {/each}
          </div>
        {:else}
          <div class="flex min-w-0 flex-col gap-2 portrait:gap-1.5">
            <div class="flex flex-col gap-2 md:flex-row md:gap-3 portrait:flex-col portrait:gap-1.5">
              {#each taken as id (id)}{@render card(id, h.seat, null, true)}{/each}
              {#each offers[h.seat] ?? [] as id, index (id)}{@render card(id, h.seat, index, false)}{/each}
            </div>
            {#if choosesFor(h.seat, who) && h.seat === mine}
              <button
                type="button"
                class="self-end rounded-lg px-4 py-1.5 font-display text-sm font-bold uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-dg-gold {game.shop
                  ? 'border-2 border-dg-gold text-dg-gold hover:bg-dg-gold hover:text-dg-bg'
                  : 'border border-dg-line text-dg-muted hover:text-dg-text'}"
                data-testid="pass"
                onclick={() => send({ type: 'dungeon_pass_reward', seat: h.seat })}>{game.shop ? 'Leave shop' : 'Take nothing'}</button
              >
            {/if}
          </div>
        {/if}
      </section>
    {/each}
  </div>
</main>
