// What the coach board draws over the muted board, in its viewBox units (1 unit = 1 mm): a dart's
// pin and the name tags. The drawing (BoardTag, DartPins) and the tag placement (pinLayout) both
// read these, so a size changes in one place.

/** A dart's pin; the selected one is a little larger and carries the pulsing ring */
export const PIN = { radius: 9, selectedRadius: 11, stroke: 3 } as const

const FONT_SIZE = 20
/** A name tag: sizes follow the font (em fractions of Barlow Condensed Bold) */
export const TAG = {
  fontSize: FONT_SIZE,
  height: FONT_SIZE * 1.3,
  /** A character's advance, and the room left and right of the text */
  charWidth: FONT_SIZE * 0.55,
  padX: FONT_SIZE * 0.35,
  radius: FONT_SIZE * 0.35,
  stroke: 2,
} as const

/** The faint dashed line from a dart that missed to its target's bed, and the leader line from a pin to its moved tag */
export const GUIDE = { stroke: 2, dash: '6 5', opacity: 0.45 } as const

/** A box in viewBox units, (x, y) its top-left corner */
export type Box = { x: number; y: number; w: number; h: number }

export const tagWidth = (name: string) => name.length * TAG.charWidth + 2 * TAG.padX

/** The tag of `name` whose centre-left edge is at (x, y) */
export const tagBoxAt = (name: string, x: number, y: number): Box => ({ x, y: y - TAG.height / 2, w: tagWidth(name), h: TAG.height })
