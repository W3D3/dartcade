// Tooltips keep out of the way of the action: while a dart's pop or the enemies' turn plays, the battle
// screen pauses them (an open one closes) so none covers what is happening.
export const tipGate = $state({ paused: false })
