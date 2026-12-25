# Profile hover card: no pop-in

Cause: `ProfileCardGate` swapped the skeleton for the card, and the card mounted with a `fade-in`
(opacity 0 to 1). For the first frames the popover showed an empty card, so the skeleton seemed to
vanish before the card appeared. The fetch also only started once the popover opened (after the
350 ms open delay).

Now the card replaces the skeleton in the same frame, and the fetch starts on mouse enter. The
Profile page's own hero keeps its fade.
Evidence (`e2e/screenshots/69-profile-hover.spec.ts`, profile request delayed 4 s, every animation frame
of the popover recorded in the page): the skeleton (`popover-skeleton.png`) and the loaded card
(`popover-loaded.png`) are the same size. Before the fix the first card frame had opacity 0
(`Expected "card:1", received "card:0"`); after it the first card frame is fully visible and no frame is
empty. DOM test: `lib/__tests__/profileCardGate.dom.test.ts`.
