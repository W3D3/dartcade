<script lang="ts">
  // The lab's stage: the game's own BattleStage, damage popup and room screens fed from the lab's state,
  // on a chosen background at an integer zoom. The animations reach it only through the controller.
  import { ARTIFACT_IDS } from '$shared/dungeon/content/artifacts'
  import { enemyName } from '$lib/dungeon/battle'
  import type { LabController } from '$lib/dungeon/lab/controller.svelte'
  import { fight, NAMES, sampleGame } from '$lib/dungeon/lab/sample'
  import BattleStage from '../BattleStage.svelte'
  import BossIntro from '../BossIntro.svelte'
  import DamagePopup from '../DamagePopup.svelte'
  import RoomStage from '../RoomStage.svelte'
  import RunEndScreen from '../RunEndScreen.svelte'
  import TreasureScreen from '../TreasureScreen.svelte'

  let { ctl }: { ctl: LabController } = $props()

  let root: HTMLElement | undefined = $state()
  const stage = $derived(ctl.fight)
  const names = NAMES
  const screen = $derived(ctl.screenName)
  const boss = $derived(fight({ ...ctl.state.cast, enemies: ['dungeonWarden'] }, undefined, 'boss'))
  const treasure = $derived(
    sampleGame(ctl.state.cast, { phase: 'treasure', battle: null, offers: ctl.state.cast.heroes.map(() => ARTIFACT_IDS.slice(0, 3)) }),
  )
  const ended = $derived(
    sampleGame(ctl.state.cast, { phase: 'ended', winner: 0, outcome: screen === 'defeat' ? 'defeat' : 'victory', battle: null }),
  )
  const rest = $derived(sampleGame(ctl.state.cast, { phase: 'rest', battle: null }))
  const target = $derived(enemyName(stage.battle.enemies.find(e => e.uid === ctl.front)?.kind ?? ''))

  // CSS animations follow the lab's speed and pause (SVG filters and the pixel canvas follow the clock)
  $effect(() => {
    const { speed, status } = ctl.t
    // new elements start at the lab's speed too
    const watch = `${ctl.t.run}:${ctl.screenName}:${ctl.popup?.rows.length}`
    if (root) root.dataset.motion = watch
    for (const a of root && typeof root.getAnimations === 'function' ? root.getAnimations({ subtree: true }) : []) {
      a.playbackRate = speed
      if (status === 'paused') a.pause()
      else if (a.playState === 'paused') a.play()
    }
  })
  const noop = () => {}
</script>

<!-- Zoomed, the stage keeps the layout it has at 1× (640 units wide) and the box scrolls -->
<div class="overflow-auto rounded-lg border border-line-2">
  <div
    bind:this={root}
    data-testid="lab-stage"
    data-bg={ctl.state.bg}
    class="dg-theme relative text-dg-text {ctl.state.bg === 'dark'
      ? 'bg-[#0b0810]'
      : ctl.state.bg === 'checker'
        ? 'bg-size-[16px_16px] bg-[#2a2a2a] bg-[conic-gradient(#3a3a3a_25%,#222_0_50%,#3a3a3a_0_75%,#222_0)] **:data-[testid=battle-stage]:bg-none'
        : 'bg-dg-bg'} {ctl.state.bg === 'dark' ? '**:data-[testid=battle-stage]:bg-none' : ''}"
    style:zoom={ctl.state.zoom}
    style:width={ctl.state.zoom > 1 ? '640px' : undefined}
  >
    {#key `${ctl.t.run}:${ctl.state.reduced}`}
      {#if screen === 'boss'}
        <BossIntro game={boss.game} boss={boss.battle.enemies[0]} {names} />
      {:else if screen === 'treasure'}
        <TreasureScreen game={treasure} {names} mySeats={[0, 1, 2, 3]} host={true} viewOnly={false} send={noop} />
      {:else if screen === 'rest'}
        <RoomStage class="h-[320px]" label="Rest site" heroes={rest.heroes} prop="campfire" propScale={1.25} glow="255,140,40" />
      {:else if screen === 'victory' || screen === 'defeat'}
        <RunEndScreen
          game={ended}
          {names}
          canUndo={false}
          next={{ label: 'Finish', prominent: true, enabled: true }}
          onUndo={noop}
          onNext={noop}
          viewOnly
        />
      {:else}
        <div class="flex flex-col gap-3 p-3">
          <BattleStage
            game={stage.game}
            battle={stage.battle}
            {names}
            popup={ctl.popup}
            before={ctl.before}
            front={ctl.front}
            cue={ctl.cue}
            clock={ctl.clock}
          />
          {#if ctl.popup && ctl.card}
            <DamagePopup popup={ctl.popup} thrower={names[0]} {target} />
          {/if}
        </div>
      {/if}
    {/key}
  </div>
</div>
