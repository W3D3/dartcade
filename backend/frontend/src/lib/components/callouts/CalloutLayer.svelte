<script lang="ts">
  // Plays the callouts (lib/callouts.ts) over the match screen and the big screen: each once, for the snapshot
  // step that reveals it, never on the first snapshot it sees. A tap ends it and goes no further, so it never
  // enters a dart or presses a button below; darts from the board keep coming in behind it.
  import { untrack } from 'svelte'
  import { CALLOUT_MS, calloutFor, calloutOn, type Callout } from '$lib/callouts'
  import type { GameSettings } from '$lib/gameSettings'
  import type { Snapshot } from '$lib/ws'
  import Callout180 from './Callout180.svelte'
  import CalloutLeg from './CalloutLeg.svelte'
  import CalloutMatch from './CalloutMatch.svelte'
  import CalloutBoom from './CalloutBoom.svelte'
  import CalloutDefused from './CalloutDefused.svelte'

  let {
    snapshot,
    settings,
    lite = false,
  }: {
    snapshot: Snapshot
    settings: Pick<GameSettings, 'callout180' | 'calloutLeg' | 'calloutMatch'>
    /** The big screen: no blur behind, fewer particles. */
    lite?: boolean
  } = $props()

  let prev: Snapshot | null = null
  let playing = $state<{ callout: Callout; id: number } | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let plays = 0

  function stop() {
    clearTimeout(timer)
    playing = null
  }

  $effect(() => {
    const next = snapshot
    const callout = calloutFor(prev, next)
    prev = next
    if (!callout || !untrack(() => calloutOn(callout, settings))) return
    clearTimeout(timer)
    playing = { callout, id: ++plays }
    timer = setTimeout(stop, CALLOUT_MS[callout.kind])
  })
  $effect(() => () => clearTimeout(timer))
</script>

<svelte:window onkeydown={playing ? (e: KeyboardEvent) => e.key === 'Escape' && stop() : undefined} />

{#if playing}
  {#key playing.id}
    <!-- Escape ends it for the keyboard; the tap is for everyone else -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="layer" style="--ms:{CALLOUT_MS[playing.callout.kind]}ms" data-callout={playing.callout.kind} onclick={stop}>
      {#if playing.callout.kind === 'max'}
        <Callout180 callout={playing.callout} {lite} />
      {:else if playing.callout.kind === 'leg'}
        <CalloutLeg callout={playing.callout} {lite} />
      {:else if playing.callout.kind === 'match'}
        <CalloutMatch callout={playing.callout} {lite} />
      {:else if playing.callout.kind === 'defused'}
        <CalloutDefused callout={playing.callout} {lite} />
      {:else}
        <CalloutBoom callout={playing.callout} {lite} />
      {/if}
    </div>
  {/key}
{/if}

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 80;
    overflow: hidden;
    cursor: pointer;
    /* The artboards' pixels at 1440x900; a phone gets about the phone artboards' 0.42 */
    --u: min(1px, calc(100vw / 930), calc(100vh / 900));
  }
  /* Each callout's hint, bottom right */
  .layer :global(.skip) {
    position: absolute;
    right: calc(24 * var(--u));
    bottom: calc(22 * var(--u));
    font-size: max(11px, calc(13 * var(--u)));
    color: var(--color-text-dim);
    letter-spacing: 0.04em;
  }
  /* No movement: each callout's last frame, faded in and out; what only moves (sparks, confetti) is left out */
  @media (prefers-reduced-motion: reduce) {
    .layer :global(*) {
      animation: none !important;
    }
    /* Each piece fades, not the layer: a fading layer would leave the backdrop blur nothing to blur */
    .layer > :global(*) > :global(*) {
      animation: fade var(--ms) linear both !important;
    }
    .layer :global(.moves) {
      display: none;
    }
  }
  @keyframes fade {
    0%,
    100% {
      opacity: 0;
    }
    10%,
    88% {
      opacity: 1;
    }
  }
</style>
