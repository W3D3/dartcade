<script lang="ts">
  // Where a message is written (Chat, Chat-Phone, Lobby-Chat boards): one-tap replies, the box
  // (Enter sends, Shift+Enter a new line), quick reactions behind the smiley, Send. Off with a
  // line saying why when you may only read.
  import { FaceSlightlySmiling, SendHorizontal } from '@lucide/svelte'
  import MenuItem from '$lib/components/lobby/MenuItem.svelte'
  import PopoverMenu from '$lib/components/lobby/PopoverMenu.svelte'
  import { CHAT_RULES } from '$shared/chat'
  import { EMOJI } from '$lib/chat/view'

  let {
    label,
    replies = [],
    disabled = null,
    onsend,
    ontyping,
    autofocus = false,
  }: {
    /** "Message Lena", "Message the lobby". */
    label: string
    replies?: readonly string[]
    /** Why you can't send here; null when you can. */
    disabled?: string | null
    onsend: (text: string) => void
    ontyping?: () => void
    /** Focus the box once it shows: the drawer opened this chat to write in it. */
    autofocus?: boolean
  } = $props()

  let text = $state('')
  let box = $state<HTMLTextAreaElement | null>(null)
  $effect(() => {
    if (autofocus) box?.focus()
  })

  function send(value = text) {
    if (value.trim() === '' || disabled) return
    onsend(value)
    if (value === text) text = ''
    box?.focus()
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      send()
    }
  }
</script>

{#if disabled}
  <p class="shrink-0 p-4 border-t border-surface-paused text-small text-text-muted text-center">{disabled}</p>
{:else}
  {#if replies.length > 0}
    <div class="shrink-0 px-[14px] pb-[2px] flex gap-[6px] overflow-x-auto scrollbar-none">
      {#each replies as r (r)}
        <button
          type="button"
          onclick={() => send(r)}
          class="h-[30px] px-3 shrink-0 rounded-full border border-line-chip bg-surface-1 text-ink-2 text-caption font-semibold whitespace-nowrap cursor-pointer hover:border-line-strong hover:text-text motion-safe:transition-transform motion-safe:active:scale-95"
          >{r}</button
        >
      {/each}
    </div>
  {/if}
  <div class="shrink-0 flex items-end gap-2 px-3 pt-[10px] pb-[max(14px,env(safe-area-inset-bottom))] border-t border-surface-paused">
    <div
      class="grow min-w-0 flex items-end gap-2 min-h-[46px] box-border pl-4 pr-2 rounded-card bg-surface-1 border border-line-chip focus-within:border-line-strong"
    >
      <textarea
        bind:this={box}
        bind:value={text}
        {onkeydown}
        oninput={() => ontyping?.()}
        aria-label={label}
        placeholder={label}
        rows="1"
        maxlength={CHAT_RULES.maxLength * 2}
        class="grow min-w-0 max-h-32 py-[12px] border-0 bg-transparent text-text text-body leading-[1.4] resize-none outline-none field-sizing-content placeholder:text-text-faint"
      ></textarea>
      <PopoverMenu
        label="Quick reactions"
        triggerLabel="Quick reactions"
        align="right"
        width={232}
        triggerClass="mb-[5px] size-9 shrink-0 flex items-center justify-center rounded-[9px] border-0 bg-transparent text-text-muted cursor-pointer hover:text-text"
      >
        {#snippet trigger()}<FaceSlightlySmiling size={20} strokeWidth={1.8} />{/snippet}
        {#snippet children(close: () => void)}
          <div class="grid grid-cols-5 gap-1 p-1">
            {#each EMOJI as e (e)}
              <MenuItem
                label={e}
                onclick={() => {
                  close()
                  text = text + e
                  box?.focus()
                }}
              />
            {/each}
          </div>
        {/snippet}
      </PopoverMenu>
    </div>
    <button
      type="button"
      aria-label="Send"
      onclick={() => send()}
      class="size-[46px] shrink-0 rounded-card border-0 bg-accent text-accent-fg flex items-center justify-center cursor-pointer hover:bg-accent-hover motion-safe:transition-transform motion-safe:active:scale-90"
      ><SendHorizontal size={20} strokeWidth={2} /></button
    >
  </div>
{/if}
