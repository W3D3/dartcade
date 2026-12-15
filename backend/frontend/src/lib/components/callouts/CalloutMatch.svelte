<script lang="ts">
  // Game shot and the match (artboards FX-Match, FX-Match-Phone): a flash, turning light rays, the letters
  // dropping in one by one, "and the match" with a shine, rings and confetti, the trophy, then the winner's card.
  import Trophy from '@lucide/svelte/icons/trophy'
  import type { Callout } from '$lib/callouts'
  import { isPhone } from '$lib/viewport'

  let { callout, lite = false }: { callout: Extract<Callout, { kind: 'match' }>; lite?: boolean } = $props()

  const COLORS = ['#c6f24e', '#dcff7a', '#f4ffd0', '#9ec8ff', '#efeee6']
  // svelte-ignore state_referenced_locally
  const n = lite ? 24 : 56
  // A fixed spread (golden angle), so every match plays the same burst and the frames are reproducible
  const confetti = Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996
    const r = 180 + ((i * 37) % 340)
    return {
      x: Math.round(Math.cos(a) * r * 1.3),
      y: Math.round(Math.sin(a) * r * 0.7 + 160),
      rot: ((i * 97) % 1200) - 600,
      w: [10, 12, 8][i % 3],
      h: [16, 10, 8][i % 3],
      color: COLORS[i % COLORS.length],
      delay: (i % 8) * 0.03,
    }
  })
  const letters = (chars: string[], from: number) => chars.map((ch, i) => ({ ch, delay: (from + i) * 0.045 }))
</script>

<div class="absolute inset-0" role="alert" aria-label="Game shot and the match. {callout.name} wins {callout.score}.">
  <div class="bg mt-bg" class:lite></div>
  <div class="rays mt-rays"></div>
  {#each [0, 0.18, 0.36] as delay (delay)}
    <span class="ring mt-ring moves" style="animation-delay:{delay}s"></span>
  {/each}
  {#each confetti as c, i (i)}
    <span
      class="conf mt-conf moves"
      style="--x:calc({c.x} * var(--u)); --y:calc({c.y} * var(--u)); --r:{c.rot}deg; width:calc({c.w} * var(--u)); height:calc({c.h} * var(--u)); background:{c.color}; animation-delay:{c.delay}s"
    ></span>
  {/each}
  <div class="stack" class:phone={$isPhone}>
    <span class="trophy mt-trophy"><Trophy size="100%" strokeWidth={1.7} /></span>
    <span class="title">
      {#each letters(['G', 'a', 'm', 'e'], 0) as l, i (i)}<span class="mt-l" style="animation-delay:{l.delay}s">{l.ch}</span
        >{/each}{#if $isPhone}<br />{:else}<span class="gap"></span>{/if}{#each letters(['s', 'h', 'o', 't'], 5) as l, i (i)}<span
          class="mt-l"
          style="animation-delay:{l.delay}s">{l.ch}</span
        >{/each}
    </span>
    <span class="sub mt-sub"
      ><span class="mt-shine"
        >and the{#if $isPhone}<br />{:else}&nbsp;{/if}match</span
      ></span
    >
    <div class="card mt-card">
      <span class="who">
        <b>{callout.name} wins</b>
        {#if callout.vs.length}<small>vs {callout.vs.join(', ')}</small>{/if}
      </span>
      <span class="score">{callout.score}</span>
      <span class="rule"></span>
      {#each callout.stats as s (s.label)}
        <span class="stat"><small>{s.label}</small><b>{s.value}</b></span>
      {/each}
    </div>
  </div>
  <div class="flash mt-flash moves"></div>
  <span class="skip mt-card">Tap anywhere to skip</span>
</div>

<style>
  .bg {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 42%, rgba(40, 52, 16, 0.92), rgba(8, 9, 7, 0.94) 62%);
    backdrop-filter: blur(7px);
  }
  .bg.lite {
    backdrop-filter: none;
  }
  .rays {
    position: absolute;
    left: 50%;
    top: 42%;
    width: calc(1800 * var(--u));
    height: calc(1800 * var(--u));
    margin: calc(-900 * var(--u)) 0 0 calc(-900 * var(--u));
    border-radius: 50%;
    background: repeating-conic-gradient(from 0deg, rgba(198, 242, 78, 0.16) 0deg 6deg, transparent 6deg 18deg);
    mask: radial-gradient(circle, #000 8%, transparent 62%);
  }
  .ring,
  .conf {
    position: absolute;
    left: 50%;
    top: 44%;
    opacity: 0;
  }
  .ring {
    width: calc(260 * var(--u));
    height: calc(260 * var(--u));
    margin: calc(-130 * var(--u)) 0 0 calc(-130 * var(--u));
    border-radius: 50%;
    border: 3px solid var(--color-accent);
  }
  .conf {
    border-radius: 2px;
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
  .trophy {
    box-sizing: border-box;
    width: calc(96 * var(--u));
    height: calc(96 * var(--u));
    padding: calc(18 * var(--u));
    border-radius: 50%;
    background: var(--color-accent);
    color: var(--color-accent-fg);
    box-shadow:
      0 0 0 calc(10 * var(--u)) rgba(198, 242, 78, 0.18),
      0 0 calc(80 * var(--u)) rgba(198, 242, 78, 0.55);
  }
  .title {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(176 * var(--u));
    line-height: 0.82;
    color: var(--color-text);
    text-transform: uppercase;
    white-space: nowrap;
    text-align: center;
    text-shadow: 0 8px 40px rgba(0, 0, 0, 0.6);
  }
  .mt-l {
    display: inline-block;
  }
  .gap {
    display: inline-block;
    width: 0.28em;
  }
  .sub {
    display: block;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: calc(110 * var(--u));
    line-height: 0.9;
    text-transform: uppercase;
    white-space: nowrap;
    text-align: center;
  }
  .phone .sub {
    font-size: calc(150 * var(--u));
  }
  .mt-shine {
    background: linear-gradient(100deg, #c6f24e 0%, #c6f24e 40%, #f4ffd0 50%, #c6f24e 60%, #c6f24e 100%);
    background-size: 200% 100%;
    background-clip: text;
    color: transparent;
  }
  .card {
    margin-top: calc(16 * var(--u));
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px calc(26 * var(--u));
    padding: max(8px, calc(16 * var(--u))) max(12px, calc(28 * var(--u)));
    margin-inline: 16px;
    border-radius: max(8px, calc(18 * var(--u)));
    background: rgba(21, 23, 19, 0.9);
    border: 1px solid #44521f;
  }
  .who {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .who b {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: max(18px, calc(40 * var(--u)));
    line-height: 1;
    text-transform: uppercase;
  }
  .who small {
    font-size: max(11px, calc(14 * var(--u)));
    color: var(--color-text-muted);
  }
  .score {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: max(28px, calc(64 * var(--u)));
    line-height: 1;
    color: var(--color-accent);
  }
  .rule {
    width: 1px;
    height: max(24px, calc(48 * var(--u)));
    background: #2e322b;
  }
  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .stat small {
    font-size: max(10px, calc(12 * var(--u)));
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--color-text-dim);
  }
  .stat b {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: max(16px, calc(30 * var(--u)));
    line-height: 1;
  }
  .flash {
    position: absolute;
    inset: 0;
    background: #f4ffd0;
    opacity: 0;
  }

  /* The artboard's keyframes, played once */
  .mt-bg {
    animation: mtBg 6.6s linear both;
  }
  .mt-flash {
    animation: mtFlash 6.6s ease-out both;
  }
  .mt-rays {
    animation: mtRays 6.6s linear both;
  }
  .mt-l {
    animation: mtLetter 6.6s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }
  .mt-sub {
    animation: mtSub 6.6s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .mt-shine {
    animation: mtShine 6.6s ease-in-out both;
  }
  .mt-trophy {
    animation: mtTrophy 6.6s cubic-bezier(0.3, 1.4, 0.5, 1) both;
  }
  .mt-card {
    animation: mtCard 6.6s ease-out both;
  }
  .mt-conf {
    animation: mtConf 6.6s cubic-bezier(0.12, 0.7, 0.3, 1) both;
  }
  .mt-ring {
    animation: mtRing 6.6s ease-out both;
  }
  @keyframes mtBg {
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
  @keyframes mtFlash {
    0%,
    5% {
      opacity: 0;
    }
    7% {
      opacity: 0.85;
    }
    14%,
    100% {
      opacity: 0;
    }
  }
  @keyframes mtRays {
    0% {
      opacity: 0;
      transform: rotate(0deg) scale(0.6);
    }
    12% {
      opacity: 0.9;
      transform: rotate(20deg) scale(1);
    }
    90% {
      opacity: 0.9;
      transform: rotate(140deg) scale(1.05);
    }
    100% {
      opacity: 0;
      transform: rotate(160deg) scale(1.1);
    }
  }
  @keyframes mtLetter {
    0%,
    6% {
      opacity: 0;
      transform: translateY(-120px) scale(1.4) rotate(-8deg);
    }
    12% {
      opacity: 1;
      transform: translateY(8px) scale(0.97);
    }
    15%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
      transform: translateY(-20px);
    }
  }
  @keyframes mtSub {
    0%,
    20% {
      opacity: 0;
      transform: scale(0.6);
      letter-spacing: 0.6em;
    }
    28%,
    88% {
      opacity: 1;
      transform: none;
      letter-spacing: 0.08em;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes mtShine {
    0%,
    30% {
      background-position: -150% 0;
    }
    44%,
    100% {
      background-position: 250% 0;
    }
  }
  @keyframes mtTrophy {
    0%,
    32% {
      opacity: 0;
      transform: translateY(40px) scale(0.4) rotate(-12deg);
    }
    39% {
      opacity: 1;
      transform: translateY(-8px) scale(1.12) rotate(4deg);
    }
    44%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes mtCard {
    0%,
    42% {
      opacity: 0;
      transform: translateY(30px);
    }
    50%,
    88% {
      opacity: 1;
      transform: none;
    }
    95%,
    100% {
      opacity: 0;
    }
  }
  @keyframes mtConf {
    0%,
    24% {
      opacity: 0;
      transform: translate(0, 0) rotate(0);
    }
    26% {
      opacity: 1;
    }
    70% {
      opacity: 1;
    }
    88%,
    100% {
      opacity: 0;
      transform: translate(var(--x), var(--y)) rotate(var(--r));
    }
  }
  @keyframes mtRing {
    0%,
    24% {
      opacity: 0;
      transform: scale(0.2);
    }
    26% {
      opacity: 0.9;
    }
    44%,
    100% {
      opacity: 0;
      transform: scale(2.6);
    }
  }
</style>
