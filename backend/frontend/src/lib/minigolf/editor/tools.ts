// The hole editor's tools (routes/MinigolfHoleEditor.svelte): the rail's order, keys and hints,
// and the options the Properties panel sets for placing new elements.
import type { Zone } from '$shared/minigolf/types'

export type Tool = 'select' | 'outline' | 'circle' | 'tee' | 'cup' | 'bumper' | 'wall' | 'terrain' | 'bridge' | 'loop' | 'zone' | 'tunnel'

export const TOOLS: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: 'select', label: 'Select', key: 'V', hint: 'Click anything to select it · drag to move · Delete removes' },
  {
    id: 'outline',
    label: 'Outline',
    key: 'O',
    hint: 'Drag corners · click ● to add a corner · click an edge to curve it · Shift draws freely',
  },
  { id: 'circle', label: 'Circle', key: 'I', hint: 'Drag from the centre for a round area · Shift draws freely' },
  { id: 'tee', label: 'Tee', key: 'T', hint: 'Drag the tee box · one tee per hole' },
  { id: 'cup', label: 'Cup', key: 'C', hint: 'Drag the cup · one cup per hole' },
  { id: 'bumper', label: 'Bumper', key: 'B', hint: 'Click on the felt to place a bumper' },
  { id: 'wall', label: 'Wall', key: 'W', hint: 'Drag to draw a wall · snaps to 45°' },
  { id: 'terrain', label: 'Terrain', key: 'R', hint: 'Click for a hill or dip · drag for a ridge or plateau' },
  { id: 'bridge', label: 'Bridge', key: 'G', hint: 'Drag from one end of the bridge to the other · snaps to 45°' },
  { id: 'loop', label: 'Loop', key: 'L', hint: 'Drag from the foot of the loop the way the ball runs in · snaps to 45°' },
  { id: 'zone', label: 'Zone', key: 'Z', hint: 'Drag a strip of sand, ice or a speed pad · a speed pad pushes the way you drag' },
  { id: 'tunnel', label: 'Tunnel', key: 'U', hint: 'Drag from the mouth to where the ball comes out' },
]

export type Brush = 'hill' | 'dip' | 'ridge' | 'plateau' | 'flatten'

export interface ToolOptions {
  bumperSize: 'S' | 'M' | 'L'
  bounce: 'soft' | 'normal' | 'strong'
  wallThickness: 'thin' | 'normal'
  brush: Brush
  /** 0..100: a share of MAX_HEIGHT. */
  strength: number
  /** Radius of a hill or dip, width of a ridge, mm. */
  brushSize: number
  rampSide: 'N' | 'E' | 'S' | 'W'
  zoneSurface: Zone['surface']
}

export const DEFAULT_OPTIONS: ToolOptions = {
  bumperSize: 'M',
  bounce: 'normal',
  wallThickness: 'normal',
  brush: 'hill',
  strength: 40,
  brushSize: 400,
  rampSide: 'S',
  zoneSurface: 'boost',
}

/** The height (or depth) a full-strength terrain brush makes, mm. */
export const MAX_HEIGHT = 200

export const heightOf = (o: ToolOptions) => Math.round((o.strength / 100) * MAX_HEIGHT)
