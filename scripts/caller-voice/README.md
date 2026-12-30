# Caller voice generator

Generates the built-in "English (Adam)" caller voice shipped at
`backend/frontend/public/voices/en-adam/`. This is a one-off developer tool: it is not
one of the app's dependencies and its output (small MP3 clips + a manifest) is what the
app actually ships, not this script or its model weights.

It uses [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0 weights)
through [`kokoro-js`](https://www.npmjs.com/package/kokoro-js) (Apache-2.0), voice
`am_adam`, run entirely on CPU, no network calls beyond the first model download.

## Setup

```sh
cd scripts/caller-voice
npm install
```

This downloads `kokoro-js` and the ONNX model (`onnx-community/Kokoro-82M-v1.0-ONNX`,
q8 quantised, a few hundred MB) into `node_modules/@huggingface/transformers/.cache`.
It only needs to happen once; re-running `generate.mjs` reuses the cached model.

You also need Nix: the script trims and encodes with ffmpeg, which it always runs as
`nix shell nixpkgs#ffmpeg -c ffmpeg ...` (an `ffmpeg` on your `PATH` isn't used). To fetch
it into the Nix store once, ahead of the first run:

```sh
nix shell nixpkgs#ffmpeg -c ffmpeg -version
```

## Running

```sh
cd scripts/caller-voice
node generate.mjs
```

This reads `lines.json` (the lines per key — dart scores (all that three darts can make), `gameshot`/`matchshot`/
`busted`/`gameon` variants, `gameshot_leg_1`…`gameshot_leg_15` ("Game shot, and the nth leg"), `bulling_start`,
`require_N`), synthesises each line with
Kokoro, and for every clip:

1. Trims leading/trailing silence (`silenceremove`).
2. Normalises loudness so every clip is at a consistent level (`loudnorm`).
3. Downmixes to mono and encodes to a small MP3 (~48 kbps, 22.05 kHz).

Output goes to `backend/frontend/public/voices/en-adam/`: one `<key>.mp3` per key with a
single line, or `<key>-1.mp3`, `<key>-2.mp3`, … for keys with several variants, plus a
`manifest.json` listing them (`{ id, name, clips: { "<key>": ["<file>.mp3", …] } }`).

After running, check the total folder size (target: well under 3 MB) and spot-listen to
a few clips — especially the shortest and longest — since nothing here verifies that the
model's output actually sounds right.

## Editing the lines

Edit `lines.json` and re-run `node generate.mjs`; it regenerates every clip (a full run takes
a few minutes on CPU). To make only some clips, name their keys (`node generate.mjs and`): the
other clips and their manifest entries stay as they are. Keep the key names in sync
with what the app's caller expects (see `backend/frontend/src/lib/caller/`).

## The default voice, Derek

`generate-voicebox.mjs` makes the default caller voice, "English (Derek)"
(`backend/frontend/public/voices/en-derek/`), from the same `lines.json`. It needs Node 22,
`ffmpeg` on your `PATH` and [Voicebox](https://voicebox.sh) running (`VOICEBOX_URL`, default
`http://127.0.0.1:17493`) with its Qwen TTS 1.7B model and the two cloned voices below.

The voice was first designed in Voicebox from a description, several lines in one take. A
designed voice changes from clip to clip, so that take was cloned (Voicebox → clone a voice, the
take as the reference). A clone also copies the mood of its reference, so there are two:

- "Dartcade Caller", from the whole take, for the big calls: the lines with an exclamation mark
  (100 and up, the game shots) and "Game on".
- "Dartcade Caller Calm A", from the take's first two lines ("Twenty-six. Sixty."), for the rest.

```sh
cd scripts/caller-voice
node generate-voicebox.mjs          # every clip; goes on where an interrupted run stopped
node generate-voicebox.mjs 60 180   # only these keys, made anew
VOICE_SEED=181 node generate-voicebox.mjs 82   # said another way, for a clip that came out wrong
```

It cuts off the stray sounds the model sometimes adds after a line and names the clips whose
length is odd for their words: listen to those.
