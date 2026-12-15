<script lang="ts">
  // Game shot and the nth leg (artboards FX-Leg, FX-Leg-Phone): a lime band wipes in, GAME SHOT slams onto it,
  // "and the 3rd leg" rises below, then the checkout, its darts and the legs with the new leg's dot popping.
  import type { Callout } from '$lib/callouts'
  import { ordinal } from '$lib/fmt'
  import { isPhone } from '$lib/viewport'

  let { callout, lite = false }: { callout: Extract<Callout, { kind: 'leg' }>; lite?: boolean } = $props()
</script>

<div
  class="absolute inset-0"
  role="alert"
  aria-label="Game shot and the {ordinal(callout.leg)} leg. {callout.name} checks out {callout.checkout}."
>
  <div class="bg lg-bg" class:lite></div>
  <div class="stack" class:phone={$isPhone}>
    <div class="band lg-band">
      <span class="sweep lg-sweep"></span>
      <span class="slam lg-slam"
        >Game{#if $isPhone}<br />{:else}&nbsp;{/if}shot</span
      >
    </div>
    <span class="sub lg-sub"
      >and the{#if $isPhone}<br />{:else}&nbsp;{/if}<em>{ordinal(callout.leg)}</em> leg</span
    >
    <div class="info lg-info">
      <span><b>{callout.name}</b> checks out <b class="num">{callout.checkout}</b></span>
      <span class="sep">·</span>
      <span>{callout.route.join(' · ')} · {callout.darts} darts</span>
      <span class="sep">·</span>
      <span class="legs">
        Legs <b class="num score">{callout.score}</b>
        <span class="dots">
          {#each { length: callout.firstTo } as _, i (i)}
            <span class="dot" class:won={i < callout.won} class:lg-dot={i === callout.won - 1}></span>
          {/each}
        </span>
      </span>
    </div>
  </div>
  <span class="skip lg-info">Tap anywhere to skip</span>
</div>

<style>
  .bg {
    position: absolute;
    inset: 0;
    background: rgba(8, 9, 7, 0.84);
    backdrop-filter: blur(7px);
  }
  .bg.lite {
    backdrop-filter: none;
    background: rgba(8, 9, 7, 0.9);
  }
  .stack {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(22 * var(--u));
  }
  .band {
    position: relative;
    width: 110%;
    height: calc(250 * var(--u));
    margin-bottom: calc(44 * var(--u));
    background: var(--color-accent);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    transform: skewY(-4deg);
    transform-origin: left;
  }
  /* FX-Leg-Phone: the words on two lines need a taller band */
  .phone .band {
    height: calc(420 * var(--u));
  }
  .phone .sub {
    font-size: calc(110 * var(--u));
  }
  .sweep {
    position: absolute;
    inset: 0;
    background: linear-gradient(100deg, transparent 35%, rgba(255, 255, 255, 0.55) 50%, transparent 65%);
  }
  .slam {
    display: block;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(190 * var(--u));
    line-height: 0.82;
    letter-spacing: -0.01em;
    color: var(--color-accent-fg);
    text-transform: uppercase;
    white-space: nowrap;
    text-align: center;
  }
  .sub {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(84 * var(--u));
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    text-align: center;
    color: var(--color-text);
    white-space: nowrap;
  }
  .sub em {
    font-style: normal;
    color: var(--color-accent);
  }
  .info {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px calc(22 * var(--u));
    padding-inline: 16px;
    font-size: max(12px, calc(20 * var(--u)));
    color: var(--color-ink-2);
  }
  .info b {
    color: var(--color-text);
  }
  .num {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 1.5em;
    color: var(--color-accent) !important;
  }
  .score {
    color: var(--color-text) !important;
  }
  .sep {
    color: #65685f;
  }
  .legs,
  .dots {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .dots {
    gap: 5px;
  }
  .dot {
    width: max(7px, calc(12 * var(--u)));
    height: max(7px, calc(12 * var(--u)));
    border-radius: 50%;
    border: 1.5px solid #6a6e63;
  }
  .dot.won {
    border: 0;
    background: var(--color-accent);
  }

  /* The artboard's keyframes, played once */
  .lg-bg {
    animation: lgBg 4.2s linear both;
  }
  .lg-band {
    animation: lgBand 4.2s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .lg-slam {
    animation: lgSlam 4.2s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .lg-sub {
    animation: lgSub 4.2s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .lg-info {
    animation: lgInfo 4.2s ease-out both;
  }
  .lg-dot {
    animation: lgDot 4.2s cubic-bezier(0.3, 1.6, 0.5, 1) both;
  }
  .lg-sweep {
    animation: lgSweep 4.2s ease-in-out both;
  }
  @keyframes lgBg {
    0% {
      opacity: 0;
    }
    6%,
    88% {
      opacity: 1;
    }
    97%,
    100% {
      opacity: 0;
    }
  }
  @keyframes lgBand {
    0%,
    4% {
      transform: skewY(-4deg) scaleX(0);
    }
    13% {
      transform: skewY(-4deg) scaleX(1.02);
    }
    16%,
    86% {
      transform: skewY(-4deg) scaleX(1);
    }
    94%,
    100% {
      transform: skewY(-4deg) scaleX(0);
      transform-origin: right;
    }
  }
  @keyframes lgSlam {
    0%,
    9% {
      opacity: 0;
      transform: scale(1.5);
    }
    15% {
      opacity: 1;
      transform: scale(0.96);
    }
    19%,
    86% {
      opacity: 1;
      transform: scale(1);
    }
    93%,
    100% {
      opacity: 0;
      transform: scale(1);
    }
  }
  @keyframes lgSub {
    0%,
    19% {
      opacity: 0;
      transform: translateY(30px);
    }
    27%,
    86% {
      opacity: 1;
      transform: none;
    }
    93%,
    100% {
      opacity: 0;
    }
  }
  @keyframes lgInfo {
    0%,
    30% {
      opacity: 0;
      transform: translateY(14px);
    }
    38%,
    86% {
      opacity: 1;
      transform: none;
    }
    93%,
    100% {
      opacity: 0;
    }
  }
  @keyframes lgDot {
    0%,
    40% {
      transform: scale(0);
    }
    46% {
      transform: scale(1.5);
    }
    50%,
    100% {
      transform: scale(1);
    }
  }
  @keyframes lgSweep {
    0%,
    18% {
      transform: translateX(-120%);
    }
    34%,
    100% {
      transform: translateX(120%);
    }
  }
</style>
