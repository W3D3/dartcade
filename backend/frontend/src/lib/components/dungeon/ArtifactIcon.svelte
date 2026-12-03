<script lang="ts">
  // An artifact's art in its rarity outline. Its tooltip shows what it does: the art, name, rarity,
  // owner, effect and when it fires (Dungeon-Pixel-Map's popups).
  import { artifactEntry } from '$lib/dungeon/glossary'
  import { ARTIFACTS, type ArtifactId } from '$shared/dungeon/content/artifacts'
  import { RARITY_COLOR } from '$lib/dungeon/view'
  import ArtifactArt from './ArtifactArt.svelte'
  import Tip from './Tip.svelte'

  let { id, owner = null, scale = 3 }: { id: ArtifactId; owner?: string | null; scale?: number } = $props()
</script>

<Tip entry={artifactEntry(id, owner)} side="bottom" class="rounded-md p-1 hover:bg-dg-raised">
  <ArtifactArt {id} {scale} outline={RARITY_COLOR[ARTIFACTS[id].rarity]} />
</Tip>
