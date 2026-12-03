<script lang="ts">
  // An enemy's intent as its bubble shows it: an attack's damage, a block's amount, a summon, or a
  // wind-up with the hard hit it announces (Gather Power, then Warden Slam 25).
  import { ArrowRight, Ghost, Hourglass, Shield, Skull, Swords } from '@lucide/svelte'
  import type { DungeonEnemy } from '$lib/api/game-ws'

  let { intent, big = false }: { intent: DungeonEnemy['intent']; big?: boolean } = $props()
  const icon = $derived(big ? 'size-5' : 'size-4')
</script>

{#if intent.kind === 'attack'}
  {#if intent.pierce}<Ghost class={icon} aria-hidden="true" />{:else}<Swords class={icon} aria-hidden="true" />{/if}
  <span class="font-bold text-[#a52a24]">{intent.value}</span>
{:else if intent.kind === 'block'}
  <Shield class="{icon} text-[#2f6fb0]" aria-hidden="true" /><span class="font-bold text-[#2f6fb0]">{intent.value}</span>
{:else if intent.kind === 'summon'}
  <Skull class={icon} aria-hidden="true" /><span class="font-bold">+1</span>
{:else}
  <Hourglass class={icon} aria-hidden="true" />
  {#if intent.then}
    <ArrowRight class="{icon} opacity-60" aria-hidden="true" /><Swords class={icon} aria-hidden="true" />
    {#if intent.then.value !== null}<span class="font-bold text-[#a52a24]">{intent.then.value}</span>{/if}
  {/if}
{/if}
<span class="sr-only">{intent.name}</span>
