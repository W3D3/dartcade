// Starting points for a new webhook (spec: UI, Presets): templates only, the player fills in their
// address and token. Each sets what its receiver expects; the name and event can be changed after.
import { WEBHOOK_LIMITS } from '$shared/webhooks/rules.js'
import { blankDraft, type Draft } from './model'

export type Preset = { id: string; label: string; about: string; draft: () => Draft }

const remote = WEBHOOK_LIMITS.timeoutMs.remote.default
const local = WEBHOOK_LIMITS.timeoutMs.local.default
const always: Draft['conditions'] = { player: 'me', modes: null, myBoard: false, value: null }

export const PRESETS: Preset[] = [
  {
    id: 'ha-webhook',
    label: 'Home Assistant webhook',
    about: 'Triggers an automation with a Webhook trigger, from your bridge',
    draft: () => ({
      ...blankDraft(),
      name: 'Home Assistant: 140 or more',
      target: 'local',
      timeoutMs: local,
      url: 'http://homeassistant.local:8123/api/webhook/dartcade-140',
      body: '{\n  "event": "{{event}}",\n  "player": "{{player}}",\n  "score": {{score}}\n}',
    }),
  },
  {
    id: 'ha-service',
    label: 'Home Assistant service call',
    about: 'Calls a service through the REST API with a long-lived token, from your bridge',
    draft: () => ({
      ...blankDraft(),
      name: 'Home Assistant: flash on a 180',
      event: 'visit.180',
      conditions: always,
      target: 'local',
      timeoutMs: local,
      url: 'http://homeassistant.local:8123/api/services/light/turn_on',
      headers: [{ name: 'Authorization', value: 'Bearer ', set: false }],
      body: '{\n  "entity_id": "light.living_room",\n  "flash": "short"\n}',
    }),
  },
  {
    id: 'wled',
    label: 'WLED JSON API',
    about: 'Sets a WLED strip’s state directly, from your bridge',
    draft: () => ({
      ...blankDraft(),
      name: 'WLED: fireworks on a 180',
      event: 'visit.180',
      conditions: always,
      target: 'local',
      timeoutMs: local,
      url: 'http://192.168.0.50/json/state',
      body: '{\n  "on": true,\n  "bri": 255,\n  "seg": [{ "fx": 42 }]\n}',
    }),
  },
  {
    id: 'chat',
    label: 'Chat message',
    about: 'Posts to a chat webhook that takes {"content": …} (Discord style); edit the key for others',
    draft: () => ({
      ...blankDraft(),
      name: 'Post my wins',
      event: 'game.finished',
      conditions: always,
      timeoutMs: remote,
      url: 'https://',
      body: '{\n  "content": "{{winner}} won a game of {{modeName}}"\n}',
    }),
  },
  {
    id: 'generic',
    label: 'Generic JSON',
    about: 'Sends the whole event as JSON, for your own server',
    draft: () => ({
      ...blankDraft(),
      name: 'Every visit',
      conditions: { ...always, player: 'any' },
      timeoutMs: remote,
      url: 'https://',
      body: '{{payload}}',
    }),
  },
]

/** A preset's draft for this player: a local one starts on their first board whose bridge can send it. */
export function fromPreset(p: Preset, boards: { id: string; canSendWebhooks: boolean }[]): Draft {
  const d = p.draft()
  return d.target === 'local' ? { ...d, boardId: (boards.find(b => b.canSendWebhooks) ?? boards.at(0))?.id ?? null } : d
}
