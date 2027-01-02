// What the Dart source card says about a switch: before (the confirmation), while it runs and
// after. Who stops and starts Autodarts is the bridge's (Board.boardManagerControl): managed, the
// bridge on its Linux machine; manual or an older bridge (null), the owner.
import type { Board } from '$lib/api'

export type Source = NonNullable<Board['detectionSource']>
type Control = Board['boardManagerControl']

/** The card's switch: nothing under way, asked to confirm, running, or refused. */
export type SwitchPhase =
  | { kind: 'idle' }
  | { kind: 'confirm'; to: Source }
  | { kind: 'switching'; to: Source }
  | { kind: 'failed'; to: Source; error: string }

export const SOURCE_LABEL: Record<Source, string> = { 'board-manager': 'Board Manager', cameras: 'Dartcade Vision' }

// By who stops and starts Autodarts, then the source switched to: the confirmation and the line while it runs
const WORDS: Record<'managed' | 'owner', Record<Source, { body: string; switching: string }>> = {
  managed: {
    cameras: {
      body: 'Stops Autodarts on this machine and starts Dartcade Vision. Switching back starts Autodarts again.',
      switching: 'Stopping Autodarts and starting Dartcade Vision. This takes up to a minute.',
    },
    'board-manager': {
      body: 'Stops Dartcade Vision and starts Autodarts on this machine.',
      switching: 'Stopping Dartcade Vision and starting Autodarts. This takes up to a minute.',
    },
  },
  owner: {
    cameras: {
      body: "Autodarts must not be using the cameras. Stop it first on the board's machine (sudo systemctl stop autodarts on Linux, or quit the Autodarts app), then switch.",
      switching: 'Switching: the board reconnects in a few seconds.',
    },
    'board-manager': {
      body: "Autodarts must be running on the board's machine. After the switch, restart it, so it opens the cameras the bridge lets go of.",
      switching: 'Switching: the board reconnects in a few seconds.',
    },
  },
}

const wordsFor = (control: Control, to: Source) => WORDS[control === 'managed' ? 'managed' : 'owner'][to]

/** The confirmation's title and what will happen, exactly. */
export function confirmWords(control: Control, to: Source): { title: string; body: string; confirm: string } {
  return { title: `Switch to ${SOURCE_LABEL[to]}?`, body: wordsFor(control, to).body, confirm: `Switch to ${SOURCE_LABEL[to]}` }
}

/** The line while the switch runs. */
export const switchingWords = (control: Control, to: Source): string => wordsFor(control, to).switching

/** Each option's status line: the source in use, the one being switched to, or neither. */
export function optionStatus(option: Source, inUse: Source, phase: SwitchPhase): string {
  if (phase.kind === 'switching' && phase.to === option) return 'Starting…'
  if (phase.kind === 'switching' && option === inUse) return 'Stopping…'
  return option === inUse ? 'In use' : 'Not in use'
}

/** The note under the card for a bridge that leaves Autodarts to the owner, or null. */
export function controlNote(control: Control): string | null {
  if (control === null) return 'Update the bridge to stop and start Autodarts with the switch.'
  if (control === 'manual') return 'Stop and start Autodarts yourself when you switch: the bridge only does it for a Linux service install.'
  return null
}
