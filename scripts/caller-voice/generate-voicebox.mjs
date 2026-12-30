#!/usr/bin/env node
// Generates "English (Derek)", the default caller voice, from lines.json with a local Voicebox
// app (https://voicebox.sh), in two moods of one cloned voice: calm for ordinary scores, excited
// for the big calls. Run this on a developer machine; the app only ships the resulting clips and
// manifest. See README.md.
//
// Usage: node generate-voicebox.mjs [key…]  (keys given: only those clips, made anew; without
// keys, clips already in dist/ are kept, so an interrupted run goes on where it stopped)

import { execFile } from 'node:child_process'
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const HERE = dirname(fileURLToPath(import.meta.url))
const VOICEBOX = process.env.VOICEBOX_URL ?? 'http://127.0.0.1:17493'
/** The voice's clones in Voicebox, one per mood. */
const PROFILES = { calm: 'Dartcade Caller Calm A', excited: 'Dartcade Caller' }
const ENGINE = 'qwen'
/** Another seed says a line another way: for a clip that came out wrong. */
const SEED = Number(process.env.VOICE_SEED ?? 180)
const VOICE_ID = 'en-derek'
const VOICE_NAME = 'English (Derek)'
const OUT_DIR = join(HERE, '..', '..', 'backend', 'frontend', 'public', 'voices', VOICE_ID)
/** The untrimmed takes, git-ignored. */
const RAW_DIR = join(HERE, 'dist', VOICE_ID)

/** The model sometimes adds a stray sound after the line: a pause this long ends the clip. */
const MAX_PAUSE_S = 0.6
const SILENCE = 'noise=-35dB'

const filenames = (key, count) => (count === 1 ? [`${key}.mp3`] : Array.from({ length: count }, (_, i) => `${key}-${i + 1}.mp3`))
const exists = path =>
  access(path).then(
    () => true,
    () => false,
  )

/** The big calls are the lines with an exclamation mark, and every "Game on". */
const moodOf = (key, text) => (text.includes('!') || key === 'gameon' ? 'excited' : 'calm')

async function voicebox(path, body) {
  const post = body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(`${VOICEBOX}${path}`, post)
  if (!res.ok) throw new Error(`Voicebox ${path}: ${res.status} ${await res.text()}`)
  return res
}

async function synthesize(profileId, line, wavPath) {
  const text = /[.!?]$/.test(line) ? line : `${line}.`
  const request = { profile_id: profileId, text, language: 'en', engine: ENGINE, seed: SEED, require_downloaded: true }
  const { id } = await (await voicebox('/generate', request)).json()
  for (;;) {
    const { status, error } = await (await voicebox(`/history/${id}`)).json()
    if (status === 'completed') break
    if (status === 'failed') throw new Error(`"${text}" failed: ${error}`)
    await sleep(250)
  }
  await writeFile(wavPath, Buffer.from(await (await voicebox(`/audio/${id}`)).arrayBuffer()))
}

/** Where the line ends: the first long pause after it started, or null when there is none. */
async function lineEnd(wavPath) {
  const detect = `silencedetect=${SILENCE}:d=${MAX_PAUSE_S}`
  const { stderr } = await run('ffmpeg', ['-nostdin', '-hide_banner', '-i', wavPath, '-af', detect, '-f', 'null', '-'])
  const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map(m => Number(m[1]))
  return starts.find(s => s > 0.05) ?? null
}

/** Cuts what follows the line, trims silence, evens the loudness and encodes a small mono MP3. */
async function encode(wavPath, mp3Path) {
  const end = await lineEnd(wavPath)
  const trimStart = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1:detection=peak'
  const filter = [
    ...(end === null ? [] : [`atrim=end=${end + 0.2}`]),
    trimStart,
    'areverse',
    trimStart,
    'afade=t=in:d=0.08',
    'areverse',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
  ].join(',')
  await run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', wavPath, '-af', filter, '-ac', '1', '-ar', '22050', '-b:a', '48k', mp3Path])
}

async function duration(path) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])
  return Number(stdout)
}

async function main() {
  const { backend_variant: variant } = await (await voicebox('/health')).json()
  const profiles = await (await voicebox('/profiles')).json()
  const profileIds = {}
  for (const [mood, name] of Object.entries(PROFILES)) {
    profileIds[mood] = profiles.find(p => p.name === name)?.id
    if (!profileIds[mood]) throw new Error(`Voicebox has no voice named "${name}" (README.md says how to make it)`)
  }
  console.log(`Voicebox runs on ${variant}`)

  const lines = JSON.parse(await readFile(join(HERE, 'lines.json'), 'utf8'))
  await mkdir(OUT_DIR, { recursive: true })
  await mkdir(RAW_DIR, { recursive: true })

  const only = process.argv.slice(2)
  const manifestPath = join(OUT_DIR, 'manifest.json')
  const clips = only.length > 0 && (await exists(manifestPath)) ? JSON.parse(await readFile(manifestPath, 'utf8')).clips : {}
  const keys = only.length > 0 ? only : Object.keys(lines)
  const suspects = []
  let done = 0

  for (const key of keys) {
    const texts = lines[key]
    if (!texts) throw new Error(`No line for ${key} in lines.json`)
    const names = filenames(key, texts.length)
    clips[key] = names
    for (const [i, name] of names.entries()) {
      const wavPath = join(RAW_DIR, name.replace(/mp3$/, 'wav'))
      const mp3Path = join(OUT_DIR, name)
      if (only.length > 0 || !(await exists(wavPath))) await synthesize(profileIds[moodOf(key, texts[i])], texts[i], wavPath)
      await encode(wavPath, mp3Path)
      // Far too short or long for its words: likely cut off, or with sounds that aren't in the line
      const seconds = await duration(mp3Path)
      const words = texts[i].split(/[\s-]+/).length
      if (seconds < 0.35 + 0.12 * words || seconds > 1 + 0.55 * words) suspects.push(`${name} (${seconds.toFixed(2)} s, "${texts[i]}")`)
    }
    done++
    if (done % 20 === 0 || done === keys.length) console.log(`  ${done}/${keys.length} keys done`)
  }

  await writeFile(manifestPath, JSON.stringify({ id: VOICE_ID, name: VOICE_NAME, clips }, null, 2) + '\n')
  const files = Object.values(clips).flat()
  const sizes = await Promise.all(files.map(async f => (await stat(join(OUT_DIR, f))).size))
  console.log(`Wrote ${files.length} clips, ${(sizes.reduce((a, b) => a + b, 0) / 1024 / 1024).toFixed(2)} MiB total.`)
  if (suspects.length > 0) console.log(`Listen to these, their length is odd:\n  ${suspects.join('\n  ')}`)
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})
