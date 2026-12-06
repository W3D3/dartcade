<script lang="ts">
  // An event room (Dungeon-Pixel-Event, -Event-Phone): the picture, the text, its 2 to 4 decisions as cards
  // and who has voted. Every living hero votes by tapping a card; once all have, the most votes win (a tie at
  // random) and the outcome shows on the next screen. A seat's vote is the host's or that seat's controller's.
  // The artboard's board with the two halves is not here: the engine ignores darts in an event and takes
  // the vote as an action, so the cards are the vote and are labelled Option n, never a half of the board.
  import type { DungeonGame, UserAction } from '$lib/api/game-ws'
  import { choosesFor, outcomeText } from '$lib/dungeon/battle'
  import { costOf, EVENTS, isEventId } from '$shared/dungeon/content/events'
  import { classOf } from '$lib/dungeon/view'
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
  const event = $derived(game.event && isEventId(game.event.id) ? EVENTS[game.event.id] : null)
  const votes = $derived(game.event?.votes ?? [])
  const voters = $derived(game.heroes.filter(h => h.hp > 0).map(h => h.seat))
  // The seats this viewer still has to vote for: the first one votes with the cards
  const mine = $derived(voters.filter(seat => votes[seat] === null && choosesFor(seat, { mySeats, host, viewOnly })))
  const voting = $derived(mine.includes(game.currentPlayer) ? game.currentPlayer : mine.at(0))
  const voted = $derived(voters.filter(s => votes[s] !== null).length)
  const most = $derived(Math.max(0, ...(event?.decisions ?? []).map((_, d) => voters.filter(s => votes[s] === d).length)))
</script>

{#if event}
  <main
    class="flex min-h-0 grow flex-col gap-3 overflow-y-auto bg-dg-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-dg-text md:p-5 portrait:gap-2 portrait:overflow-hidden portrait:p-2 lg:landscape:grid lg:landscape:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:landscape:gap-5 lg:landscape:overflow-hidden"
    data-testid="dungeon-event"
  >
    <div class="flex flex-col gap-3.5 portrait:gap-2 lg:min-h-0 lg:landscape:overflow-y-auto">
      <RoomStage
        class="h-[220px] shrink-0 md:h-[320px] lg:h-[420px] [--stage-h:clamp(80px,12dvh,200px)] portrait:h-(--stage-h) portrait:md:h-(--stage-h) portrait:lg:h-(--stage-h)"
        label="Event room: a stone well in front of the party"
        heroes={game.heroes}
        prop="well"
        propScale={1.5}
        glow="111,98,133"
      />
      <section
        class="flex shrink-0 flex-col gap-2.5 rounded-xl border border-dg-dim bg-[#0e0a14] px-5 py-4 md:px-[22px] md:py-[18px] portrait:gap-1 portrait:px-3 portrait:py-2"
        aria-label="Event: {event.title}"
      >
        <h2 class="font-display text-xl font-bold uppercase tracking-wider text-dg-gold portrait:text-base/tight">
          <Tip entry={termEntry('roomEvent')}>Event · {event.title}</Tip>
        </h2>
        <p class="text-base md:text-lg portrait:text-sm">{event.text}</p>
      </section>
      <ul class="flex shrink-0 flex-col gap-3 p-0 md:flex-row portrait:grid portrait:grid-cols-2 portrait:gap-2">
        {#each event.decisions as d, decision (d.label)}
          {@const who = voters.filter(s => votes[s] === decision)}
          {@const leading = who.length > 0 && who.length === most}
          {@const short = costOf(d) > game.gold}
          <li class="flex min-w-0 flex-1" data-testid="decision">
            <button
              type="button"
              disabled={voting === undefined || short}
              onclick={() => voting !== undefined && send({ type: 'dungeon_vote', seat: voting, decision })}
              class="flex min-h-[150px] w-full min-w-0 flex-col gap-2.5 rounded-xl p-4 text-left portrait:min-h-0 portrait:gap-1 portrait:p-2.5 enabled:cursor-pointer enabled:hover:-translate-y-0.5 enabled:focus-visible:outline-2 enabled:focus-visible:outline-dg-gold md:min-h-[200px] md:px-[18px] {leading
                ? 'border-2 border-dg-gold bg-[#2c2410]'
                : 'border border-dg-dim bg-dg-raised'} items-start"
            >
              <span
                class="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider portrait:[@media(max-height:739px)]:hidden {leading
                  ? 'text-dg-gold'
                  : 'text-dg-muted'}"
              >
                Option {decision + 1}
              </span>
              <span class="font-display text-2xl/tight font-bold uppercase tracking-wider portrait:text-base/tight">{d.label}</span>
              <span class="text-sm text-dg-muted portrait:text-xs/tight"
                >{short ? `The party has only ${game.gold} gold.` : outcomeText(d.outcomes, game.itemNames)}</span
              >
              {#if who.length}
                <span class="mt-auto flex flex-col gap-1.5 items-start">
                  <span class="font-display text-xs font-bold uppercase tracking-wider {leading ? 'text-dg-gold' : 'text-dg-muted'}"
                    >{leading ? 'Leading · ' : ''}{who.length} {who.length === 1 ? 'vote' : 'votes'}</span
                  >
                  <span class="flex gap-1">
                    {#each who as s (s)}
                      {@const c = classOf(game.heroes[s])}
                      <span
                        class="flex h-[34px] w-9 items-center justify-center overflow-hidden rounded-lg border border-dg-line bg-dg-bg"
                        title={names[s]}
                      >
                        {#if c}<PixelSprite id={c} scale={2} />{/if}
                      </span>
                    {/each}
                  </span>
                </span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    </div>
    <aside class="flex flex-col gap-3 portrait:gap-1.5 lg:min-h-0" aria-label="Vote">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="font-display text-xl font-bold uppercase tracking-wider text-dg-gold portrait:text-base">
          <Tip entry={termEntry('roomEvent')}>Vote · What do you do?</Tip>
        </h3>
        <span class="text-sm text-dg-muted portrait:text-xs"
          >{voted} of {voters.length} voted{voting !== undefined ? ' · ' : ''}<span class="text-dg-text"
            >{voting !== undefined ? `${names[voting]} votes` : voted < voters.length ? ' · waiting for the party' : ''}</span
          ></span
        >
      </div>
      <ul
        class="flex flex-col gap-2 rounded-xl border border-dg-line bg-dg-panel p-3 portrait:grid portrait:grid-cols-2 portrait:gap-1 portrait:p-2"
      >
        {#each voters as seat (seat)}
          {@const c = classOf(game.heroes[seat])}
          <li class="flex min-w-0 items-center gap-3 portrait:gap-1.5">
            <span class="flex h-[34px] w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dg-line bg-dg-bg">
              {#if c}<PixelSprite id={c} scale={2} />{/if}
            </span>
            <span class="truncate font-display text-base font-bold uppercase tracking-wider portrait:text-sm">{names[seat]}</span>
            <span class="ml-auto truncate text-sm portrait:text-xs {votes[seat] !== null ? 'text-dg-gold' : 'text-dg-muted'}">
              {votes[seat] !== null ? `Voted: ${event.decisions[votes[seat]].label}` : seat === voting ? 'Voting now' : 'Waiting'}
            </span>
          </li>
        {/each}
      </ul>
      <p class="text-sm text-dg-muted portrait:sr-only">Tap a card to vote. Most votes win; a tie is decided at random.</p>
    </aside>
  </main>
{/if}
