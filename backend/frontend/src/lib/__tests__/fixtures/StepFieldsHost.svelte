<script lang="ts">
  // A step's fields bound to a step, with its title and checks live, as the builder's Add a step sheet has them.
  import StepFields from '$lib/components/missions/builder/StepFields.svelte'
  import { newStepErrors } from '$lib/missions/builder'
  import { stepTitle } from '$shared/missions/describe'
  import type { Step } from '$shared/missions/types'

  let { initial }: { initial: Step } = $props()
  // svelte-ignore state_referenced_locally
  let step = $state(structuredClone(initial))
  const errors = $derived(newStepErrors($state.snapshot(step)))
</script>

<StepFields bind:step {errors} />
<output data-testid="title">{errors.size === 0 ? stepTitle(step) : ''}</output>
