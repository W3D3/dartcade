<script lang="ts">
  // Settings' Friends & privacy: Invisible, who sees when you were last online and your friends
  // list, and whether friend search finds you; with chat on, whether friends can message you and
  // who you blocked. Each choice saves at once.
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import SettingsCard from './SettingsCard.svelte'
  import { api } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { setInvisible } from '$lib/presence'
  import { chat } from '$lib/chat/store.svelte'
  import { flag } from '$lib/flags'

  // The switch is about DMs; blocks also hide someone in lobby and match chat
  const friendsChat = flag('chat.friends.enabled')
  const inGameChat = flag('chat.ingame.enabled')
  const blocked = $derived(chat.blocked)

  let error = $state('')

  async function goInvisible(invisible: boolean) {
    error = (await setInvisible(invisible)) ?? ''
  }

  async function save(body: {
    showLastOnline?: 'friends' | 'nobody'
    friendsVisibility?: 'friends' | 'me'
    discoverable?: boolean
    chatMessages?: boolean
  }) {
    const res = await api.PATCH('/api/me', { body })
    error = res.error?.error ?? ''
    await currentUser.refresh()
  }
</script>

<SettingsCard id="friends-privacy" title="Friends & privacy" description="Who sees when you are around, and who can find you.">
  {#if $currentUser}
    <SettingSwitch
      id="privacy-invisible"
      label="Invisible"
      sub="Friends see you as offline, with no last online."
      checked={$currentUser.invisible}
      onchange={(v: boolean) => void goInvisible(v)}
    />
    <div class="flex items-center justify-between gap-4">
      <span id="privacy-last-online" class="text-[15px] text-text">Show when I was last online</span>
      <SegmentedControl
        labelledby="privacy-last-online"
        options={[
          { value: 'friends', label: 'Friends' },
          { value: 'nobody', label: 'Nobody' },
        ]}
        value={$currentUser.showLastOnline}
        onchange={v => void save({ showLastOnline: v === 'nobody' ? 'nobody' : 'friends' })}
      />
    </div>
    <div class="flex items-center justify-between gap-4">
      <span id="privacy-friends-list" class="text-[15px] text-text">Who can see my friends list</span>
      <SegmentedControl
        labelledby="privacy-friends-list"
        options={[
          { value: 'friends', label: 'Friends' },
          { value: 'me', label: 'Only me' },
        ]}
        value={$currentUser.friendsVisibility}
        onchange={v => void save({ friendsVisibility: v === 'me' ? 'me' : 'friends' })}
      />
    </div>
    <SettingSwitch
      id="privacy-discoverable"
      label="Discoverable in search"
      sub="Others find you by part of your name or your email. Adding you by your exact name always works."
      checked={$currentUser.discoverable}
      onchange={(v: boolean) => void save({ discoverable: v })}
    />
    {#if $friendsChat}
      <SettingSwitch
        id="privacy-chat"
        label="Friends can message me"
        sub="Off: nobody can start or send a chat with you. Lobby and match chats stay open."
        checked={$currentUser.chatMessages}
        onchange={(v: boolean) => void save({ chatMessages: v })}
      />
    {/if}
    {#if ($friendsChat || $inGameChat) && blocked.length > 0}
      <div class="flex flex-col gap-2">
        <span class="text-body text-text">Blocked in chat</span>
        <ul class="p-0 flex flex-col gap-1">
          {#each blocked as b (b.id)}
            <li class="flex items-center justify-between gap-3 text-label text-ink-2">
              {b.name}
              <button
                type="button"
                class="border-0 bg-transparent p-0 text-accent text-label font-semibold cursor-pointer"
                onclick={() => void chat.unblock(b.id)}>Unblock</button
              >
            </li>
          {/each}
        </ul>
      </div>
    {/if}
    {#if error}<ErrorText>{error}</ErrorText>{/if}
  {/if}
</SettingsCard>
