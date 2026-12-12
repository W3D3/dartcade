// Whether a running game can go on with a seat, or has to wait for its player.
// Spec: docs/superpowers/specs/2026-12-12-disconnect-rework.md

/** What can deliver a seat's darts right now. */
export type SeatLink = {
  /** A bot: the server throws for it. */
  bot: boolean
  /** The seat throws at a board whose bridge is connected. */
  boardOnline: boolean
  /** The seat's controller has the game open. */
  screenOpen: boolean
}

/**
 * A seat is present while something can throw for it: a bot, its online board (whoever's account
 * the board is on, and whether the player's own screen is open or not), or its controller's screen
 * (darts by hand: a seat without a board, or one whose board went offline). The game waits for a
 * seat only when none of them is there.
 */
export const seatPresent = (s: SeatLink): boolean => s.bot || s.boardOnline || s.screenOpen
