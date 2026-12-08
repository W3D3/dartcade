# Correcting a dart

Taken by `e2e/screenshots/51-corrections.spec.ts` (`CORR_SHOTS=before` for the `before-` images, on the old code). Each scene throws T20, S1, S5 on the board and picks the first dart for correction.

The correction picker used to sit in the match column, so opening it shrank and moved the board. It now floats over the screen, above the slots (below them when there is no room), and the board keeps its size and place.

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
