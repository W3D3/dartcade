/** Why a request to a board's bridge got no answer: no bridge to ask, none in time, or its socket closed while it was asked. */
export type NoAnswer = 'offline' | 'timeout' | 'disconnected'

/** The API's error (503) for a board request cut short because the board's bridge disconnected: the SPA shows it
 *  as it is, so it is written for the player. */
export const BRIDGE_DISCONNECTED = "The board's bridge disconnected; try again in a moment."

/** What the API answers (503) for a request a bridge didn't answer. Disconnected is its own: the bridge drops and
 *  reconnects, so trying again helps, where a bridge that never answers may be too old to. */
export const NO_ANSWER_ERROR: Record<NoAnswer, string> = {
  offline: 'board offline',
  timeout: 'board did not answer (update its bridge)',
  disconnected: BRIDGE_DISCONNECTED,
}
