import { get } from 'svelte/store'
import { push } from 'svelte-spa-router'
import { currentUser } from './auth'
import { setFlagUser, waitForFlags } from './flags'
import { sessionStore, takeReturn } from './returnTo'

/** After signing in: loads the user and their flags, then goes where they were headed. The page waits for the
 *  flags, so nothing behind one shows as off or turns up a moment later. */
export async function enterApp(): Promise<void> {
  await currentUser.refresh()
  await waitForFlags(setFlagUser(get(currentUser)?.id ?? null))
  void push(takeReturn(sessionStore()))
}
