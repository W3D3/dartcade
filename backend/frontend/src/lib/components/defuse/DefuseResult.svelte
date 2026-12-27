<!--
  A finished bomb (Defuse-Defused, Defuse-Boom): the headline, the bomb as it ended, the tiles (time left
  or the best, wires cut, darts, busts) and beside them every wire: defused, who cut it and how long it
  took; boom, its rule and how far each got, then where the time went. Every seat shares the result.
-->
<script lang="ts">
  import type { DefuseGame } from '$lib/api/game-ws'
  import type { Who } from '$lib/face'
  import type { WinButton } from '$lib/winScreen'
  import DefuseBomb from './DefuseBomb.svelte'
  import { bestStat } from '$lib/p121/best'
  import { DIFFICULTY_LABEL, FINISH_LABEL, WIRE_INK } from '$lib/defuse/view'
  import { extremes, leftLine, timeWent, wireTimes } from '$lib/defuse/result'
  import { fmtClock } from '$lib/missions/view'
  import { sum } from '$shared/math'

  let {
    game,
    who,
    primary,
    secondary = null,
  }: { game: DefuseGame; who: Who[]; primary: WinButton; secondary?: WinButton | null } = $props()

  const defused = $derived(game.outcome === 'defused')
  const coop = $derived(game.order.length > 1)
  const times = $derived(wireTimes(game))
  const went = $derived(timeWent(game))
  const mark = $derived(extremes(times, game.wires))
  const darts = $derived(sum(game.totalDarts))
  const cut = $derived(game.wires.filter(w => w.cut).length)
  const last = $derived(game.wires.at(-1))
  const lastBy = $derived(last?.cutBy === null || last?.cutBy === undefined ? null : (who[last.cutBy]?.name ?? null))
  const boomWire = $derived(game.boom === null ? null : game.wires[game.boom.wire])
  const preset = $derived(game.cfg.difficulty === 'custom' ? null : game.cfg.difficulty)
  const best = $derived(preset ? bestStat('defuse', `${preset}TimeLeftMs`) : null)
  $effect(() => {
    void best?.refresh()
  })
  const tile = 'px-[18px] py-[14px] rounded-[14px] border border-line bg-surface-panel flex flex-col gap-1'
</script>

{#snippet stat(label: string, value: string, note = '')}
  <div class={tile}>
    <span class="text-caption font-semibold label-caps text-text-dim">{label}</span>
    <span class="flex items-baseline gap-2"
      ><span class="type-checkout text-text">{value}</span>{#if note}<span class="text-small text-text-dim">{note}</span>{/if}</span
    >
  </div>
{/snippet}

<main class="grow min-h-0 overflow-y-auto box-border px-4 py-5 lg:px-14 lg:pt-6 lg:pb-5 flex flex-col gap-[18px]">
  <div class="flex flex-col items-center gap-1 text-center">
    {#if defused}
      <span class="text-small font-bold label-caps text-accent">{coop && lastBy ? `${lastBy} cut the last wire` : 'Last wire cut'}</span>
      <h2 class="type-page-title">Bomb defused</h2>
      <span class="text-body-lg text-text-muted">{leftLine(game.timeLeftMs ?? 0)}{coop ? ' · everyone wins together' : ''}</span>
    {:else}
      <span class="text-small font-bold label-caps text-live-text"
        >The clock hit 0:00{game.boom ? ` on wire ${game.boom.wire + 1}` : ''}</span
      >
      <h2 class="type-page-title">Boom</h2>
      <span class="text-body-lg text-text-muted"
        >{cut} of {game.wires.length} wires cut{boomWire && game.boom
          ? ` · wire ${game.boom.wire + 1} was on ${game.boom.left} of ${boomWire.number} · needs ${boomWire.finish === 'any' ? 'any dart' : `a ${boomWire.finish}`}`
          : ''}</span
      >
    {/if}
  </div>

  <div class="grow min-h-0 flex flex-col lg:flex-row gap-8">
    <section class="flex-1 min-w-0 flex flex-col gap-[14px] justify-center">
      <div class="flex justify-center max-h-[440px]"><DefuseBomb {game} ms={game.timeLeftMs ?? 0} class="w-full" /></div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {#if defused}
          {@render stat(
            'Time left',
            fmtClock(game.timeLeftMs ?? 0),
            preset && $best ? `best ${DIFFICULTY_LABEL[preset]}: ${fmtClock($best.value)}` : '',
          )}
        {/if}
        {@render stat('Wires cut', `${cut}/${game.wires.length}`)}
        {@render stat('Darts', String(darts), coop && game.order.length > 0 ? `${(darts / game.order.length).toFixed(1)} each` : '')}
        {@render stat('Busts', String(game.busts))}
        {#if !defused && preset}
          {@render stat(`Best · ${DIFFICULTY_LABEL[preset]}`, $best ? fmtClock($best.value) : '–', $best ? 'left' : '')}
        {/if}
      </div>
    </section>

    <aside class="w-full lg:w-[420px] shrink-0 flex flex-col gap-[14px]">
      <section
        aria-label={defused ? 'Who cut which wire' : 'The wires'}
        class="px-[18px] py-[14px] rounded-2xl bg-surface-panel border border-line"
      >
        <div class="flex justify-between text-caption label-caps text-text-dim pb-1">
          <span>{defused ? 'Wire · cut by' : 'Wire'}</span><span>Time on wire</span>
        </div>
        {#each game.wires as w, i (i)}
          <div class="grid grid-cols-[26px_44px_1fr_auto_44px] items-center gap-[10px] h-9 border-b border-line last:border-b-0 text-body">
            <span
              class="size-[22px] rounded-full text-accent-fg flex items-center justify-center font-display font-bold text-small"
              style:background={WIRE_INK[w.colour].main}>{i + 1}</span
            >
            <span class="font-display font-bold text-xl">{w.number}</span>
            {#if defused}
              <span class="text-ink-2 truncate">{w.cutBy === null ? '' : (who[w.cutBy]?.name ?? '')}</span>
              <span></span>
            {:else}
              <span class="text-ink-2 truncate">{FINISH_LABEL[w.finish]}</span>
              <span
                class="text-small whitespace-nowrap {w.cut
                  ? 'text-accent'
                  : i === game.boom?.wire
                    ? 'text-live-text font-semibold'
                    : 'text-text-dim'}">{w.cut ? 'Cut' : i === game.boom?.wire ? `Not cut · ${game.boom.left} left` : 'Not reached'}</span
              >
            {/if}
            <span
              class="text-right font-mono text-small {i === mark.fastest
                ? 'text-accent font-semibold'
                : i === mark.slowest
                  ? 'text-live-text font-semibold'
                  : 'text-text-dim'}"
              title={i === mark.fastest ? 'Fastest wire' : i === mark.slowest ? 'Slowest wire' : undefined}
              >{times[i] === null ? '' : fmtClock(times[i] ?? 0)}</span
            >
          </div>
        {/each}
      </section>
      {#if !defused && (went.cut || went.boom)}
        <section
          aria-label="Where the time went"
          class="px-[18px] py-[14px] rounded-2xl bg-surface-panel border border-line flex flex-col gap-2"
        >
          <span class="text-caption label-caps text-text-dim">Where the time went</span>
          {#if went.cut}<span class="text-body text-ink-2">{went.cut}</span>{/if}
          {#if went.boom}<span class="text-body text-live-text">{went.boom}</span>{/if}
        </section>
      {/if}
      <p class="text-small text-text-dim">
        {preset ? 'Not counted in stats or rating · personal bests are kept per preset' : 'Saved to History · not counted in stats'}
      </p>
      <div class="mt-auto flex gap-3">
        {#if secondary}
          <button type="button" class="h-12 px-4 rounded-md border border-line-strong text-text" onclick={secondary.onclick}
            >{secondary.label}</button
          >
        {/if}
        <button type="button" class="ml-auto h-12 px-5 rounded-md bg-accent text-accent-fg font-semibold" onclick={primary.onclick}
          >{primary.label}</button
        >
      </div>
    </aside>
  </div>
</main>
