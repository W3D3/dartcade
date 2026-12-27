<script lang="ts">
  // The bomb is defused (artboard FX-Defuse-Defused): the timer pops and its colon turns from red to green
  // (STOPPED), lime rays turn behind it, confetti, "Bomb" drops in letter by letter over a shining DEFUSED,
  // then the card: who cut the last wire with which dart, the time left, the wires and the darts.
  import type { Callout } from '$lib/callouts'

  let { callout, lite = false }: { callout: Extract<Callout, { kind: 'defused' }>; lite?: boolean } = $props()

  // Fixed pieces, so every defuse looks the same: [w, h, colour, x, y, turn, delay]
  const CONFETTI: [number, number, string, number, number, number, number][] = [
    [8, 8, '#efeee6', -410, 309, -707, 0.08],
    [6, 18, '#dcff7a', -532, 341, 713, 0.01],
    [12, 10, '#c6f24e', -435, 466, -376, 0.06],
    [10, 16, '#c6f24e', 378, 387, -512, 0.23],
    [12, 10, '#c6f24e', 95, 465, -291, 0.1],
    [10, 16, '#9ec8ff', -133, 243, 55, 0.21],
    [10, 16, '#dcff7a', 223, 281, 465, 0.05],
    [10, 16, '#efeee6', 238, -62, -685, 0.13],
    [8, 8, '#9ec8ff', -458, -77, -327, 0.16],
    [8, 8, '#dcff7a', 444, 431, -636, 0.01],
    [8, 8, '#c6f24e', -515, -11, 458, 0.25],
    [10, 16, '#f3c76a', 284, -211, 476, 0.09],
    [6, 18, '#f3c76a', 259, 391, -91, 0.16],
    [10, 16, '#9ec8ff', 513, 512, 157, 0.12],
    [6, 18, '#efeee6', -342, 384, -370, 0.17],
    [8, 8, '#f3c76a', 167, 126, -474, 0.15],
    [12, 10, '#dcff7a', -311, -190, 359, 0.13],
  ]
  const who = $derived(callout.name ? `${callout.name} cut the last wire` : 'Last wire cut')
</script>

<div class="absolute inset-0" role="alert" aria-label="Bomb defused with {callout.timeLeft} left.">
  <div class="bg df-bg"></div>
  <div class="rays df-rays moves" class:lite></div>
  {#each CONFETTI as [w, h, c, x, y, r, d], i (i)}
    <span class="conf df-conf moves" style="--w:{w};--h:{h};background:{c};--x:{x};--y:{y};--r:{r}deg;animation-delay:{d}s"></span>
  {/each}
  <div class="stack">
    <div class="timer df-timer">
      <div class="screen">
        <span class="time">{callout.timeLeft}</span>
      </div>
      <span class="stopped">STOPPED</span>
    </div>
    <span class="bomb"
      >{#each 'Bomb' as ch, i (i)}<span class="df-l" style:animation-delay="{i * 0.05}s">{ch}</span>{/each}</span
    >
    <span class="defused"><span class="df-shine">Defused</span></span>
    <div class="card df-card">
      <span class="col">
        <b class="big">{who}</b>
        <span class="line">{callout.dart} on wire {callout.wire} · everyone wins</span>
      </span>
      <span class="rule"></span>
      {#each [['Time left', callout.timeLeft], ['Wires', callout.wires], ['Darts', String(callout.darts)]] as const as [label, value] (label)}
        <span class="stat"><span class="label">{label}</span><b>{value}</b></span>
      {/each}
    </div>
  </div>
  <div class="flash df-flash moves"></div>
  <span class="skip df-card">Tap anywhere for the result</span>
</div>

<style>
  .bg,
  .flash {
    position: absolute;
    inset: 0;
  }
  .bg {
    background: radial-gradient(ellipse at 50% 40%, rgba(40, 52, 16, 0.93), rgba(8, 9, 7, 0.95) 62%);
  }
  .flash {
    background: #f4ffd0;
  }
  .rays {
    position: absolute;
    left: 50%;
    top: 40%;
    width: calc(1800 * var(--u));
    height: calc(1800 * var(--u));
    margin: calc(-900 * var(--u)) 0 0 calc(-900 * var(--u));
    border-radius: 50%;
    background: repeating-conic-gradient(from 0deg, rgba(198, 242, 78, 0.16) 0deg 6deg, transparent 6deg 18deg);
    mask: radial-gradient(circle, #000 8%, transparent 62%);
  }
  .rays.lite {
    display: none;
  }
  .conf {
    position: absolute;
    left: 50%;
    top: 40%;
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
    gap: calc(18 * var(--u));
  }
  .timer {
    position: relative;
    padding: calc(18 * var(--u)) calc(34 * var(--u));
    border-radius: calc(20 * var(--u));
    background: linear-gradient(#2a2c28, #121311);
    border: 2px solid #4a4c47;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
  }
  .screen {
    padding: calc(14 * var(--u)) calc(22 * var(--u));
    border-radius: 10px;
    background: #070101;
    border: 2px solid #000;
  }
  .time {
    display: block;
    font-family: 'JetBrains Mono', monospace;
    font-weight: 700;
    font-size: calc(96 * var(--u));
    line-height: 1;
    color: #c6f24e;
    text-shadow: 0 0 12px rgba(198, 242, 78, 0.7);
  }
  .stopped {
    position: absolute;
    left: 50%;
    bottom: calc(-14 * var(--u));
    transform: translateX(-50%);
    height: calc(26 * var(--u));
    padding: 0 calc(12 * var(--u));
    border-radius: 13px;
    background: #c6f24e;
    color: #0f100e;
    font-size: max(10px, calc(12 * var(--u)));
    font-weight: 700;
    letter-spacing: 0.12em;
    display: flex;
    align-items: center;
  }
  .bomb,
  .defused {
    font-family: var(--font-display);
    font-weight: 700;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .bomb {
    margin-top: calc(22 * var(--u));
    font-size: calc(170 * var(--u));
    line-height: 0.82;
    color: #efeee6;
    text-shadow: 0 8px 40px rgba(0, 0, 0, 0.6);
  }
  .defused {
    display: block;
    font-size: calc(130 * var(--u));
    line-height: 0.85;
  }
  .card {
    margin-top: calc(12 * var(--u));
    display: flex;
    align-items: center;
    gap: calc(26 * var(--u));
    padding: calc(16 * var(--u)) calc(28 * var(--u));
    border-radius: calc(18 * var(--u));
    background: rgba(21, 23, 19, 0.92);
    border: 1px solid #44521f;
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
    background: #2e322b;
  }
  .df-bg {
    animation: dfBg var(--ms) linear both;
  }
  .df-flash {
    animation: dfFlash var(--ms) ease-out both;
  }
  .df-timer {
    animation: dfTimer var(--ms) cubic-bezier(0.3, 1.4, 0.5, 1) both;
  }
  .df-rays {
    animation: dfRays var(--ms) linear both;
  }
  .df-l {
    display: inline-block;
    animation: dfL var(--ms) cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .df-shine {
    background: linear-gradient(100deg, #c6f24e 0%, #c6f24e 40%, #f4ffd0 50%, #c6f24e 60%, #c6f24e 100%);
    background-size: 200% 100%;
    background-clip: text;
    color: transparent;
    animation: dfShine var(--ms) ease-in-out both;
  }
  .df-conf {
    animation: dfConf var(--ms) cubic-bezier(0.12, 0.7, 0.3, 1) both;
  }
  .df-card {
    animation: dfCard var(--ms) ease-out both;
  }
  @keyframes dfBg {
    0% {
      opacity: 0;
    }
    5%,
    90% {
      opacity: 1;
    }
    98%,
    100% {
      opacity: 0;
    }
  }
  @keyframes dfFlash {
    0%,
    9% {
      opacity: 0;
    }
    11% {
      opacity: 0.7;
    }
    18%,
    100% {
      opacity: 0;
    }
  }
  @keyframes dfTimer {
    0%,
    2% {
      opacity: 0;
      transform: scale(0.8);
    }
    5%,
    9% {
      opacity: 1;
      transform: none;
    }
    10% {
      opacity: 1;
      transform: scale(1.12);
    }
    13%,
    88% {
      opacity: 1;
      transform: scale(1);
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes dfRays {
    0%,
    10% {
      opacity: 0;
      transform: rotate(0) scale(0.6);
    }
    20% {
      opacity: 0.9;
      transform: rotate(20deg) scale(1);
    }
    90% {
      opacity: 0.9;
      transform: rotate(130deg) scale(1.05);
    }
    100% {
      opacity: 0;
    }
  }
  @keyframes dfL {
    0%,
    14% {
      opacity: 0;
      transform: translateY(-110px) scale(1.4) rotate(-8deg);
    }
    20% {
      opacity: 1;
      transform: translateY(8px) scale(0.97);
    }
    23%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes dfShine {
    0%,
    30% {
      background-position: -150% 0;
    }
    46%,
    100% {
      background-position: 250% 0;
    }
  }
  @keyframes dfConf {
    0%,
    18% {
      opacity: 0;
      transform: translate(0, 0) rotate(0);
    }
    20%,
    70% {
      opacity: 1;
    }
    88%,
    100% {
      opacity: 0;
      transform: translate(calc(var(--x) * var(--u)), calc(var(--y) * var(--u))) rotate(var(--r));
    }
  }
  @keyframes dfCard {
    0%,
    40% {
      opacity: 0;
      transform: translateY(30px);
    }
    48%,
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
