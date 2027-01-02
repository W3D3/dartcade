<!--
  The bomb (Defuse-Solo, -Coop, -Cut, -Bust, -Phone): dynamite sticks behind a circuit board, the
  seven-segment countdown on top and the wires in order between two terminals. A cut wire hangs in
  two halves with its copper showing, the live one glows with its rule and what's left of it, the
  rest wait. In co-op the label carries who cut it. Drawn in its own 820×700 units.
-->
<script lang="ts">
  import type { DefuseGame } from '$lib/api/game-ws'
  import { WIRE_INK, liveTag, tierPath, urgency, type WireFx } from '$lib/defuse/view'
  import { fmtClock } from '$lib/missions/view'

  let {
    game,
    ms,
    cutBy = [],
    idle = false,
    fx = null,
    class: cls = '',
  }: {
    game: Pick<DefuseGame, 'wires' | 'live' | 'outcome'>
    /** The time on the clock. */
    ms: number
    /** Co-op: the name on each cut wire's label, by wire. */
    cutBy?: (string | null)[]
    /** The visit is over (a cut, a bust, no outshot): no wire is lit as the one to cut until the next visit starts. */
    idle?: boolean
    /** The dart that just landed: every wire jiggles, and the wire it cut springs apart (the screen keys the bomb on each dart, so this plays from its start). */
    fx?: WireFx | null
    class?: string
  } = $props()

  const uid = $props.id()
  const n = $derived(game.wires.length)
  // The wires spread over the terminals, the first at 186 and the last at 508 whatever their count
  const yOf = (i: number) => 186 + (n > 1 ? (i * 322) / (n - 1) : 161)
  const sticks = Array.from({ length: 6 }, (_, i) => 44 + i * 122.67)

  // Seven segments per digit, lit by the digit: a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle
  const SEGMENTS: Partial<Record<string, string>> = {
    '0': 'abcdef',
    '1': 'bc',
    '2': 'abdeg',
    '3': 'abcdg',
    '4': 'bcfg',
    '5': 'acdfg',
    '6': 'acdefg',
    '7': 'abc',
    '8': 'abcdefg',
    '9': 'abcdfg',
  }
  const H = (x: number, y: number) => `M${x + 9.8} ${y}l4.9 -4.9h16.4l4.9 4.9l-4.9 4.9h-16.4z`
  const V = (x: number, y: number) => `M${x} ${y}l4.9 4.9v16.4l-4.9 4.9l-4.9 -4.9v-16.4z`
  const SEG: Record<string, (x: number) => string> = {
    a: x => H(x, 4.9),
    g: x => H(x, 41),
    d: x => H(x, 77.1),
    f: x => V(x + 4.9, 9.8),
    b: x => V(x + 41, 9.8),
    e: x => V(x + 4.9, 45.9),
    c: x => V(x + 41, 45.9),
  }

  const text = $derived(fmtClock(ms))
  const level = $derived(game.outcome === null ? urgency(ms) : 'calm')
  // The countdown's frame: amber in the last 30 s, red in the last 10
  const BEZEL = { calm: '#4a4c47', hurry: '#ffb020', final: '#ff3b30' } as const
  // Digits 59 apart, the colon 21 wide, centred on the screen (208 to 612)
  const glyphs = $derived.by(() => {
    let x = 0
    const out: { ch: string; x: number }[] = []
    for (const ch of text) {
      out.push({ ch, x })
      x += ch === ':' ? 31 : 59
    }
    return { out, width: x - 13 }
  })
  const digitsAt = $derived(410 - glyphs.width / 2)

  // A wire's curve from the left terminal (142) to the right one (744); the live one hangs lower
  const curve = (y: number, sag: number) => `M142 ${y}C262 ${y + sag} 584 ${y + sag * 0.8} 744 ${y}`
  // A cut wire: the two halves, each ending in copper strands where it was cut
  const cutAt = (i: number) => 365 + (i % 3) * 40
  const left = (y: number, x: number) => `M142 ${y}C262 ${y + 21} 275 ${y + 24} ${x} ${y + 24}`
  const right = (y: number, x: number) => `M744 ${y}C624 ${y + 21} ${x + 90} ${y + 20} ${x + 116} ${y + 20}`
  const strands = [-3.3, 4.3, 4.5, 3.6, 3.3, 0]
  // Ten sparks round the cut, 36° apart
  const sparks = Array.from({ length: 10 }, (_, k) => ({ x: 34 * Math.cos((k * Math.PI) / 5), y: 34 * Math.sin((k * Math.PI) / 5) }))
  // The wire jiggles from its left terminal, each a beat after the one above; the live (or cut) one the most
  const jig = (i: number, y: number, big: boolean) =>
    fx
      ? { cls: 'defuse-jig', style: `--jig:${big ? 1 : 0.4};transform-box:view-box;transform-origin:0 ${y}px;animation-delay:${i * 35}ms` }
      : { cls: '', style: '' }
</script>

<svg
  viewBox="0 0 820 700"
  class="block max-h-full {level === 'final' ? 'defuse-alarm' : ''} {cls}"
  role="img"
  aria-label="Bomb with {n} wires, timer {text}"
>
  <defs>
    <linearGradient id="{uid}stick" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#4a120e" /><stop offset=".18" stop-color="#9c2a22" /><stop offset=".42" stop-color="#e05a4c" />
      <stop offset=".55" stop-color="#c63d32" /><stop offset=".85" stop-color="#7d1f18" /><stop offset="1" stop-color="#3d0e0b" />
    </linearGradient>
    <radialGradient id="{uid}cap" cx=".45" cy=".4" r=".7">
      <stop offset="0" stop-color="#d8b88e" /><stop offset=".7" stop-color="#a98559" /><stop offset="1" stop-color="#6e5333" />
    </radialGradient>
    <linearGradient id="{uid}pcb" x1="0" y1="0" x2=".3" y2="1"
      ><stop offset="0" stop-color="#1d4a30" /><stop offset="1" stop-color="#10301d" /></linearGradient
    >
    <linearGradient id="{uid}case" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3c38" /><stop offset=".5" stop-color="#1f201d" /><stop offset="1" stop-color="#121311" />
    </linearGradient>
    <linearGradient id="{uid}term" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1c6b3f" /><stop offset=".5" stop-color="#2a8a54" /><stop offset="1" stop-color="#175733" />
    </linearGradient>
    <radialGradient id="{uid}screw" cx=".4" cy=".35" r=".7">
      <stop offset="0" stop-color="#e2e2da" /><stop offset=".6" stop-color="#9a9b93" /><stop offset="1" stop-color="#55564f" />
    </radialGradient>
    <filter id="{uid}glow" x="-20%" y="-40%" width="140%" height="180%">
      <feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
    </filter>
    <filter id="{uid}wglow" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="5" /></filter>
    <filter id="{uid}shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity=".55" />
    </filter>
  </defs>

  <g class={fx?.cut != null ? 'defuse-shake' : ''}>
    <ellipse cx="410" cy="686" rx="344" ry="12" fill="#000" opacity=".45" />
    {#each sticks as x (x)}
      <rect {x} y="36" width="118.7" height="624" fill="url(#{uid}stick)" />
      <ellipse cx={x + 59.3} cy="36" rx="59.3" ry="23.7" fill="url(#{uid}cap)" stroke="#4a3520" />
      <ellipse cx={x + 59.3} cy="660" rx="59.3" ry="23.7" fill="#3d0e0b" />
    {/each}
    <rect
      x="22"
      y="128"
      width="776"
      height="446"
      rx="10"
      fill="url(#{uid}pcb)"
      stroke="#0b2014"
      stroke-width="2"
      filter="url(#{uid}shadow)"
    />
    {#each [36, 784] as x (x)}
      {#each [142, 560] as y (y)}<circle cx={x} cy={y} r="7" fill="#c9a24a" /><circle cx={x} cy={y} r="4" fill="#0a0b09" />{/each}
    {/each}
    <text
      x="732"
      y="564"
      text-anchor="end"
      font-family="JetBrains Mono, monospace"
      font-size="10"
      fill="#cfe3d4"
      opacity=".55"
      letter-spacing="1">DTX-27 REV.2</text
    >
    <text
      x="732"
      y="152"
      text-anchor="end"
      font-family="JetBrains Mono, monospace"
      font-size="12"
      fill="#cfe3d4"
      opacity=".6"
      letter-spacing="2">WIRE {Math.min((game.live ?? n - 1) + 1, n)}/{n}</text
    >

    <!-- The countdown -->
    <rect
      x="182"
      y="20"
      width="456"
      height="164"
      rx="14"
      fill="url(#{uid}case)"
      stroke={BEZEL[level]}
      stroke-width={level === 'calm' ? 1.5 : 6}
      filter="url(#{uid}shadow)"
      class={level === 'final' ? 'defuse-bezel-final' : level === 'hurry' ? 'defuse-bezel' : ''}
    />
    {#each [194, 626] as x (x)}{#each [32, 172] as y (y)}<circle cx={x} cy={y} r="5.5" fill="url(#{uid}screw)" />{/each}{/each}
    <rect x="208" y="40" width="404" height="110" rx="6" fill="#070101" stroke="#000" stroke-width="2" />
    <g
      transform="translate({digitsAt},54)"
      filter="url(#{uid}glow)"
      class={level === 'final' ? 'defuse-blink' : level === 'hurry' ? 'defuse-pulse' : ''}
    >
      {#each glyphs.out as g, k (k)}
        {#if g.ch === ':'}
          <circle cx={g.x + 9} cy="24.6" r="5.4" fill="#ff3b30" /><circle cx={g.x + 9} cy="57.4" r="5.4" fill="#ff3b30" />
        {:else}
          {#each Object.entries(SEG) as [s, path] (s)}
            <path d={path(g.x)} fill={SEGMENTS[g.ch]?.includes(s) ? '#ff3b30' : '#1c0907'} />
          {/each}
        {/if}
      {/each}
    </g>
    <text x="361" y="164" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#8f9085" letter-spacing="2"
      >MIN</text
    >
    <text x="459" y="164" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#8f9085" letter-spacing="2"
      >SEC</text
    >
    <circle cx="226" cy="160" r="4.5" fill="#ff3b30" class={game.outcome === null ? 'defuse-blink' : ''} />
    <circle cx="242" cy="160" r="4.5" fill={game.outcome === 'defused' ? '#c6f24e' : '#203010'} />

    <!-- The wires -->
    <rect x="112" y="162" width="30" height="370" rx="4" fill="url(#{uid}term)" stroke="#0e3a22" />
    <rect x="744" y="162" width="30" height="370" rx="4" fill="url(#{uid}term)" stroke="#0e3a22" />
    {#each game.wires as w, i (i)}
      {@const y = yOf(i)}
      {@const ink = WIRE_INK[w.colour]}
      {@const live = i === game.live && game.outcome === null && !idle}
      <circle cx="127" cy={y} r="8" fill="url(#{uid}screw)" />
      <circle cx="759" cy={y} r="8" fill="url(#{uid}screw)" />
      {#if w.cut}
        {@const x = cutAt(i)}
        {@const j = jig(i, y, true)}
        <g class={j.cls} style={j.style}>
          {#each [left(y, x), right(y, x)] as d, half (half)}
            {@const [ex, dir] = half === 0 ? [x, 1] : [x + 116, -1]}
            {@const ey = y + (half === 0 ? 24 : 20)}
            <g
              class={fx?.cut === i ? (half === 0 ? 'defuse-half-l' : 'defuse-half-r') : ''}
              style={fx?.cut === i ? `transform-box:view-box;transform-origin:${half === 0 ? 142 : 744}px ${y}px` : ''}
            >
              <path {d} fill="none" stroke="#000" stroke-opacity=".38" stroke-width="12" transform="translate(0,6)" />
              <path {d} fill="none" stroke={ink.shade} stroke-width="11" />
              <path {d} fill="none" stroke={ink.main} stroke-width="8" opacity=".9" />
              <path d="M{ex} {ey}l{9 * dir} 0" stroke="#8a5a1c" stroke-width="5.5" />
              <path d="M{ex} {ey}l{9 * dir} 0" stroke="#d9a441" stroke-width="3.4" />
              {#each strands as s, k (k)}<path
                  d="M{ex + 9 * dir} {ey}l{(5 + (k % 3) * 2) * dir} {s * dir}"
                  stroke="#d9a441"
                  stroke-width="1.1"
                  stroke-linecap="round"
                />{/each}
            </g>
          {/each}
        </g>
      {:else}
        {@const sag = live ? 38 : 22}
        {@const j = jig(i, y, i === game.live)}
        <g class={j.cls} style={j.style}>
          {#if live}
            <path
              class="defuse-wire"
              d={curve(y, sag)}
              fill="none"
              stroke="#c6f24e"
              stroke-width="30"
              stroke-linecap="round"
              opacity=".5"
              filter="url(#{uid}wglow)"
            />
            <path d={curve(y, sag)} fill="none" stroke="#c6f24e" stroke-width="19" stroke-linecap="round" />
          {/if}
          <path
            d={curve(y, sag)}
            fill="none"
            stroke="#000"
            stroke-opacity=".4"
            stroke-width={live ? 14 : 11}
            stroke-linecap="round"
            transform="translate(0,5)"
          />
          <path d={curve(y, sag)} fill="none" stroke={ink.shade} stroke-width={live ? 14 : 11} stroke-linecap="round" />
          <path
            d={curve(y, sag)}
            fill="none"
            stroke={ink.main}
            stroke-width={live ? 11 : 8}
            stroke-linecap="round"
            opacity={live ? 1 : 0.85}
          />
          <path
            d={curve(y, sag)}
            fill="none"
            stroke="#fff"
            stroke-width="2"
            stroke-linecap="round"
            opacity=".3"
            transform="translate(0,-2.2)"
          />
        </g>
      {/if}
      <!-- Its label: the colour, its place in the order and its number, crossed out once cut -->
      <rect
        x="40"
        y={y - 19}
        width="66"
        height="38"
        rx="6"
        fill={live ? '#c6f24e' : w.cut ? '#1a1c18' : '#0f100e'}
        stroke={live ? 'none' : '#3a3e36'}
      />
      <path d={tierPath(w.colour, 56, y, 9)} fill={ink.main} stroke="#0f100e" stroke-width="1.5" />
      <text
        x="56"
        y={y + 1}
        text-anchor="middle"
        dominant-baseline="central"
        font-family="Barlow Condensed, sans-serif"
        font-weight="700"
        font-size="13"
        fill="#0f100e">{i + 1}</text
      >
      <text
        x="100"
        y={y + 1}
        text-anchor="end"
        dominant-baseline="central"
        font-family="Barlow Condensed, sans-serif"
        font-weight="700"
        font-size="26"
        fill={live ? '#0f100e' : w.cut ? '#65685f' : '#efeee6'}
        text-decoration={w.cut ? 'line-through' : undefined}>{w.number}</text
      >
      <path d="M106 {y}h6" stroke={ink.main} stroke-width="5" />
      {#if w.cut && cutBy[i]}
        <text x="40" y={y - 24} font-family="Instrument Sans, sans-serif" font-size="12" font-weight="600" fill="#a3a498">{cutBy[i]}</text>
      {/if}
    {/each}

    <!-- Last, so no wire is drawn over it -->
    {#each game.wires as w, i (i)}
      {@const y = yOf(i)}
      {#if i === game.live && game.outcome === null && !idle && !w.cut}
        {@const tagY = y - 40 < 190 ? y + 44 : y - 40}
        <rect x="514" y={tagY} width="220" height="26" rx="13" fill="#c6f24e" />
        <text
          x="624"
          y={tagY + 13.5}
          text-anchor="middle"
          dominant-baseline="central"
          font-family="Instrument Sans, sans-serif"
          font-size="12.5"
          font-weight="700"
          letter-spacing="1"
          fill="#0f100e">{liveTag(w)}</text
        >
      {/if}
    {/each}

    {#if fx?.cut != null}
      {@const c = fx.cut}
      {@const x = cutAt(c) + 58}
      {@const y = yOf(c) + 22}
      {@const ty = y - 62 < 200 ? y + 62 : y - 62}
      <g transform="translate({x},{y})">
        <circle class="defuse-flash" r="26" fill="#fff6c8" />
        {#each sparks as s, k (k)}
          <path
            class="defuse-spark"
            d="M0 0L{s.x.toFixed(1)} {s.y.toFixed(1)}"
            stroke={k % 2 ? '#fff6c8' : '#f3c76a'}
            stroke-width="3"
            stroke-linecap="round"
          />
        {/each}
      </g>
      <g transform="translate({x},{ty})">
        <g class="defuse-cut-tag">
          <rect x="-126" y="-29" width="252" height="58" rx="29" fill="#c6f24e" stroke="#0f100e" stroke-width="3" />
          <text
            y="2"
            text-anchor="middle"
            dominant-baseline="central"
            font-family="Barlow Condensed, sans-serif"
            font-weight="700"
            font-size="38"
            letter-spacing="1.5"
            fill="#0f100e">WIRE {c + 1} CUT</text
          >
        </g>
      </g>
    {/if}
  </g>
</svg>

<style>
  /* A dart landed: the wires jiggle (Defuse-Cut's wjig, scaleY from the left terminal); only transform and opacity move */
  @keyframes defuse-jig {
    0%,
    100% {
      transform: scaleY(1);
    }
    12% {
      transform: scaleY(calc(1 + 0.3 * var(--jig)));
    }
    27% {
      transform: scaleY(calc(1 - 0.2 * var(--jig)));
    }
    42% {
      transform: scaleY(calc(1 + 0.15 * var(--jig)));
    }
    58% {
      transform: scaleY(calc(1 - 0.08 * var(--jig)));
    }
    77% {
      transform: scaleY(calc(1 + 0.04 * var(--jig)));
    }
  }
  .defuse-jig {
    animation: defuse-jig 0.73s ease-out;
  }
  /* A cut: the bomb jolts, the two halves spring apart, a flash and sparks, the tag pops (Defuse-Cut's cw-*) */
  @keyframes defuse-shake {
    0% {
      transform: translate(-3px, 2px);
    }
    33% {
      transform: translate(3px, -2px);
    }
    66% {
      transform: translate(-2px, 1px);
    }
    100% {
      transform: none;
    }
  }
  .defuse-shake {
    animation: defuse-shake 0.22s linear;
  }
  @keyframes defuse-half-l {
    0% {
      transform: rotate(-7deg);
    }
    43% {
      transform: rotate(2deg);
    }
    71% {
      transform: rotate(-1deg);
    }
    100% {
      transform: rotate(0);
    }
  }
  @keyframes defuse-half-r {
    0% {
      transform: rotate(7deg);
    }
    43% {
      transform: rotate(-2deg);
    }
    71% {
      transform: rotate(1deg);
    }
    100% {
      transform: rotate(0);
    }
  }
  .defuse-half-l {
    animation: defuse-half-l 0.76s cubic-bezier(0.3, 1.4, 0.5, 1);
  }
  .defuse-half-r {
    animation: defuse-half-r 0.76s cubic-bezier(0.3, 1.4, 0.5, 1);
  }
  @keyframes defuse-flash {
    0% {
      opacity: 0;
      transform: scale(0.2);
    }
    20% {
      opacity: 1;
      transform: scale(1);
    }
    100% {
      opacity: 0;
      transform: scale(1.8);
    }
  }
  @keyframes defuse-spark {
    0% {
      opacity: 0;
      transform: scale(0.1);
    }
    15% {
      opacity: 1;
      transform: scale(0.6);
    }
    100% {
      opacity: 0;
      transform: scale(1.5);
    }
  }
  .defuse-flash,
  .defuse-spark {
    transform-box: view-box;
    transform-origin: 0 0;
    opacity: 0;
  }
  .defuse-flash {
    animation: defuse-flash 0.4s ease-out;
  }
  .defuse-spark {
    animation: defuse-spark 0.45s ease-out;
  }
  @keyframes defuse-cut-tag {
    0%,
    5% {
      opacity: 0;
      transform: translateY(10px) scale(0.6);
    }
    15% {
      opacity: 1;
      transform: translateY(-4px) scale(1.08);
    }
    22%,
    86% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
    }
  }
  .defuse-cut-tag {
    transform-box: fill-box;
    transform-origin: center;
    animation: defuse-cut-tag 2.1s ease-out forwards;
  }
  @keyframes defuse-fade {
    0% {
      opacity: 0;
    }
    100% {
      opacity: 1;
    }
  }
  @keyframes defuse-wire {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }
  @keyframes defuse-blink {
    0%,
    55% {
      opacity: 1;
    }
    56%,
    100% {
      opacity: 0.45;
    }
  }
  @keyframes defuse-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.6;
    }
  }
  .defuse-wire {
    animation: defuse-wire 1.4s ease-in-out infinite;
  }
  .defuse-blink {
    animation: defuse-blink 0.9s steps(1) infinite;
  }
  .defuse-pulse {
    animation: defuse-pulse 1.6s ease-in-out infinite;
  }
  @keyframes defuse-bezel {
    0%,
    100% {
      stroke-opacity: 1;
    }
    50% {
      stroke-opacity: 0.35;
    }
  }
  .defuse-bezel {
    animation: defuse-bezel 1.6s ease-in-out infinite;
  }
  .defuse-bezel-final {
    animation: defuse-bezel 0.6s ease-in-out infinite;
  }
  /* The last 10 s: the whole bomb glows red, in and out (a filter, so nothing moves) */
  @keyframes defuse-alarm {
    0%,
    100% {
      filter: drop-shadow(0 0 0 rgb(255 59 48 / 0));
    }
    50% {
      filter: drop-shadow(0 0 22px rgb(255 59 48 / 0.6));
    }
  }
  .defuse-alarm {
    animation: defuse-alarm 1s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .defuse-jig,
    .defuse-shake {
      animation: none;
    }
    .defuse-flash,
    .defuse-spark {
      display: none;
    }
    .defuse-half-l,
    .defuse-half-r,
    .defuse-cut-tag {
      animation: defuse-fade 0.3s ease-out;
    }
    .defuse-wire,
    .defuse-blink,
    .defuse-pulse,
    .defuse-bezel,
    .defuse-bezel-final,
    .defuse-alarm {
      animation: none;
    }
    .defuse-alarm {
      filter: drop-shadow(0 0 14px rgb(255 59 48 / 0.5));
    }
  }
</style>
