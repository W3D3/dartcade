# Dungeons & Darts sounds

Every file here is a **placeholder** made by `scripts/gen-dungeon-audio.mjs` from sine, square and noise with a
seeded generator, so the files are ours (CC0 by construction) and the same on every run. No third-party audio
is in this repo. Rerun the script with `node scripts/gen-dungeon-audio.mjs`; it rewrites every `.wav`.

- `sfx/<id>.wav`: a sound effect. `sfx/<id>-2.wav`, `-3`, ... are variations; one is picked at random each play.
- `music/<track>.wav`: a music track (a four second loop, or a stinger for victory and defeat).

The ids are the keys of `SFX` and `MUSIC` in `src/lib/dungeon/audio/registry.ts`, with each sound's volume,
pitch variation and voice limit. `registry.test.ts` fails for an id without a file and for a file no id uses.

## Replacing a placeholder

Drop a real file next to it with **the same name**: `sfx/coin.ogg` replaces `sfx/coin.wav`. The formats are
tried in the order `ogg`, `mp3`, `wav`, so you do not have to delete the placeholder. A loop must end where it
starts (no click, no silence) or it will pump every four seconds.

Then add its licence to `CREDITS.md` here (author, source, licence), because the repo is public. The sound lab
(`#/admin/dungeon?tab=sounds`) shows each entry's files and whether it is still a placeholder.

A new sound is one entry in the registry plus a file (and a recipe in the script if you want a placeholder).
