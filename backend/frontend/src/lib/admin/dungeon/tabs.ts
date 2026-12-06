import type { Component } from 'svelte'
import { Boxes, FlaskConical, Gauge, Ghost, Image as ImageIcon, LayoutDashboard, Music, Sparkles, Target } from '@lucide/svelte'

type Loaded = { default: Component }

export type DungeonTab = {
  id: string
  title: string
  icon: Component
  /** One line for the Overview's list. */
  blurb: string
  /** The tab's code, fetched when it opens: the labs bring the pixel effects and the audio engine, the editors the whole content. */
  load: () => Promise<Loaded>
}

/**
 * Every tab of the Dungeons & Darts admin page (`#/admin/dungeon/<id>`), in order, admins only like the page. The one place that
 * lists them: the tab bar, the Overview and the routes read it, and `tabs.test.ts` fails when one has no component.
 */
export const DUNGEON_TABS: readonly DungeonTab[] = [
  {
    id: 'overview',
    title: 'Overview',
    icon: LayoutDashboard,
    blurb: 'What is in the game, what is overridden and who changed it last',
    load: () => import('$lib/components/dungeon/admin/OverviewTab.svelte'),
  },
  {
    id: 'enemies',
    title: 'Enemies',
    icon: Ghost,
    blurb: 'Stats, patterns, defences and where each enemy shows up',
    load: () => import('$lib/components/dungeon/admin/EnemiesTab.svelte'),
  },
  {
    id: 'artifacts',
    title: 'Artifacts',
    icon: Boxes,
    blurb: 'The relics a hero carries',
    load: () => import('$lib/components/dungeon/admin/ArtifactsTab.svelte'),
  },
  {
    id: 'segments',
    title: 'Segment items',
    icon: Target,
    blurb: 'What a dart on a number does, and the start board',
    load: () => import('$lib/components/dungeon/admin/SegmentsTab.svelte'),
  },
  {
    id: 'art',
    title: 'Art library',
    icon: ImageIcon,
    blurb: 'The images artifacts show, with their animations',
    load: () => import('$lib/components/dungeon/admin/ArtTab.svelte'),
  },
  {
    id: 'animations',
    title: 'Animations',
    icon: Sparkles,
    blurb: 'Play every animation on the game’s own stage',
    load: () => import('$lib/components/dungeon/lab/AnimationLab.svelte'),
  },
  {
    id: 'sounds',
    title: 'Sounds',
    icon: Music,
    blurb: 'Every music track and sound effect, with its file',
    load: () => import('$lib/components/dungeon/audio/SoundLab.svelte'),
  },
  {
    id: 'playground',
    title: 'Playground',
    icon: FlaskConical,
    blurb: 'Set up any situation and throw darts at the engine',
    load: () => import('$lib/components/dungeon/admin/PlaygroundTab.svelte'),
  },
  {
    id: 'simulate',
    title: 'Simulate',
    icon: Gauge,
    blurb: 'Bot runs on the saved content, and a real run on your board',
    load: () => import('$lib/components/dungeon/admin/SimulateTab.svelte'),
  },
]

export const DEFAULT_TAB = DUNGEON_TABS[0].id

export const findTab = (id: string | undefined | null): DungeonTab | undefined => DUNGEON_TABS.find(t => t.id === id)

export const tabHref = (id: string): string => `/admin/dungeon/${id}`

/**
 * Where an address from before the tabs goes: the lab's `?tab=animations&s=…` and `?tab=sounds`, and an unknown tab, which show the Overview.
 * Null: nothing to redirect, the address is a tab's (or the bare page, which is the Overview).
 */
export function legacyTarget(tab: string | undefined | null, querystring: string): string | null {
  const q = new URLSearchParams(querystring)
  const old = q.get('tab')
  if (old === 'animations' || old === 'sounds') {
    q.delete('tab')
    const rest = q.toString()
    return `${tabHref(old)}${rest ? `?${rest}` : ''}`
  }
  return !tab || findTab(tab) ? null : tabHref(DEFAULT_TAB)
}
