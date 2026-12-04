#!/usr/bin/env node
// Uploads a folder of Dungeons & Darts art to a deployment's art library through the admin API.
// Pairs NAME.png with NAME.gif ("magic ring.png" + "magic ring.gif" -> slug magic-ring); a lone PNG is a still,
// a lone GIF needs its PNG too. Images that are already in the library are skipped.
//
//   DARTCADE_URL=http://localhost:3000 DARTCADE_COOKIE='better-auth.session_token=…' \
//     node scripts/import-dungeon-art.mjs ~/art-pack
//
// DARTCADE_COOKIE is the Cookie header of a signed-in admin (copy it from the browser's dev tools).
// The images are only read and sent: nothing in the folder is run, and nothing is copied into the repository.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

const dir = process.argv[2]
const base = (process.env.DARTCADE_URL ?? '').replace(/\/$/, '')
const cookie = process.env.DARTCADE_COOKIE
if (!dir || !base || !cookie) {
  console.error('Usage: DARTCADE_URL=… DARTCADE_COOKIE=… node scripts/import-dungeon-art.mjs <folder>')
  process.exit(2)
}

const slugify = name =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const names = new Map()
for (const file of readdirSync(dir)) {
  const ext = extname(file).toLowerCase()
  if (ext !== '.png' && ext !== '.gif') continue
  const name = basename(file, extname(file))
  names.set(name, { ...names.get(name), [ext.slice(1)]: join(dir, file) })
}

let added = 0
let skipped = 0
let failed = 0
for (const [name, files] of [...names].sort()) {
  if (!files.png) {
    console.error(`${name}: no PNG next to the GIF, skipped`)
    failed += 1
    continue
  }
  const body = { name, slug: slugify(name), png: readFileSync(files.png).toString('base64') }
  if (files.gif) body.gif = readFileSync(files.gif).toString('base64')
  const res = await fetch(`${base}/api/admin/dungeon/art`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
  if (res.status === 201) added += 1
  else if (res.status === 409 && (await res.text()).includes('already')) skipped += 1
  else {
    failed += 1
    console.error(`${name}: ${res.status} ${await res.text()}`)
  }
}
console.log(`${added} added, ${skipped} already there, ${failed} failed`)
process.exit(failed ? 1 : 0)
