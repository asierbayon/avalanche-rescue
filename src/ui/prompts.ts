import { PICKUP_RANGE, type Command, type Job, type Rescue } from '../sim/rescue.ts'
import { bearing, distance, wrap } from '../sim/terrain.ts'
import type { Icon } from './icons.ts'

export type Action = Command | 'faceSignal' | 'faceStrike' | 'faceLast' | 'downhill'
type Prompt = [action: Action, icon: Icon, text: string]

const facingAnchor = (g: Rescue) => Math.abs(wrap(bearing(g.player, g.anchor) - g.yaw)) < 0.23

export const workLabels: Record<Job, string> = {
  assess: 'Checking the slope',
  call: 'Calling mountain rescue',
  probe: 'Probing the snow',
  dig: 'Digging',
  clear: 'Uncovering his face',
  care: 'Checking breathing',
}

// The interface can suggest actions or turn the view. It cannot move the player,
// see where the skier is buried or bypass tool and proximity checks.
export function prompt(g: Rescue): Prompt | null {
  if (g.phase !== 'rescue') return null
  if (g.task) return [g.task.kind, 'pause', 'Stop']
  if (g.exposed) {
    if (!g.withinReach) return facingAnchor(g) ? null : ['faceStrike', 'locate', 'Face Léo']
    if (!g.airway) return ['clear', 'cross', 'Uncover face']
    if (!g.cared) return ['care', 'care', 'Check breathing']
    if (!g.called) return ['call', 'call', 'Call rescue']
  }
  if (g.pack && (g.missingGear || g.mistakes.has('pack')) && g.packDistance <= PICKUP_RANGE)
    return ['pack', 'pack', 'Pick up pack']
  if (g.pack && g.missingGear) {
    return Math.abs(wrap(bearing(g.player, g.pack) - g.yaw)) > 0.3 ? ['pack', 'pack', 'Face pack'] : null
  }
  if (g.strike) {
    if (!g.withinReach) return facingAnchor(g) ? null : ['faceStrike', 'locate', 'Face probe']
    if (g.tool !== 'shovel') return g.options.guided ? ['takeShovel', 'shovel', 'Take shovel'] : null
    return ['dig', 'shovel', g.digging ? 'Keep digging' : 'Start digging']
  }
  if (g.tool === 'probe') return ['probe', 'probe', 'Probe here']
  if (g.tool === 'shovel') return ['dig', 'shovel', 'Dig here']
  if (!g.options.guided) return null
  if (!g.checked) return ['assess', 'scan', 'Check the slope']
  if (!g.called) return ['call', 'call', 'Call rescue']
  if (!g.searching) return ['beacon', 'beacon', 'Switch to search']
  const signal = g.reading
  if (signal && signal.turn === null) return ['takeProbe', 'probe', 'Take probe']
  if (signal?.turn && Math.abs(signal.turn) > 0.55) return ['faceSignal', 'locate', 'Face signal']
  if (
    !signal &&
    g.player.z < g.searchOrigin.z - 1 &&
    Math.abs(wrap(bearing(g.player, g.searchOrigin) - g.yaw)) > 0.52
  )
    return ['faceLast', 'locate', 'Face last sighting']
  return null
}

type Guidance = [title: string, tip: string]
export function guidance(g: Rescue): Guidance {
  if (g.exposed) {
    if (!g.withinReach) return ['Return to Léo', 'Move close enough to help him.']
    if (!g.airway) return ['Clear the airway', 'Free his face from the snow first.']
    if (!g.cared) return ['Check breathing', 'Check for normal breathing.']
    return ['Call for help', 'Report the burial to mountain rescue.']
  }
  if (g.pack && g.missingGear) {
    if (g.packDistance <= PICKUP_RANGE) return ['Recover your pack', 'Pick it up to access your gear.']
    return ['Retrieve your pack', 'Move to the pack marker. Your tools are still inside.']
  }
  if (g.strike) {
    if (!g.withinReach) return ['Return to the probe', 'Move to the marker to reach Léo.']
    if (!g.downhill && g.task?.kind === 'dig')
      return ['Slow digging', 'Stop and move downhill of the probe to clear snow faster.']
    if (!g.downhill)
      return [
        'Dig from downhill',
        'Move to “Dig here”, ' + (g.depth * 1.5).toFixed(1) + ' m downhill of the probe.',
      ]
    return [
      'Dig toward the probe',
      'Léo is ' + g.depth.toFixed(1) + ' m deep. Move snow away from the hole.',
    ]
  }
  if (!g.checked && g.player.z < 9)
    return ['Check the slope', 'Look for further avalanche danger before entering the debris.']
  if (!g.called && g.player.z < 9)
    return ['Call for help', 'Report one burial and your location from the ridge.']
  if (!g.searching) return ['Find Léo', 'Switch your beacon from send to search.']
  if (!g.reading) {
    if (g.task?.kind === 'call')
      return ['Calling rescue', 'Sending your location and reporting one burial.']
    return g.player.z < g.searchOrigin.z
      ? ['Pick up a signal', 'Move downhill toward the last place you saw Léo.']
      : ['Search the debris', 'Sweep across the slide path below the last sighting.']
  }
  if (g.tool === 'shovel') return ['Confirm with the probe', 'Pinpoint Léo before digging.']
  if (g.reading.turn !== null) {
    const angle = g.reading.turn
    return [
      'Follow the signal',
      Math.abs(angle) > 2.2
        ? 'Turn around. The signal is behind you.'
        : Math.abs(angle) > 0.35
          ? 'Move ' + (angle < 0 ? 'left' : 'right') + ' and watch for lower readings.'
          : 'Keep moving toward the arrow as the distance falls.',
    ]
  }
  if (g.tool === 'probe')
    return ['Probe the minimum', 'Work in a tight spiral. The ring marks where the probe will enter.']
  return ['Fine search', 'Move slowly in a cross. Take your probe at the lowest reading.']
}

export function perform(g: Rescue, action: Action) {
  if (g.task && g.task.kind !== action) return
  switch (action) {
    case 'faceSignal':
      if (g.reading?.turn) g.yaw = wrap(g.yaw + g.reading.turn)
      g.pitch = -0.31
      break
    case 'faceLast':
      g.face(g.searchOrigin)
      break
    case 'faceStrike':
      if (g.exposed) g.face(g.target, 0.16 - g.depth)
      else if (g.strike) g.face(g.strike)
      break
    case 'downhill':
      g.yaw = 0
      g.pitch = g.player.z < 39 ? -0.39 : -0.26
      break
    default: {
      const previous = g.tool
      const carriedPack = !g.pack
      g.command(action)
      if (action === 'pack' && g.pack && carriedPack) {
        g.pitch = -1.01
      } else if (g.task?.kind === 'dig' && g.strike && g.withinReach) {
        g.face(g.strike)
        g.pitch = -Math.atan2(1.62 + g.depth * 0.46, Math.max(0.45, distance(g.player, g.strike)))
      } else if (action === 'takeProbe' && previous !== 'probe' && g.tool === 'probe') {
        g.pitch = -1.04
      } else if (action === 'takeShovel' && g.tool === 'shovel') {
        if (!g.strike) g.pitch = -0.87
        else if (g.options.guided && !g.downhill) g.face(g.digSpot, 0.08)
        else g.face(g.strike)
      } else if (action === 'beacon' && previous !== 'beacon') g.pitch = -0.35
    }
  }
}
