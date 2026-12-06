// What Dungeon plays from pixelfx (https://github.com/patch-gg/pixelfx at 5294518, copied as is under
// its MIT licence, LICENSE and NOTICE.md): the frame helpers and the effects the battle uses.
export { createFrame, clearFrame, createFx, composite } from "./core/index.js";
export { PAL } from "./core/color.js";
export * as bluntHit from "./fx/impacts/blunt-hit.js";
export * as critHit from "./fx/impacts/crit-hit.js";
export * as snowflakeBurst from "./fx/ice/snowflake-burst.js";
export * as burning from "./fx/status/burning.js";
export * as frozen from "./fx/status/frozen.js";
export * as swordSlash from "./fx/melee/sword-slash.js";
export * as doubleSlash from "./fx/melee/double-slash.js";
export * as lifeSteal from "./fx/shadow/life-steal.js";
export * as shieldBlock from "./fx/impacts/shield-block.js";
export * as spellCharge from "./fx/arcane/spell-charge.js";
export * as groundSlam from "./fx/impacts/ground-slam.js";
export * as thrust from "./fx/melee/thrust.js";
export * as poof from "./fx/spawn/poof.js";
export * as stunned from "./fx/status/stunned.js";
export { hex } from "./core/color.js";
