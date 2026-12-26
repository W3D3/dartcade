<!-- A tournament page while the tournament loads: its header (status pill, name, game line) and the body below. -->
<script lang="ts">
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
</script>

<LoadingBlock label="Loading the tournament">
  {#snippet skeleton()}
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-2">
        <Skeleton class="h-[22px] w-24 rounded-pill" />
        <Skeleton class="h-[26px] w-72 md:h-12" />
        <Skeleton class="w-80 max-w-full text-small md:text-body">Game line</Skeleton>
      </div>
      <Skeleton class="h-96 rounded-card" />
    </div>
  {/snippet}
</LoadingBlock>
