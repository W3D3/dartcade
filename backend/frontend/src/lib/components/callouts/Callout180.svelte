<script lang="ts">
  // The 180 callout (artboards FX-180, FX-180-Phone): three T20 cards stamp in while 60 and 120 count up, the
  // big 180 slams in with a shake, sparks and glow, then the words. The game keeps running behind it.
  import type { Callout } from '$lib/callouts'
  import { ordinal } from '$lib/fmt'

  let { callout, lite = false }: { callout: Extract<Callout, { kind: 'max' }>; lite?: boolean } = $props()

  // `lite` (the big screen, often a Raspberry Pi): fewer sparks
  // svelte-ignore state_referenced_locally
  const n = lite ? 12 : 28
  const sparks = Array.from({ length: n }, (_, i) => ({ a: (i * 360) / n, long: i % 2 === 0, light: i % 3 === 0, delay: (i % 4) * 0.03 }))
</script>

<div class="absolute inset-0" role="alert" aria-label="One hundred and eighty! {callout.name}.">
  <div class="bg tb-bg" class:lite></div>
  <div class="glow tb-glow"></div>
  <div class="tb-shake absolute inset-0">
    <div class="sparks">
      {#each sparks as s, i (i)}
        <span class="spark tb-spark moves" class:long={s.long} class:light={s.light} style="--a:{s.a}deg; animation-delay:{s.delay}s"
        ></span>
      {/each}
    </div>
    <div class="stack">
      <div class="counts">
        <span class="count tb-c0 moves">60</span>
        <span class="count tb-c1 moves">120</span>
        <span class="big tb-big">180</span>
      </div>
      <div class="cards">
        <span class="card tb-d0"><b>T20</b><small>60</small></span>
        <span class="card tb-d1"><b>T20</b><small>60</small></span>
        <span class="card tb-d2"><b>T20</b><small>60</small></span>
      </div>
      <span class="words tb-words">One hundred and eighty!</span>
      <span class="info tb-info">
        <b>{callout.name}</b> · {ordinal(callout.nth)} 180 this match · {callout.from} → {callout.to}
      </span>
    </div>
  </div>
  <span class="skip tb-info">Keeps playing in the background · tap to dismiss</span>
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
  .glow {
    position: absolute;
    left: 50%;
    top: 46%;
    width: calc(900 * var(--u));
    height: calc(900 * var(--u));
    translate: -50% -50%;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(198, 242, 78, 0.35), rgba(198, 242, 78, 0) 60%);
    opacity: 0;
  }
  .sparks {
    position: absolute;
    left: 0;
    right: 0;
    top: 46%;
    height: 0;
  }
  .spark {
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(6 * var(--u));
    height: calc(46 * var(--u));
    margin-left: calc(-3 * var(--u));
    margin-top: calc(-46 * var(--u));
    border-radius: calc(3 * var(--u));
    transform-origin: 50% 100%;
    opacity: 0;
    background: var(--color-accent);
    --d: calc(360 * var(--u));
  }
  .spark.long {
    height: calc(70 * var(--u));
    margin-top: calc(-70 * var(--u));
    --d: calc(470 * var(--u));
  }
  .spark.light {
    background: #f4ffd0;
  }
  .stack {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(18 * var(--u));
  }
  .counts {
    position: relative;
    height: calc(300 * var(--u));
    width: 100%;
  }
  .count,
  .big {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-display);
    font-weight: 700;
    line-height: 1;
  }
  .count {
    font-size: calc(200 * var(--u));
    color: var(--color-text);
    opacity: 0;
  }
  .big {
    font-size: calc(340 * var(--u));
    letter-spacing: -0.02em;
    color: var(--color-accent);
    text-shadow: 0 0 calc(60 * var(--u)) rgba(198, 242, 78, 0.55);
  }
  .cards {
    display: flex;
    gap: calc(12 * var(--u));
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: calc(150 * var(--u));
    height: calc(110 * var(--u));
    border-radius: calc(16 * var(--u));
    background: var(--color-accent);
    color: var(--color-accent-fg);
  }
  .card b {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(58 * var(--u));
    line-height: 0.9;
  }
  .card small {
    font-size: max(10px, calc(12 * var(--u)));
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  .words {
    margin-top: calc(6 * var(--u));
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(64 * var(--u));
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-text);
    white-space: nowrap;
  }
  .info {
    font-size: max(12px, calc(18 * var(--u)));
    color: var(--color-ink-2);
    text-align: center;
    padding-inline: 16px;
  }
  .info b {
    color: var(--color-text);
  }

  /* The artboard's keyframes, played once (the board loops them) */
  .tb-bg {
    animation: tbBg 4.6s linear both;
  }
  .tb-d0 {
    animation: tbDart0 4.6s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .tb-d1 {
    animation: tbDart1 4.6s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .tb-d2 {
    animation: tbDart2 4.6s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .tb-c0 {
    animation: tbCount0 4.6s ease-out both;
  }
  .tb-c1 {
    animation: tbCount1 4.6s ease-out both;
  }
  .tb-big {
    animation: tbBig 4.6s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .tb-shake {
    animation: tbShake 4.6s linear both;
  }
  .tb-words {
    animation: tbWords 4.6s ease-out both;
  }
  .tb-spark {
    animation: tbSpark 4.6s cubic-bezier(0.1, 0.7, 0.3, 1) both;
  }
  .tb-glow {
    animation: tbGlow 4.6s ease-out both;
  }
  .tb-info {
    animation: tbInfo 4.6s ease-out both;
  }
  @keyframes tbBg {
    0% {
      opacity: 0;
    }
    4%,
    88% {
      opacity: 1;
    }
    97%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbDart0 {
    0%,
    4% {
      opacity: 0;
      transform: translateY(-60px) scale(1.6);
    }
    8% {
      opacity: 1;
      transform: scale(0.94);
    }
    10%,
    86% {
      opacity: 1;
      transform: none;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbCount0 {
    0% {
      opacity: 0;
    }
    7% {
      opacity: 0;
      transform: scale(1.3);
    }
    9% {
      opacity: 1;
      transform: none;
    }
    14% {
      opacity: 1;
    }
    15%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbDart1 {
    0%,
    11% {
      opacity: 0;
      transform: translateY(-60px) scale(1.6);
    }
    15% {
      opacity: 1;
      transform: scale(0.94);
    }
    17%,
    86% {
      opacity: 1;
      transform: none;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbCount1 {
    0% {
      opacity: 0;
    }
    14% {
      opacity: 0;
      transform: scale(1.3);
    }
    16% {
      opacity: 1;
      transform: none;
    }
    21% {
      opacity: 1;
    }
    22%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbDart2 {
    0%,
    18% {
      opacity: 0;
      transform: translateY(-60px) scale(1.6);
    }
    22% {
      opacity: 1;
      transform: scale(0.94);
    }
    24%,
    86% {
      opacity: 1;
      transform: none;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbBig {
    0%,
    24% {
      opacity: 0;
      transform: scale(2.4);
    }
    29% {
      opacity: 1;
      transform: scale(0.92);
    }
    33%,
    86% {
      opacity: 1;
      transform: none;
    }
    94%,
    100% {
      opacity: 0;
      transform: scale(1.1);
    }
  }
  @keyframes tbShake {
    0%,
    28% {
      transform: none;
    }
    29% {
      transform: translate(-14px, 6px);
    }
    30% {
      transform: translate(12px, -8px);
    }
    31% {
      transform: translate(-8px, -4px);
    }
    32% {
      transform: translate(6px, 6px);
    }
    33% {
      transform: translate(-3px, 2px);
    }
    34%,
    100% {
      transform: none;
    }
  }
  @keyframes tbWords {
    0%,
    34% {
      opacity: 0;
      transform: translateY(24px);
    }
    42%,
    86% {
      opacity: 1;
      transform: none;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbSpark {
    0%,
    28% {
      opacity: 0;
      transform: rotate(var(--a)) translateY(0) scaleY(0.2);
    }
    30% {
      opacity: 1;
      transform: rotate(var(--a)) translateY(calc(var(--d) * -0.4)) scaleY(1);
    }
    46%,
    100% {
      opacity: 0;
      transform: rotate(var(--a)) translateY(calc(var(--d) * -1)) scaleY(0.3);
    }
  }
  @keyframes tbGlow {
    0%,
    27% {
      opacity: 0;
    }
    30% {
      opacity: 1;
    }
    60%,
    86% {
      opacity: 0.55;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
  @keyframes tbInfo {
    0%,
    42% {
      opacity: 0;
    }
    50%,
    86% {
      opacity: 1;
    }
    94%,
    100% {
      opacity: 0;
    }
  }
</style>
