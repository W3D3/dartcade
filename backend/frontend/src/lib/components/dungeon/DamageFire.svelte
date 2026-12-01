<script lang="ts">
  // The Final damage card's fire (Dungeon-Pixel-Fire, the Fire levels artboard), copied from the
  // artboard: each level's flames behind the card (`back`, two or three SVG flame shapes warped by
  // turbulence), the glow inside it (`wash`) and the low flames and embers over its top edge (`front`).
  // The artboard's 8 s demo loop is a one-shot here: a level grows in when the total reaches it (a new
  // level's markup is new elements, so it plays again). `still` (reduced motion) is one still frame: no
  // growth, sway, flicker or embers. Drawn for the 260 × 124 card; the popup scales it for the phone's.
  import type { FireLevel } from '$lib/dungeon/popup'

  let { level, layer, still = false }: { level: FireLevel; layer: 'back' | 'wash' | 'front'; still?: boolean } = $props()
</script>

{#if level === 1}
  {#if layer === 'back'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;transform-origin:50% 190px;animation:dg-fire-grow 0.48s linear both;z-index:0;filter:drop-shadow(0 0 11px rgba(255,80,20,0.50))"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <defs>
          <filter id="bzA1" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.03 0.07" numOctaves="2" seed="2" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="1.3s"
                  values="0.03 0.07;0.037 0.091;0.03 0.07"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzB1" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.045 0.1" numOctaves="2" seed="7" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.9s"
                  values="0.045 0.1;0.056 0.130;0.045 0.1"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="20" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzC1" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.06 0.14" numOctaves="2" seed="11" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.7s"
                  values="0.06 0.14;0.075 0.182;0.06 0.14"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <linearGradient id="bgA1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff3d14" stop-opacity=".0" />
            <stop offset=".18" stop-color="#ff3d14" stop-opacity=".85" />
            <stop offset="1" stop-color="#c8200c" />
          </linearGradient>
          <linearGradient id="bgB1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff8a2a" stop-opacity=".2" />
            <stop offset=".3" stop-color="#ff8a2a" />
            <stop offset="1" stop-color="#ff5a1f" />
          </linearGradient>
          <linearGradient id="bgC1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff1b0" stop-opacity=".3" />
            <stop offset=".4" stop-color="#ffd36a" />
            <stop offset="1" stop-color="#ffb347" />
          </linearGradient>
        </defs>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.3s ease-in-out infinite;animation-delay:-0.4s"
        >
          <path
            d="M31.0 192.0Q31.0 165.5 33.0 151.0Q31.0 124.5 33.0 110.0Q31.0 83.5 33.0 69.0C32.2 60.9 39.5 58.2 46.5 51.0C49.5 59.1 53.5 66.3 56.0 73.0C57.2 63.1 55.5 61.2 62.5 56.0C65.5 61.9 78.5 67.0 81.0 73.0C82.2 62.2 86.5 60.0 93.5 54.0C96.5 60.8 103.5 66.8 106.0 73.0C107.2 65.0 117.5 63.6 124.5 60.0C127.5 64.0 128.5 67.7 131.0 73.0C132.2 60.9 133.5 58.2 140.5 51.0C143.5 59.1 153.5 66.3 156.0 73.0C157.2 63.1 164.5 61.2 171.5 56.0C174.5 61.9 178.5 67.0 181.0 73.0C182.2 62.2 180.5 60.0 187.5 54.0C190.5 60.8 203.5 66.8 206.0 73.0C207.2 63.6 211.5 61.8 218.5 57.0C221.5 62.4 228.5 67.2 231.0 73.0C232.2 61.4 242.5 58.8 249.5 52.0C252.5 59.6 253.5 66.5 256.0 73.0C257.2 64.5 258.5 63.0 265.5 59.0C268.5 63.5 278.5 67.5 281.0 73.0Q281.0 95.5 279.0 110.0Q281.0 136.5 279.0 151.0Q281.0 177.5 279.0 192.0Z"
            fill="url(#bgB1)"
            filter="url(#bzB1)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 1.1s ease-in-out infinite;animation-delay:-0.7s"
        >
          <path
            d="M36.0 192.0Q36.0 166.0 38.0 152.0Q36.0 126.0 38.0 112.0Q36.0 86.0 38.0 72.0C37.2 69.8 38.4 69.0 45.1 67.0C48.0 69.2 57.6 71.2 60.0 76.0C61.2 67.5 68.2 66.0 74.9 62.0C77.8 66.5 81.6 70.5 84.0 76.0C85.2 68.8 83.5 67.8 90.2 65.0C93.1 68.2 105.6 71.0 108.0 76.0C109.2 68.4 113.3 67.2 120.0 64.0C122.9 67.6 129.6 70.8 132.0 76.0C133.2 68.8 143.0 67.8 149.8 65.0C152.6 68.2 153.6 71.0 156.0 76.0C157.2 67.5 158.4 66.0 165.1 62.0C168.0 66.5 177.6 70.5 180.0 76.0C181.2 69.3 188.2 68.4 194.9 66.0C197.8 68.7 201.6 71.1 204.0 76.0C205.2 67.5 203.5 66.0 210.2 62.0C213.1 66.5 225.6 70.5 228.0 76.0C229.2 68.8 233.3 67.8 240.0 65.0C242.9 68.2 249.6 71.0 252.0 76.0C253.2 68.0 263.0 66.6 269.8 63.0C272.6 67.0 273.6 70.7 276.0 76.0Q276.0 98.0 274.0 112.0Q276.0 138.0 274.0 152.0Q276.0 178.0 274.0 192.0Z"
            fill="url(#bgC1)"
            filter="url(#bzC1)"
          />
        </g>
      </svg>
    </span>
  {:else if layer === 'wash'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;inset:0;animation:dg-fire-in 0.24s linear both;"
    >
      <span
        style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% -10%,rgba(255,90,31,0.50),rgba(255,60,16,0.18) 55%,transparent 85%)"
      >
      </span>
    </span>
  {:else}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;animation:dg-fire-in 0.32s linear both;z-index:3"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.2s ease-in-out infinite;animation-delay:-0.2s"
        >
          <path
            d="M30.0 80.0Q30.0 70.0 32.0 72.0Q30.0 62.0 32.0 64.0C31.3 62.6 41.6 62.2 48.6 61.0C51.7 62.4 52.7 63.5 55.2 68.0C56.5 62.2 57.7 61.6 64.8 60.0C67.8 61.8 77.9 63.4 80.4 68.0C81.7 63.1 89.0 62.8 96.0 62.0C99.0 62.9 103.1 63.7 105.6 68.0C106.9 61.8 105.1 61.0 112.2 59.0C115.2 61.2 128.3 63.2 130.8 68.0C132.1 62.6 136.3 62.2 143.4 61.0C146.4 62.4 153.5 63.5 156.0 68.0C157.3 62.2 167.6 61.6 174.6 60.0C177.7 61.8 178.7 63.4 181.2 68.0C182.5 62.6 183.7 62.2 190.8 61.0C193.8 62.4 203.9 63.5 206.4 68.0C207.7 62.2 215.0 61.6 222.0 60.0C225.0 61.8 229.1 63.4 231.6 68.0C232.9 62.6 231.1 62.2 238.2 61.0C241.2 62.4 254.3 63.5 256.8 68.0C258.1 61.8 262.3 61.0 269.4 59.0C272.4 61.2 279.5 63.2 282.0 68.0Q282.0 74.0 280.0 72.0Q282.0 82.0 280.0 80.0Z"
            fill="url(#bgB1)"
            filter="url(#bzB1)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 0.9s ease-in-out infinite;animation-delay:-0.5s"
        >
          <path
            d="M33.0 77.0Q33.0 68.5 35.0 71.9Q33.0 63.3 35.0 66.8C34.2 65.9 41.4 65.6 48.3 64.8C51.2 65.7 55.1 66.5 57.6 70.8C58.8 65.9 57.1 65.6 64.0 64.8C66.9 65.7 79.7 66.5 82.2 70.8C83.4 66.3 87.6 66.2 94.5 65.8C97.5 66.2 104.3 66.6 106.8 70.8C108.0 65.9 118.1 65.6 125.0 64.8C128.0 65.7 128.9 66.5 131.4 70.8C132.6 66.3 133.9 66.2 140.7 65.8C143.7 66.2 153.5 66.6 156.0 70.8C157.2 65.9 164.4 65.6 171.3 64.8C174.2 65.7 178.1 66.5 180.6 70.8C181.8 65.9 180.1 65.6 187.0 64.8C189.9 65.7 202.7 66.5 205.2 70.8C206.4 65.9 210.6 65.6 217.5 64.8C220.5 65.7 227.3 66.5 229.8 70.8C231.0 66.3 241.1 66.2 248.0 65.8C251.0 66.2 251.9 66.6 254.4 70.8C255.6 65.9 256.9 65.6 263.7 64.8C266.7 65.7 276.5 66.5 279.0 70.8Q279.0 75.3 277.0 71.9Q279.0 80.5 277.0 77.0Z"
            fill="url(#bgC1)"
            filter="url(#bzC1)"
          />
        </g>
      </svg>{#if !still}<span
          style="position:absolute;left:69px;top:70px;width:4px;height:4px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-0.00s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:156px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-7px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-0.23s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:243px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:0px;animation:dg-fire-ember 1.44s ease-out infinite;animation-delay:-0.46s"
        >
        </span>{/if}</span
    >
  {/if}
{:else if level === 2}
  {#if layer === 'back'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;transform-origin:50% 190px;animation:dg-fire-grow 0.48s linear both;z-index:0;filter:drop-shadow(0 0 16px rgba(255,80,20,0.65))"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <defs>
          <filter id="bzA2" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.03 0.07" numOctaves="2" seed="2" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="1.3s"
                  values="0.03 0.07;0.037 0.091;0.03 0.07"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzB2" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.045 0.1" numOctaves="2" seed="7" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.9s"
                  values="0.045 0.1;0.056 0.130;0.045 0.1"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="20" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzC2" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.06 0.14" numOctaves="2" seed="11" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.7s"
                  values="0.06 0.14;0.075 0.182;0.06 0.14"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <linearGradient id="bgA2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff3d14" stop-opacity=".0" />
            <stop offset=".18" stop-color="#ff3d14" stop-opacity=".85" />
            <stop offset="1" stop-color="#c8200c" />
          </linearGradient>
          <linearGradient id="bgB2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff8a2a" stop-opacity=".2" />
            <stop offset=".3" stop-color="#ff8a2a" />
            <stop offset="1" stop-color="#ff5a1f" />
          </linearGradient>
          <linearGradient id="bgC2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff1b0" stop-opacity=".3" />
            <stop offset=".4" stop-color="#ffd36a" />
            <stop offset="1" stop-color="#ffb347" />
          </linearGradient>
        </defs>
        <g style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 1.7s ease-in-out infinite;animation-delay:-0s">
          <path
            d="M26.0 192.0Q26.0 165.0 28.0 150.0Q26.0 123.0 28.0 108.0Q26.0 81.0 28.0 66.0C27.3 52.0 25.5 47.4 32.8 35.0C35.9 49.0 49.4 61.4 52.0 70.0C53.3 46.6 57.7 40.2 65.0 23.0C68.1 42.4 75.4 59.5 78.0 70.0C79.3 53.9 90.0 49.8 97.2 39.0C100.4 51.1 101.4 62.0 104.0 70.0C105.3 44.4 106.6 37.2 113.9 18.0C117.0 39.6 127.4 58.8 130.0 70.0C131.3 50.2 138.8 45.0 146.1 31.0C149.2 46.8 153.4 60.8 156.0 70.0C157.3 47.5 155.5 41.4 162.8 25.0C165.9 43.5 179.4 59.9 182.0 70.0C183.3 55.6 187.7 52.2 195.0 43.0C198.1 53.4 205.4 62.5 208.0 70.0C209.3 45.3 220.0 38.4 227.2 20.0C230.4 40.7 231.4 59.1 234.0 70.0C235.3 50.7 236.6 45.6 243.9 32.0C247.0 47.3 257.4 60.9 260.0 70.0C261.3 48.9 268.8 43.2 276.1 28.0C279.2 45.1 283.4 60.3 286.0 70.0Q286.0 93.0 284.0 108.0Q286.0 135.0 284.0 150.0Q286.0 177.0 284.0 192.0Z"
            fill="url(#bgA2)"
            filter="url(#bzA2)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.3s ease-in-out infinite;animation-delay:-0.4s"
        >
          <path
            d="M31.0 192.0Q31.0 165.5 33.0 151.0Q31.0 124.5 33.0 110.0Q31.0 83.5 33.0 69.0C32.2 53.7 39.5 48.6 46.5 35.0C49.5 50.3 53.5 63.9 56.0 73.0C57.2 57.8 55.5 54.0 62.5 44.0C65.5 55.2 78.5 65.2 81.0 73.0C82.2 56.0 86.5 51.6 93.5 40.0C96.5 53.0 103.5 64.7 106.0 73.0C107.2 61.8 117.5 59.4 124.5 53.0C127.5 60.2 128.5 66.6 131.0 73.0C132.2 54.1 133.5 49.2 140.5 36.0C143.5 50.9 153.5 64.0 156.0 73.0C157.2 58.2 164.5 54.6 171.5 45.0C174.5 55.8 178.5 65.4 181.0 73.0C182.2 56.9 180.5 52.8 187.5 42.0C190.5 54.1 203.5 65.0 206.0 73.0C207.2 59.1 211.5 55.8 218.5 47.0C221.5 56.9 228.5 65.7 231.0 73.0C232.2 55.5 242.5 51.0 249.5 39.0C252.5 52.5 253.5 64.5 256.0 73.0C257.2 60.5 258.5 57.6 265.5 50.0C268.5 58.5 278.5 66.2 281.0 73.0Q281.0 95.5 279.0 110.0Q281.0 136.5 279.0 151.0Q281.0 177.5 279.0 192.0Z"
            fill="url(#bgB2)"
            filter="url(#bzB2)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 1.1s ease-in-out infinite;animation-delay:-0.7s"
        >
          <path
            d="M36.0 192.0Q36.0 166.0 38.0 152.0Q36.0 126.0 38.0 112.0Q36.0 86.0 38.0 72.0C37.2 68.0 38.4 66.6 45.1 63.0C48.0 67.0 57.6 70.7 60.0 76.0C61.2 63.5 68.2 60.6 74.9 53.0C77.8 61.5 81.6 69.2 84.0 76.0C85.2 65.7 83.5 63.6 90.2 58.0C93.1 64.3 105.6 69.9 108.0 76.0C109.2 65.2 113.3 63.0 120.0 57.0C122.9 63.8 129.6 69.8 132.0 76.0C133.2 66.2 143.0 64.2 149.8 59.0C152.6 64.8 153.6 70.0 156.0 76.0C157.2 63.9 158.4 61.2 165.1 54.0C168.0 62.1 177.6 69.3 180.0 76.0C181.2 67.0 188.2 65.4 194.9 61.0C197.8 66.0 201.6 70.3 204.0 76.0C205.2 63.0 203.5 60.0 210.2 52.0C213.1 61.0 225.6 69.0 228.0 76.0C229.2 65.7 233.3 63.6 240.0 58.0C242.9 64.3 249.6 69.9 252.0 76.0C253.2 64.3 263.0 61.8 269.8 55.0C272.6 62.6 273.6 69.5 276.0 76.0Q276.0 98.0 274.0 112.0Q276.0 138.0 274.0 152.0Q276.0 178.0 274.0 192.0Z"
            fill="url(#bgC2)"
            filter="url(#bzC2)"
          />
        </g>
      </svg>
    </span>
  {:else if layer === 'wash'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;inset:0;animation:dg-fire-in 0.24s linear both;"
    >
      <span
        style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% -10%,rgba(255,90,31,0.65),rgba(255,60,16,0.26) 55%,transparent 85%)"
      >
      </span>
    </span>
  {:else}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;animation:dg-fire-in 0.32s linear both;z-index:3"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.2s ease-in-out infinite;animation-delay:-0.2s"
        >
          <path
            d="M30.0 80.0Q30.0 70.0 32.0 72.0Q30.0 62.0 32.0 64.0C31.3 60.9 41.6 59.8 48.6 57.0C51.7 60.1 52.7 63.0 55.2 68.0C56.5 60.4 57.7 59.2 64.8 56.0C67.8 59.6 77.9 62.8 80.4 68.0C81.7 62.2 89.0 61.6 96.0 60.0C99.0 61.8 103.1 63.4 105.6 68.0C106.9 60.0 105.1 58.6 112.2 55.0C115.2 59.0 128.3 62.6 130.8 68.0C132.1 61.3 136.3 60.4 143.4 58.0C146.4 60.7 153.5 63.1 156.0 68.0C157.3 60.9 167.6 59.8 174.6 57.0C177.7 60.1 178.7 63.0 181.2 68.0C182.5 61.3 183.7 60.4 190.8 58.0C193.8 60.7 203.9 63.1 206.4 68.0C207.7 60.4 215.0 59.2 222.0 56.0C225.0 59.6 229.1 62.8 231.6 68.0C232.9 61.8 231.1 61.0 238.2 59.0C241.2 61.2 254.3 63.2 256.8 68.0C258.1 60.0 262.3 58.6 269.4 55.0C272.4 59.0 279.5 62.6 282.0 68.0Q282.0 74.0 280.0 72.0Q282.0 82.0 280.0 80.0Z"
            fill="url(#bgB2)"
            filter="url(#bzB2)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 0.9s ease-in-out infinite;animation-delay:-0.5s"
        >
          <path
            d="M33.0 77.0Q33.0 68.5 35.0 71.9Q33.0 63.3 35.0 66.8C34.2 65.5 41.4 65.0 48.3 63.8C51.2 65.1 55.1 66.3 57.6 70.8C58.8 65.0 57.1 64.4 64.0 62.8C66.9 64.6 79.7 66.2 82.2 70.8C83.4 65.5 87.6 65.0 94.5 63.8C97.5 65.1 104.3 66.3 106.8 70.8C108.0 65.0 118.1 64.4 125.0 62.8C128.0 64.6 128.9 66.2 131.4 70.8C132.6 65.9 133.9 65.6 140.7 64.8C143.7 65.7 153.5 66.5 156.0 70.8C157.2 64.5 164.4 63.8 171.3 61.8C174.2 64.0 178.1 66.0 180.6 70.8C181.8 65.5 180.1 65.0 187.0 63.8C189.9 65.1 202.7 66.3 205.2 70.8C206.4 65.0 210.6 64.4 217.5 62.8C220.5 64.6 227.3 66.2 229.8 70.8C231.0 65.9 241.1 65.6 248.0 64.8C251.0 65.7 251.9 66.5 254.4 70.8C255.6 64.5 256.9 63.8 263.7 61.8C266.7 64.0 276.5 66.0 279.0 70.8Q279.0 75.3 277.0 71.9Q279.0 80.5 277.0 77.0Z"
            fill="url(#bgC2)"
            filter="url(#bzC2)"
          />
        </g>
      </svg>{#if !still}<span
          style="position:absolute;left:48px;top:70px;width:4px;height:4px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-0.00s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:91px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-7px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-0.23s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:134px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:0px;animation:dg-fire-ember 1.44s ease-out infinite;animation-delay:-0.46s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:178px;top:70px;width:4px;height:4px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:7px;animation:dg-fire-ember 1.61s ease-out infinite;animation-delay:-0.69s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:221px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:14px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-0.92s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:264px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-1.15s"
        >
        </span>{/if}</span
    >
  {/if}
{:else if level === 3}
  {#if layer === 'back'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;transform-origin:50% 190px;animation:dg-fire-grow 0.48s linear both;z-index:0;filter:drop-shadow(0 0 21px rgba(255,80,20,0.80))"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <defs>
          <filter id="bzA3" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.03 0.07" numOctaves="2" seed="2" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="1.3s"
                  values="0.03 0.07;0.037 0.091;0.03 0.07"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzB3" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.045 0.1" numOctaves="2" seed="7" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.9s"
                  values="0.045 0.1;0.056 0.130;0.045 0.1"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="20" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <filter id="bzC3" x="-20%" y="-30%" width="140%" height="150%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.06 0.14" numOctaves="2" seed="11" result="n"
              >{#if !still}<animate
                  attributeName="baseFrequency"
                  dur="0.7s"
                  values="0.06 0.14;0.075 0.182;0.06 0.14"
                  repeatCount="indefinite"
                />{/if}</feTurbulence
            >
            <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
          <linearGradient id="bgA3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff3d14" stop-opacity=".0" />
            <stop offset=".18" stop-color="#ff3d14" stop-opacity=".85" />
            <stop offset="1" stop-color="#c8200c" />
          </linearGradient>
          <linearGradient id="bgB3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ff8a2a" stop-opacity=".2" />
            <stop offset=".3" stop-color="#ff8a2a" />
            <stop offset="1" stop-color="#ff5a1f" />
          </linearGradient>
          <linearGradient id="bgC3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff1b0" stop-opacity=".3" />
            <stop offset=".4" stop-color="#ffd36a" />
            <stop offset="1" stop-color="#ffb347" />
          </linearGradient>
        </defs>
        <g style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 1.7s ease-in-out infinite;animation-delay:-0s">
          <path
            d="M18.3 192.0Q13.7 165.0 20.3 150.0Q11.8 123.0 20.3 108.0Q9.8 81.0 20.3 66.0C19.7 44.4 17.7 37.2 25.5 18.0C28.8 39.6 43.1 58.8 45.8 70.0C47.2 36.3 51.9 26.4 59.6 0.0C62.9 29.7 70.6 56.1 73.4 70.0C74.8 47.5 86.0 41.4 93.8 25.0C97.1 43.5 98.2 59.9 100.9 70.0C102.3 33.1 103.7 22.2 111.4 -7.0C114.7 25.9 125.7 55.0 128.5 70.0C129.8 41.7 137.8 33.6 145.5 12.0C148.8 36.3 153.2 57.9 156.0 70.0C157.4 37.6 155.4 28.2 163.2 3.0C166.5 31.4 180.8 56.5 183.5 70.0C184.9 49.8 189.6 44.4 197.3 30.0C200.6 46.2 208.3 60.6 211.1 70.0C212.5 34.5 223.7 24.0 231.5 -4.0C234.8 27.5 235.9 55.5 238.6 70.0C240.0 42.6 241.4 34.8 249.1 14.0C252.4 37.4 263.4 58.2 266.2 70.0C267.5 39.5 275.5 30.6 283.2 7.0C286.5 33.5 290.9 57.1 293.7 70.0Q300.2 93.0 291.7 108.0Q302.2 135.0 291.7 150.0Q298.3 177.0 291.7 192.0Z"
            fill="url(#bgA3)"
            filter="url(#bzA3)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.3s ease-in-out infinite;animation-delay:-0.4s"
        >
          <path
            d="M25.6 192.0Q22.4 165.5 27.6 151.0Q21.0 124.5 27.6 110.0Q19.7 83.5 27.6 69.0C26.9 45.6 34.5 37.8 41.8 17.0C44.9 40.4 49.1 61.2 51.7 73.0C53.0 51.9 51.2 46.2 58.5 31.0C61.6 48.1 75.2 63.3 77.8 73.0C79.1 48.8 83.5 42.0 90.8 24.0C93.9 44.2 101.2 62.2 103.8 73.0C105.1 57.8 115.8 54.0 123.1 44.0C126.3 55.2 127.3 65.2 129.9 73.0C131.2 46.5 132.5 39.0 139.8 19.0C143.0 41.5 153.4 61.5 156.0 73.0C157.3 52.3 164.9 46.8 172.2 32.0C175.3 48.7 179.5 63.5 182.1 73.0C183.4 50.1 181.6 43.8 188.9 27.0C192.0 45.9 205.5 62.7 208.2 73.0C209.5 53.7 213.9 48.6 221.2 35.0C224.3 50.3 231.6 63.9 234.2 73.0C235.5 47.8 246.2 40.8 253.5 22.0C256.7 43.2 257.7 62.0 260.3 73.0C261.6 56.0 262.9 51.6 270.2 40.0C273.4 53.0 283.8 64.7 286.4 73.0Q291.0 95.5 284.4 110.0Q292.3 136.5 284.4 151.0Q289.6 177.5 284.4 192.0Z"
            fill="url(#bgB3)"
            filter="url(#bzB3)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 1.1s ease-in-out infinite;animation-delay:-0.7s"
        >
          <path
            d="M32.9 192.0Q31.1 166.0 34.9 152.0Q30.3 126.0 34.9 112.0Q29.5 86.0 34.9 72.0C34.2 65.2 35.4 63.0 42.3 57.0C45.2 63.8 55.1 69.8 57.5 76.0C58.8 59.0 65.9 54.6 72.8 43.0C75.8 56.0 79.7 67.7 82.2 76.0C83.4 62.5 81.7 59.4 88.6 51.0C91.5 60.5 104.3 68.8 106.8 76.0C108.0 61.2 112.2 57.6 119.1 48.0C122.0 58.8 128.9 68.4 131.4 76.0C132.6 63.0 142.7 60.0 149.6 52.0C152.6 61.0 153.5 69.0 156.0 76.0C157.2 59.9 158.5 55.8 165.4 45.0C168.3 57.1 178.2 68.0 180.6 76.0C181.8 64.3 189.0 61.8 195.9 55.0C198.8 62.6 202.8 69.5 205.2 76.0C206.5 58.5 204.7 54.0 211.6 42.0C214.6 55.5 227.4 67.5 229.8 76.0C231.1 62.1 235.3 58.8 242.2 50.0C245.1 59.9 252.0 68.7 254.5 76.0C255.7 60.3 265.8 56.4 272.7 46.0C275.6 57.7 276.6 68.1 279.1 76.0Q281.7 98.0 277.1 112.0Q282.5 138.0 277.1 152.0Q280.9 178.0 277.1 192.0Z"
            fill="url(#bgC3)"
            filter="url(#bzC3)"
          />
        </g>
      </svg>
    </span>
  {:else if layer === 'wash'}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;inset:0;animation:dg-fire-in 0.24s linear both;"
    >
      <span
        style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% -10%,rgba(255,90,31,0.80),rgba(255,60,16,0.34) 55%,transparent 85%)"
      >
      </span>
    </span>
  {:else}
    <span
      class="dg-fire"
      class:dg-fire-still={still}
      aria-hidden="true"
      style="position:absolute;left:-26px;top:-66px;width:312px;height:200px;pointer-events:none;animation:dg-fire-in 0.32s linear both;z-index:3"
    >
      <svg width="312" height="200" viewBox="0 0 312 200" style="position:absolute;left:0;top:0;overflow:visible">
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-b 1.2s ease-in-out infinite;animation-delay:-0.2s"
        >
          <path
            d="M30.0 80.0Q30.0 70.0 32.0 72.0Q30.0 62.0 32.0 64.0C31.3 59.5 41.6 58.0 48.6 54.0C51.7 58.5 52.7 62.5 55.2 68.0C56.5 58.6 57.7 56.8 64.8 52.0C67.8 57.4 77.9 62.2 80.4 68.0C81.7 60.9 89.0 59.8 96.0 57.0C99.0 60.1 103.1 63.0 105.6 68.0C106.9 57.7 105.1 55.6 112.2 50.0C115.2 56.3 128.3 61.9 130.8 68.0C132.1 59.5 136.3 58.0 143.4 54.0C146.4 58.5 153.5 62.5 156.0 68.0C157.3 59.0 167.6 57.4 174.6 53.0C177.7 58.0 178.7 62.4 181.2 68.0C182.5 60.0 183.7 58.6 190.8 55.0C193.8 59.0 203.9 62.6 206.4 68.0C207.7 58.1 215.0 56.2 222.0 51.0C225.0 56.9 229.1 62.0 231.6 68.0C232.9 60.4 231.1 59.2 238.2 56.0C241.2 59.6 254.3 62.8 256.8 68.0C258.1 57.7 262.3 55.6 269.4 50.0C272.4 56.3 279.5 61.9 282.0 68.0Q282.0 74.0 280.0 72.0Q282.0 82.0 280.0 80.0Z"
            fill="url(#bgB3)"
            filter="url(#bzB3)"
          />
        </g>
        <g
          style="transform-box:fill-box;transform-origin:50% 100%;animation:dg-fire-sway-a 0.9s ease-in-out infinite;animation-delay:-0.5s"
        >
          <path
            d="M33.0 77.0Q33.0 68.5 35.0 71.9Q33.0 63.3 35.0 66.8C34.2 64.5 41.4 63.8 48.3 61.8C51.2 64.0 55.1 66.0 57.6 70.8C58.8 64.1 57.1 63.2 64.0 60.8C66.9 63.5 79.7 65.9 82.2 70.8C83.4 64.5 87.6 63.8 94.5 61.8C97.5 64.0 104.3 66.0 106.8 70.8C108.0 63.6 118.1 62.6 125.0 59.8C128.0 62.9 128.9 65.8 131.4 70.8C132.6 65.0 133.9 64.4 140.7 62.8C143.7 64.6 153.5 66.2 156.0 70.8C157.2 63.2 164.4 62.0 171.3 58.8C174.2 62.4 178.1 65.6 180.6 70.8C181.8 64.5 180.1 63.8 187.0 61.8C189.9 64.0 202.7 66.0 205.2 70.8C206.4 64.1 210.6 63.2 217.5 60.8C220.5 63.5 227.3 65.9 229.8 70.8C231.0 65.5 241.1 65.0 248.0 63.8C251.0 65.1 251.9 66.3 254.4 70.8C255.6 63.6 256.9 62.6 263.7 59.8C266.7 62.9 276.5 65.8 279.0 70.8Q279.0 75.3 277.0 71.9Q279.0 80.5 277.0 77.0Z"
            fill="url(#bgC3)"
            filter="url(#bzC3)"
          />
        </g>
      </svg>{#if !still}<span
          style="position:absolute;left:37px;top:70px;width:4px;height:4px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-0.00s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:58px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-7px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-0.23s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:80px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:0px;animation:dg-fire-ember 1.44s ease-out infinite;animation-delay:-0.46s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:102px;top:70px;width:4px;height:4px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:7px;animation:dg-fire-ember 1.61s ease-out infinite;animation-delay:-0.69s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:124px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:14px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-0.92s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:145px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-1.15s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:167px;top:70px;width:4px;height:4px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:-7px;animation:dg-fire-ember 1.44s ease-out infinite;animation-delay:-1.38s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:188px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:0px;animation:dg-fire-ember 1.61s ease-out infinite;animation-delay:-1.61s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:210px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:7px;animation:dg-fire-ember 1.10s ease-out infinite;animation-delay:-1.84s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:232px;top:70px;width:4px;height:4px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:14px;animation:dg-fire-ember 1.27s ease-out infinite;animation-delay:-2.07s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:254px;top:70px;width:3px;height:3px;border-radius:50%;background:#ff8a2a;box-shadow:0 0 6px #ff8a2a;--dx:-14px;animation:dg-fire-ember 1.44s ease-out infinite;animation-delay:-2.30s"
        >
        </span>{/if}{#if !still}<span
          style="position:absolute;left:275px;top:70px;width:3px;height:3px;border-radius:50%;background:#ffd36a;box-shadow:0 0 6px #ff8a2a;--dx:-7px;animation:dg-fire-ember 1.61s ease-out infinite;animation-delay:-2.53s"
        >
        </span>{/if}</span
    >
  {/if}
{/if}

<style>
  .dg-fire-still,
  .dg-fire-still :global(*) {
    animation: none !important;
  }
  /* The artboard's keyframes (k1 to k6) from the moment a level lights: global, as the copied inline styles name them */
  @keyframes -global-dg-fire-grow {
    0% {
      opacity: 0;
      transform: scaleY(0.25);
    }
    25% {
      opacity: 0.7;
      transform: scaleY(0.55);
    }
    66.7% {
      opacity: 1;
      transform: scaleY(1.08);
    }
    100% {
      opacity: 1;
      transform: scaleY(1);
    }
  }
  @keyframes -global-dg-fire-in {
    0% {
      opacity: 0;
    }
    50% {
      opacity: 0.8;
    }
    100% {
      opacity: 1;
    }
  }
  @keyframes -global-dg-fire-sway-a {
    0% {
      transform: scale(1, 1) skewX(0);
    }
    30% {
      transform: scale(1.02, 1.1) skewX(-3deg);
    }
    55% {
      transform: scale(0.99, 0.94) skewX(2deg);
    }
    80% {
      transform: scale(1.01, 1.06) skewX(-1deg);
    }
    100% {
      transform: scale(1, 1) skewX(0);
    }
  }
  @keyframes -global-dg-fire-sway-b {
    0% {
      transform: scale(1, 1) skewX(0);
    }
    25% {
      transform: scale(0.98, 0.92) skewX(3deg);
    }
    50% {
      transform: scale(1.02, 1.12) skewX(-2deg);
    }
    75% {
      transform: scale(1, 0.97) skewX(2deg);
    }
    100% {
      transform: scale(1, 1) skewX(0);
    }
  }
  @keyframes -global-dg-fire-ember {
    0% {
      transform: translate(0, 0) scale(1);
      opacity: 0;
    }
    10% {
      opacity: 1;
    }
    100% {
      transform: translate(var(--dx), -70px) scale(0.3);
      opacity: 0;
    }
  }
</style>
