# Dart Soccer

A game for two players or two teams: win the ball with a bull, then score goals on the doubles.
Behind `gamemode.soccer.enabled` (admins by default).

## Sources

- Primary, the owner's page: [Soccer Dart Rule, chinadart.com](https://www.chinadart.com/darts_playing_rules_soccer.html).
  Two players or teams; the first to ten goals wins. A bull off decides who goes first. A bull,
  single or double, takes the ball, and a side keeps it until the other side hits a bull. Only the
  side with the ball scores, one goal for any double, the inner bull included.
- Second: Darts Corner, [What darts games can you play](https://www.dartscorner.com/blogs/all/what-darts-games-can-you-play)
  (Football, "also known as Soccer"): throw for the bull, then every double (the bull too) is a
  goal; two players or two teams. Their page is behind a bot check, so this is read from the
  search result's summary.
- Not this game: "Football darts" on [DartHelp](https://darthelp.com/games/how-to-play-football-darts/)
  is the American-football variant (a field across 11–bull–6, downs, touchdowns).

## Rules

1. Two sides: two players (singles) or two teams. Each turn is three darts. In teams, players take
   turns across the teams (`games/teams.ts`), and a team shares the ball and the goals.
2. Nobody has the ball at the start.
3. A dart is resolved as it lands, in order (`outcomeOf` in `backend/src/shared/soccer.ts`):
   - without the ball: either bull (25 or the bullseye) wins the ball; a double is wasted;
     anything else does nothing.
   - with the ball: any double or the bullseye is a goal; the outer bull and everything else does
     nothing.
     With **Require unique doubles** (on by default) each double, the bullseye included, scores once per
     side; hitting it again with the ball is no goal (`repeat`, "Already scored").
4. The ball stays with a side across turns, through its goals, until the other side hits a bull.
5. The first side to the goal target wins, on the dart that scores it. Later darts of that visit do
   nothing. There are no ties: the game cannot end level.

## Ambiguities and choices

| Question                                          | Choice                                                                                                                                                                                                            | Why                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who has the ball at kick-off?                     | Nobody; the first bull takes it.                                                                                                                                                                                  | The page: "the players first must take possession". The artboards show "needs a bull" for the side without the ball.                                                                                                                                                                 |
| A bullseye without the ball: ball, goal, or both? | Only the ball.                                                                                                                                                                                                    | The page lists taking possession and scoring as separate steps; one dart does one thing. Soccer-Result shows "Bull, then bullseye".                                                                                                                                                  |
| Ball and goal in one visit                        | Yes, dart by dart: a bull then a double is ball + goal; a double then a bull is wasted + ball.                                                                                                                    | Soccer-BallWon: "Won the ball with dart 1, scored with dart 2".                                                                                                                                                                                                                      |
| Does a goal give the ball away?                   | No.                                                                                                                                                                                                               | The page: "you keep the ball until the other player/team takes possession". Soccer-Result shows a "4 in a row" goal run.                                                                                                                                                             |
| Can the same double score again?                  | Option **Require unique doubles**, on by default (the owner's call): a side scores each double once; hitting it again with the ball is `repeat`, no goal ("Already scored"). Off: every double scores every time. | The page doesn't limit it: "Any double you hit anywhere on the board counts as one goal and scores one point for you or your team." Darts Corner: "each double hit counts as one goal". The owner chose unique doubles as the default; the page's reading stays as the option's Off. |
| Is the bullseye one of the unique doubles?        | Yes: the 21st, it scores once per side too.                                                                                                                                                                       | The page: "The doubles are the thin outer ring and the inner-bullseye." Winning the ball with it is not a goal, so it stays open.                                                                                                                                                    |
| Can a side run out of doubles?                    | No. Each goal takes a new double, so a side below the target (at most 21) always has one left; a target above 21 is refused with unique doubles. Teammates share one set.                                         | The targets offered (3, 5, 10, 20) all fit; no extra end rule needed.                                                                                                                                                                                                                |
| Trebles                                           | Nothing.                                                                                                                                                                                                          | Only doubles count.                                                                                                                                                                                                                                                                  |
| Who throws first?                                 | The bull off (WDC by default; the shared option, can be off).                                                                                                                                                     | The page starts with one dart each at the bull.                                                                                                                                                                                                                                      |
| Goal target                                       | Option: 5, 10 (default), 15, 20.                                                                                                                                                                                  | The page says ten; shorter and longer games are useful.                                                                                                                                                                                                                              |
| More than two players                             | Refused in singles; teams instead.                                                                                                                                                                                | "A game for two players or teams only."                                                                                                                                                                                                                                              |
| A forfeit                                         | Sides ranked by goals, level sides sharing a place (`summarize` needs no winner).                                                                                                                                 | Shared rule.                                                                                                                                                                                                                                                                         |

## Options

`goals` (First to: 3, 5, 10, 20), `unique` (Require unique doubles: on, off; default on), `format` (singles, teams), `bullOff` (off, WDC, PDC; default WDC).

## State and view

The state keeps the side holding the ball, goals per side, the finished turns and the open turn's
darts. Each turn records the thrower, its side, the ball before and after, and each dart's label and
outcome (`ball`, `goal`, `wasted`, `none`). Every stat is a fold over the turns, `soccerStats` in
`shared/soccer.ts`, shared by the server (summary, match stats) and the SPA: goals, shots (darts
thrown with the ball), ball wins (and how many by the bullseye), bullseye goals, doubles without the
ball, turns ending with the ball (possession), the longest goal run and the top double.

The view (`SoccerGame` in `schema/game-ws-v1.json`) carries the ball, goals, the open darts, the
turns and each side's stats; the detail (`SoccerDetail` in `schema/api-v1.yaml`) the turns and each
side's place and goals.

## Bots

Without the ball a bot aims at the bull (either bull wins it), with the ball at the first double its
side may still score in a fixed order (D20, D16, D8, …, the bullseye last). Covered by
`games/botGames.test.ts` (a higher level wins more often) and the scheduler test.

## Caller, lights, stats

- Caller: not score based. It says `gameshot` on the winning goal like other non-score modes.
- Lights: only the common triggers (`game.won`), no Soccer-specific effects yet.
- Profile stats: wins, goals and ball wins (`stats/profileModes.ts`).
- The Stats page's Soccer tab (artboard Stats-Soccer) is not built yet: a follow-up, like the other
  modes' pages.

## Artboards

Soccer-Duel, Soccer-BallWon, Soccer-Defend (match screen states), Soccer-Phone, Soccer-Result
(win screen), Soccer-Details (match details), Stats-Soccer (Stats page, follow-up).
