<script lang="ts">
  // The bomb went off (artboard FX-Defuse-Boom): a fireball with two shock rings, smoke and debris over a
  // shaking screen, BOOM slamming in letter by letter, the line and the card: the wire, wires cut, darts, busts.
  import type { Callout } from '$lib/callouts'

  let { callout, lite = false }: { callout: Extract<Callout, { kind: 'boom' }>; lite?: boolean } = $props()

  // Fixed spots, so every boom looks the same: smoke puffs [size, x, y, delay] and debris [w, h, colour, x, y, turn, delay]
  const SMOKE = [
    [195, -244, 46, 0.19],
    [205, -131, -70, 0.25],
    [166, 191, -204, 0.01],
    [260, -127, -52, 0.15],
    [197, 148, 14, 0.3],
    [249, -147, -181, 0.01],
    [220, 230, 90, 0.12],
  ]
  const DEBRIS: [number, number, string, number, number, number, number][] = [
    [18, 6, '#ffb36b', 46, 485, 70, 0.08],
    [10, 14, '#2a2d27', 246, 86, 228, 0.03],
    [10, 14, '#7d1f18', 561, -12, 408, 0.1],
    [10, 14, '#55594f', 40, 284, -869, 0.08],
    [14, 8, '#2a2d27', 686, 233, 697, 0],
    [10, 14, '#55594f', 373, -337, 714, 0.11],
    [10, 14, '#f3c76a', -610, 379, 899, 0.04],
    [18, 6, '#55594f', 562, 103, -7, 0.09],
    [10, 14, '#ffb36b', 325, -334, -182, 0.06],
    [18, 6, '#55594f', -342, 179, -842, 0.1],
    [14, 8, '#55594f', -605, -130, 442, 0.03],
    [18, 6, '#ff5a4f', 308, -437, -771, 0.06],
    [18, 6, '#ff5a4f', -366, -349, -60, 0.11],
  ]
  const LETTERS: [string, number][] = [
    ['B', -4],
    ['O', 3],
    ['O', -2],
    ['M', 4],
  ]
</script>

<div class="absolute inset-0" role="alert" aria-label="Boom. The bomb went off on wire {callout.wire}.">
  <div class="bg ex-bg"></div>
  <div class="shake ex-shake">
    <div class="ball ex-ball"></div>
    {#each [0, 0.12] as d (d)}<span class="ring ex-ring moves" style:animation-delay="{d}s"></span>{/each}
    {#if !lite}
      {#each SMOKE as [size, x, y, d], i (i)}
        <span class="smoke ex-smoke" style="--s:{size};--x:{x};--y:{y};animation-delay:{d}s"></span>
      {/each}
    {/if}
    {#each DEBRIS as [w, h, c, x, y, r, d], i (i)}
      <span class="deb ex-deb moves" style="--w:{w};--h:{h};background:{c};--x:{x};--y:{y};--r:{r}deg;animation-delay:{d}s"></span>
    {/each}
    <div class="stack">
      <span class="word">
        {#each LETTERS as [ch, tilt], i (i)}<span class="ex-l" style="animation-delay:{i * 0.06}s;--t:{tilt}deg">{ch}</span>{/each}
      </span>
      <span class="sub ex-sub">The bomb went off</span>
      <div class="card ex-card">
        <span class="col">
          <b class="big">Wire {callout.wire} of {callout.of}</b>
          <span class="line">{callout.line}</span>
        </span>
        <span class="rule"></span>
        {#each [['Wires cut', callout.cut], ['Darts', callout.darts], ['Busts', callout.busts]] as const as [label, value] (label)}
          <span class="stat"><span class="label">{label}</span><b>{value}</b></span>
        {/each}
      </div>
    </div>
  </div>
  <div class="flash ex-flash moves"></div>
  <span class="skip ex-card">Tap anywhere for the result</span>
</div>

<style>
  .bg {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 46%, rgba(70, 16, 10, 0.94), rgba(10, 6, 5, 0.96) 65%);
  }
  .shake,
  .flash {
    position: absolute;
    inset: 0;
  }
  .flash {
    background: #fff6e6;
  }
  .ball,
  .ring,
  .smoke,
  .deb {
    position: absolute;
    left: 50%;
    top: 46%;
    border-radius: 50%;
  }
  .ball {
    width: calc(900 * var(--u));
    height: calc(900 * var(--u));
    margin: calc(-450 * var(--u)) 0 0 calc(-450 * var(--u));
    background: radial-gradient(
      circle,
      #fff6c8 0%,
      #ffd36b 14%,
      #ff8a3d 30%,
      #ff5a4f 46%,
      rgba(140, 30, 20, 0.6) 60%,
      rgba(60, 14, 10, 0) 72%
    );
  }
  .ring {
    width: calc(280 * var(--u));
    height: calc(280 * var(--u));
    margin: calc(-140 * var(--u)) 0 0 calc(-140 * var(--u));
    border: calc(6 * var(--u)) solid #ffb36b;
  }
  .smoke {
    width: calc(var(--s) * var(--u));
    height: calc(var(--s) * var(--u));
    margin: calc(var(--s) * -0.5 * var(--u)) 0 0 calc(var(--s) * -0.5 * var(--u));
    background: radial-gradient(circle, #3a3632, #1c1a18 70%);
    filter: blur(18px);
    opacity: 0;
  }
  .deb {
    width: calc(var(--w) * var(--u));
    height: calc(var(--h) * var(--u));
    border-radius: 2px;
    opacity: 0;
  }
  .stack {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(14 * var(--u));
  }
  .word {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(300 * var(--u));
    line-height: 0.82;
    color: #fff1e6;
    text-shadow:
      0 0 50px rgba(255, 90, 79, 0.9),
      0 10px 0 #7d1f18;
    white-space: nowrap;
  }
  .sub {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(64 * var(--u));
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #ffb4ad;
  }
  .card {
    margin-top: calc(12 * var(--u));
    display: flex;
    align-items: center;
    gap: calc(26 * var(--u));
    padding: calc(16 * var(--u)) calc(28 * var(--u));
    border-radius: calc(18 * var(--u));
    background: rgba(21, 15, 13, 0.92);
    border: 1px solid #5a2a24;
  }
  .col,
  .stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stat {
    align-items: center;
  }
  .big,
  .stat b {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(36 * var(--u));
    line-height: 1;
    text-transform: uppercase;
  }
  .stat b {
    font-size: calc(30 * var(--u));
  }
  .line {
    font-size: max(11px, calc(14 * var(--u)));
    color: var(--color-text-muted);
  }
  .label {
    font-size: max(10px, calc(12 * var(--u)));
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #8f9085;
  }
  .rule {
    width: 1px;
    height: calc(48 * var(--u));
    background: #3a2420;
  }
  .ex-bg {
    animation: exBg var(--ms) linear both;
  }
  .ex-flash {
    animation: exFlash var(--ms) ease-out both;
  }
  .ex-ball {
    animation: exBall var(--ms) cubic-bezier(0.1, 0.8, 0.3, 1) both;
  }
  .ex-ring {
    animation: exRing var(--ms) ease-out both;
  }
  .ex-smoke {
    animation: exSmoke var(--ms) ease-out both;
  }
  .ex-deb {
    animation: exDeb var(--ms) cubic-bezier(0.1, 0.7, 0.3, 1) both;
  }
  .ex-shake {
    animation: exShake var(--ms) linear both;
  }
  .ex-l {
    display: inline-block;
    animation: exL var(--ms) cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .ex-sub {
    animation: exSub var(--ms) ease-out both;
  }
  .ex-card {
    animation: exCard var(--ms) ease-out both;
  }
  @keyframes exBg {
    0% {
      opacity: 0;
    }
    4%,
    90% {
      opacity: 1;
    }
    98%,
    100% {
      opacity: 0;
    }
  }
  @keyframes exFlash {
    0%,
    2% {
      opacity: 0;
    }
    4% {
      opacity: 0.9;
    }
    14%,
    100% {
      opacity: 0;
    }
  }
  @keyframes exBall {
    0%,
    3% {
      opacity: 0;
      transform: scale(0.05);
    }
    9% {
      opacity: 1;
      transform: scale(1);
    }
    30% {
      opacity: 0.55;
      transform: scale(1.15);
    }
    60%,
    100% {
      opacity: 0;
      transform: scale(1.25);
    }
  }
  @keyframes exRing {
    0%,
    4% {
      opacity: 0;
      transform: scale(0.2);
    }
    6% {
      opacity: 1;
    }
    26%,
    100% {
      opacity: 0;
      transform: scale(6);
    }
  }
  @keyframes exSmoke {
    0%,
    6% {
      opacity: 0;
      transform: translate(0, 0) scale(0.4);
    }
    16% {
      opacity: 0.85;
    }
    70% {
      opacity: 0.6;
    }
    92%,
    100% {
      opacity: 0;
      transform: translate(calc(var(--x) * var(--u)), calc(var(--y) * var(--u))) scale(1.6);
    }
  }
  @keyframes exDeb {
    0%,
    4% {
      opacity: 0;
      transform: translate(0, 0) rotate(0);
    }
    6% {
      opacity: 1;
    }
    40%,
    100% {
      opacity: 0;
      transform: translate(calc(var(--x) * var(--u)), calc(var(--y) * var(--u))) rotate(var(--r));
    }
  }
  @keyframes exShake {
    0%,
    4% {
      transform: none;
    }
    6% {
      transform: translate(-16px, -8px);
    }
    8% {
      transform: translate(12px, 10px);
    }
    10% {
      transform: translate(-6px, 4px);
    }
    12%,
    100% {
      transform: none;
    }
  }
  @keyframes exL {
    0%,
    12% {
      opacity: 0;
      transform: scale(2.6) rotate(var(--t));
    }
    17% {
      opacity: 1;
      transform: scale(0.92) rotate(var(--t));
    }
    21%,
    88% {
      opacity: 1;
      transform: rotate(var(--t));
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes exSub {
    0%,
    24% {
      opacity: 0;
      transform: translateY(24px);
    }
    32%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes exCard {
    0%,
    34% {
      opacity: 0;
      transform: translateY(30px);
    }
    42%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
</style>
