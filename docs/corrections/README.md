# Correcting a dart

Taken by `e2e/screenshots/51-corrections.spec.ts` (`CORR_SHOTS=before` for the `before-` images, on the old code). Each scene throws T20, S1, S5 on the board and picks the first dart for correction.

The correction picker used to sit in the match column, so opening it shrank and moved the board. It now floats as a sheet over the dart slots, reaching away from the board (down when the board is above the slots, up when it is below them), so it never covers the board and the board keeps its size and place. A tap on another dart on the board picks that dart.

| Layout       | Size      | Before                                         | After                                   |
| ------------ | --------- | ---------------------------------------------- | --------------------------------------- |
| X01 duel     | 1920x1080 | ![](before-x01-duel-1920x1080-selected.jpg)    | ![](x01-duel-1920x1080-selected.jpg)    |
| X01 duel     | 1440x900  | ![](before-x01-duel-1440x900-selected.jpg)     | ![](x01-duel-1440x900-selected.jpg)     |
| X01 duel     | 1180x820  | ![](before-x01-duel-1180x820-selected.jpg)     | ![](x01-duel-1180x820-selected.jpg)     |
| X01 duel     | 820x1180  | ![](before-x01-duel-820x1180-selected.jpg)     | ![](x01-duel-820x1180-selected.jpg)     |
| X01 duel     | 844x390   | ![](before-x01-duel-844x390-selected.jpg)      | ![](x01-duel-844x390-selected.jpg)      |
| X01 duel     | 390x844   | ![](before-x01-duel-390x844-selected.jpg)      | ![](x01-duel-390x844-selected.jpg)      |
| X01 solo     | 1440x900  | ![](before-x01-solo-1440x900-selected.jpg)     | ![](x01-solo-1440x900-selected.jpg)     |
| X01 solo     | 390x844   | ![](before-x01-solo-390x844-selected.jpg)      | ![](x01-solo-390x844-selected.jpg)      |
| X01 party    | 1440x900  | ![](before-x01-party-1440x900-selected.jpg)    | ![](x01-party-1440x900-selected.jpg)    |
| X01 party    | 390x844   | ![](before-x01-party-390x844-selected.jpg)     | ![](x01-party-390x844-selected.jpg)     |
| Cricket duel | 1440x900  | ![](before-cricket-duel-1440x900-selected.jpg) | ![](cricket-duel-1440x900-selected.jpg) |
| Cricket duel | 390x844   | ![](before-cricket-duel-390x844-selected.jpg)  | ![](cricket-duel-390x844-selected.jpg)  |

## The lens

A round magnifier shows the spot you are aiming at, three times bigger by default (the mouse wheel changes it for the open lens), with the segment outlined and its name in the rim ("T20", "Miss", "Cancel" past the board). It draws the board's own picture, so the other darts show in it, and the selected dart sits on the spot with its one ring (no crosshair, no dart labels inside the lens). Placing a new dart (nothing selected, also on the bull off and minigolf boards), a thin crosshair marks the spot: ![](x01-duel-390x844-lens-new-dart.jpg)

- Touch: hold a finger on the board (or drag a dart). The lens floats above the finger, flips below it near the top of the screen and stays whole on screen. Lifting the finger puts the dart there.
- Mouse: with a dart selected, the lens sits over the pointer while it is on the board. A click puts the dart there.
- Keyboard: with a dart selected, the arrow keys move it a step at a time under the lens, Enter puts it there, Escape lets go. A live region reads out the segment.

The board never moves or resizes while the lens is open.

| Size                      | Visit                             | Lens on T20                          | Near miss                                 | Board edge                           |
| ------------------------- | --------------------------------- | ------------------------------------ | ----------------------------------------- | ------------------------------------ |
| Desktop 1920x1080         | ![](x01-duel-1920x1080-visit.jpg) | ![](x01-duel-1920x1080-lens-t20.jpg) |                                           |                                      |
| Desktop 1440x900          | ![](x01-duel-1440x900-visit.jpg)  | ![](x01-duel-1440x900-lens-t20.jpg)  | ![](x01-duel-1440x900-lens-near-miss.jpg) | ![](x01-duel-1440x900-lens-edge.jpg) |
| Tablet landscape 1180x820 | ![](x01-duel-1180x820-visit.jpg)  | ![](x01-duel-1180x820-lens-t20.jpg)  |                                           |                                      |
| Tablet portrait 820x1180  | ![](x01-duel-820x1180-visit.jpg)  | ![](x01-duel-820x1180-lens-t20.jpg)  | ![](x01-duel-820x1180-lens-near-miss.jpg) | ![](x01-duel-820x1180-lens-edge.jpg) |
| Phone landscape 844x390   | ![](x01-duel-844x390-visit.jpg)   | ![](x01-duel-844x390-lens-t20.jpg)   |                                           | ![](x01-duel-844x390-lens-edge.jpg)  |
| Phone portrait 390x844    | ![](x01-duel-390x844-visit.jpg)   | ![](x01-duel-390x844-lens-t20.jpg)   | ![](x01-duel-390x844-lens-near-miss.jpg)  | ![](x01-duel-390x844-lens-edge.jpg)  |

Other layouts, lens on T20:

| Layout       | Desktop 1440x900                        | Phone 390x844                          |
| ------------ | --------------------------------------- | -------------------------------------- |
| X01 solo     | ![](x01-solo-1440x900-lens-t20.jpg)     | ![](x01-solo-390x844-lens-t20.jpg)     |
| X01 party    | ![](x01-party-1440x900-lens-t20.jpg)    | ![](x01-party-390x844-lens-t20.jpg)    |
| Cricket duel | ![](cricket-duel-1440x900-lens-t20.jpg) | ![](cricket-duel-390x844-lens-t20.jpg) |

## Settings

Settings → Game preferences → Corrections, per device: magnification (2x to 5x), lens size (small, medium, large), where the lens floats on touch (above the finger, beside it, or off), the segment name in the rim, snapping a moved dart to the middle of its bed, and a short buzz when the lens crosses into another segment (where the device can vibrate). The card shows the lens live, and the match screen's game settings have the magnification and a link to the rest.

| Desktop 1440x900           | Phone 390x844             | Beside the finger, large                  |
| -------------------------- | ------------------------- | ----------------------------------------- |
| ![](settings-1440x900.jpg) | ![](settings-390x844.jpg) | ![](x01-duel-390x844-lens-side-large.jpg) |
