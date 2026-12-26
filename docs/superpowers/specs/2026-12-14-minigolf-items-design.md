# Minigolf items: bridge, loop, speed pads, sand and ice, tunnel

Course pieces a hole builder places on top of the ground, in the hole editor only. Players see them in
the 3D view and play over them; nothing else changes for them.

## Order

1. The shared base and the bridge (this design's first PR).
2. The loop.
3. Zones: speed pads (a push along a direction, or a brake) and sand and ice (more or less friction).
4. The tunnel: the ball goes in one mouth and comes out of another, with its speed and direction kept.

## Non-goal: items that depend on timing

No windmill, rotating bar, drawbridge or gate on a cycle, moving platform, nor anything else whose
effect depends on when the ball gets there (the owner's decision, 2026-12-14): it doesn't fit how the
mode is played. Every putt is simulated from time zero and a stroke is replayed by its tries, so an
item may only depend on where the ball is and how fast it moves. Add only static items.

## Bounds

A saved hole reaches the server: publish runs `holeChecks` (which starts with `validateHole` and skips an
item `validateHole` refused) on the request thread, and a game plays only published holes
(`prepareConfig` replaces any holes a config brings with the published course). So `validateHole`
bounds every item before anything builds it:

- its points must lie on the felt of a valid outline (`MAX_SPAN`, 20 m across); with a broken outline
  every item is refused, so nothing unbounded gets past
- widths at most `MAX_ITEM_WIDTH` (1000 mm), a bridge's ramps at most `MAX_RAMP` (1500 mm), a loop's
  radius 80 to 200 mm
- at most `MAX_ITEMS` (24) items on a hole; `holeSchema` already caps every list's length

Each item kind comes with a test that feeds it hostile values.

## Data

A hole gains `items?: Item[]`, a union in the same style as `slopes` (`{ bridge: Bridge }`, later
`{ loop }`, `{ zone }`, `{ tunnel }`). It is optional and added to `holeSchema` and both API schemas
(`MinigolfHole` in `schema/game-ws-v1.json` and `schema/api-v1.yaml`), so no migration: a stored hole
without items is the same JSON as before.

A game copies its holes and physics into its config when it starts, and its replay plays the shots
again from that copy. A hole without items runs exactly the code it ran before (the same colliders, in
the same order, and the same arithmetic), so official courses and old games replay identically; the
courses' golden-shot snapshots check that.

## The ground is one height, an item adds a second surface

The ground is a height map (`3d/ground.ts`, `heightAt`), meshed into one Rapier trimesh. A bridge has a
lane under it, so it can't be part of the height map. Each kind lives in `3d/items/<kind>.ts` and
describes itself as an `ItemShape` (`top`, `build`, `rails`, `footprint`); `shapeOf` in `3d/items.ts` is
the one place that tells the kinds apart, and the shapes are built once per hole. From them:

- `itemMesh(hole)`: the items' solid shape as triangles. The physics adds it as a second trimesh and the
  3D view draws the same triangles, so what is drawn is what the ball meets.
- `itemRails(hole)`: rail blocks standing on an item, built like the walls.
- the footprint: picking in the editor, the selection outline and the checks that hold for every kind
  (inside the outline, no cup under it, the tee not under it).
- `surfaceAt(hole, p, z)`: what a ball whose centre is at height `z` rolls on at `p`: the highest of the
  ground and the items' tops below its centre. The physics' friction, rest and out-of-bounds checks use
  it instead of `heightAt`, so a ball on a deck slows down and rests there, and one under it rolls on.

Geometry is arithmetic and square roots only, like `geometry.ts`, so every engine builds the same
shapes. The server's simulation is the one that counts; the editor's test bot runs in the browser.

## A ball's height

A ball resting on a bridge's deck and one under it are at the same `[x, y]`. On a hole with items a
shot's `rest` carries the ball centre's height as a third number (`PathPt`), the game keeps it in the
ball's position and the snapshot sends it, so the next putt starts on the deck. On a hole without items
`rest` stays `[x, y]`, so nothing changes there.

## The bridge

`{ from, to, width, height, ramp, rails }`: a straight track from `from` to `to`. Each ramp eases up
(smoothstep) from the ground at its end to the flat deck `height` mm above the flat felt, so a ball rolls
onto it without a step. The deck is `DECK` (20 mm) thick; a ball rolls under it where the ground is
low enough. With `rails`, 40 mm rails along both edges keep the ball on it; without, it can fall off.

Measured on a 1.5 m bridge, 120 mm high with 400 mm ramps, 700 mm in front of the ball: below about 45%
power the ball rolls back down the ramp, from 46% to 62% it stops on the deck, stronger putts cross it.

Checks: an error for no length, a width under three balls, a height outside 0 to 300 mm, a ramp of 0,
and a cup under the deck; warnings for a deck past the outline, no room to roll on or off at an end
(past the outline or on a wall), ground coming up through the deck and the tee under it.

Editor: the Bridge tool (G) draws one by dragging from end to end, snapping to the grid and 45°; the
Properties panel sets its width, height, ramp length and rails. The 2D view draws the deck in wood with
its ramps shaded.

## The loop

`{ at, dir, radius, width? }`: the foot of the loop and the way the ball runs in. The track leaves the felt at
a tangent, rides a vertical circle and comes down one lane (`LOOP_SHIFT`, 160 mm) to the right. Its
points come from the rational parametrisation of a quarter circle, turned by quarters, so no
trigonometry. The track's surface never pushes sideways, so its guards steer the ball over: the way up
is straight (a ball that falls off the top lands back on its own lane and rolls out behind the foot),
the shift eases in and out between a quarter and three quarters of the turn, and the last quarter runs
straight, so the ball comes out heading the way it went in.

The track has no top for `surfaceAt`, so the ball counts as in the air on it: no felt friction, and it
never rests there. It stays on over the top when v² ≥ 5 g (radius − ball) at the foot. Measured with
1.5 m of felt in front of a 150 mm loop: the theory asks for 92% power, 90% falls back out, 95% gets
round; a 200 mm loop can't be done from there at all, which is why radii are 80 to 200 mm and a new
loop is 120 mm.

The track stays two balls wide (`LOOP_WIDTH`, 100 mm) and what the builder widens is the way in,
`width` (100 to 300 mm, 200 when absent, `LOOP_MOUTH`): two guide rails on the felt in front of the
foot form a funnel from that width down to the track, one mm of narrowing per side for every 6 mm of
length (`funnelSides`, 300 mm long by default, 600 at 300 mm), so a dart's aim has a bigger mark to
hit and the rails carry a ball that arrives a little off the line onto the track. A wider _track_
was tried first and fails: the lane it comes down on must move further right, and the guards can no
longer steer the ball over (it keeps its sideways speed and leaves off line, or falls off the top).
At 110 mm radius and 95% power a putt 3° off the line round a bare track misses (it runs off the
track's edge), while the default and the widest way in take it round and out on the right lane.

Checks: an error for a radius outside 80 to 200 mm, a width outside 100 to 300 mm, no direction, a cup inside its footprint, and a wall through it (the funnel included);
warnings for no straight run-up (three radii of clear felt in front of the foot) and no room to roll
out. Editor: the Loop tool (L) drags from the foot the way the ball runs in; Properties sets the radius and the way in.
The 2D view draws the track's band from above, the 3D view the same triangles as the physics.

## Zones: speed pads, sand and ice

`{ from, to, width, surface }`: a strip of different felt (`items/strip.ts`, shared with the bridge's
deck). It has no solid shape; its `ItemShape.feel` tells the roll how the felt under the ball feels:
`friction` as a share of the felt's and a `push` along the strip. Sand is 4 times the felt's friction,
ice a quarter, a speed pad pushes 3000 mm/s² from `from` towards `to`, so it speeds a ball rolling with
it and turns one rolling against it. A zone counts only for a ball on the felt there (not one on a
bridge over it), and a ball never rests on a speed pad. On plain felt the feel is a factor of 1 and no
push, so a hole without zones rolls exactly as before. Measured: a half-power putt reaching 1 m of
sand after 1 m of felt stops about 300 mm in, as v² / (2 × 4 × friction) says.

Checks: an error for no length or no width; a warning past the outline. A cup or tee on a zone is
fine. Editor: the Zone tool (Z) drags the strip (a speed pad pushes the way it was dragged) with the
surface picked in Properties, which also changes a selected zone's surface and width. The 2D view draws
it in its colour with chevrons on a speed pad, the 3D view as a patch on the felt.

## The tunnel

`{ from, to }`: a round mouth (`TUNNEL_R`, 70 mm) at `from` and an exit at `to`. A ball whose centre
rolls within the mouth (less a ball's radius) on the felt comes out at the exit, as fast and heading
the same way: `ItemShape.warp` names the exit and the roll moves the body there, velocity kept. A
tunnel has two parts, so every shape's `footprint` is a list of polygons; picking, the selection and
the checks go through all of them. The path jumps from the mouth to the exit; the views draw both as
dark holes in a wooden ring (the exit with a dot in 2D) and a faint line between them in 2D.

The warp waits while another ball lies within a ball's width of the exit (the ball rolls over the mouth
instead), so it never lands on a resting ball.

Checks: an error for an end off the felt, an exit within two mouths' widths of its own mouth, a cup on
either end, an exit inside a tunnel mouth (a ball would bounce between them), in a bumper's reach or on
another item's solid shape (the ball is put down there); warnings for an exit on a wall and the tee on
either end.

## Bots

The editor's test bot simulates every putt; each simulation stops after `maxTime`, so it can't hang.
On a hole with items it also tries a full putt, since a loop needs one.
The in-game bot never simulates: it plans on a flat map of the felt, where a bridge is plain felt (a
ball can cross it or pass under it). A tunnel is a link in that map (`distanceField` in `bot.ts`): the
cells under its mouth are as far from the cup as its exit, so both bots see a tunnel as a shortcut. On a climb it may putt too softly, and the next try of the visit
corrects the strength, as it does on slopes.
