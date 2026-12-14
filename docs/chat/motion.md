# Chat motion

All of it is 150 to 250 ms, transform and opacity only, and off under `prefers-reduced-motion` (state changes instantly). Classes come from `lib/chat/motion.ts`; keyframes are `--animate-chat-*` in `app.css`.

| Moment               | Before                           | After                                                                                                                                   |
| -------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| You send             | the line pops in at once, dimmed | slides in from the composer's side, dimmed while "Sending…", full opacity when confirmed                                                |
| Send is refused      | line turns red                   | the same, with one short side-to-side shake; Retry shakes it again                                                                      |
| A line arrives       | appears                          | slides in from its side. Only lines that arrive while the chat is open, never the ones it opened with or older ones loaded on scroll up |
| Scroll               | jumps to the newest line         | glides to it, only if you were already at the bottom; opening a chat still lands instantly                                              |
| Typing               | appears                          | fades in                                                                                                                                |
| System and day lines | appear                           | fade in                                                                                                                                 |
| Chats list           | a chat jumps to the top          | rows slide to their new place (flip); the unread badge scales in and fades out                                                          |
| Send, quick replies  | no feedback                      | shrink slightly while pressed                                                                                                           |

Not animated on purpose: day dividers and the lobby's event lines (they have no arrival time to tell a new one from one on open), the typing bubble leaving (a canceled exit animation threw in tests, so it just goes) and the pending line turning into the confirmed one (the confirmed line is a new element and does not replay the entrance).
