import type { Command, Gear, Job, Rescue } from '../sim/rescue.ts'
import { bearing, distance, wrap } from '../sim/terrain.ts'
import type { Icon } from './icons.ts'

export type Action = Command | 'faceSignal' | 'faceStrike' | 'downhill'
type Prompt = [action: Action, icon: Icon, text: string]

const facingAnchor = (g: Rescue) => Math.abs(wrap(bearing(g.player, g.anchor) - g.yaw)) < 0.23

export const workLabels: Record<Job, string> = {
  skisOff: 'Taking off skis',
  skisOn: 'Putting on skis',
  assess: 'Checking the slope',
  call: 'Calling mountain rescue',
  probe: 'Probing the snow',
  dig: 'Digging',
  clear: 'Uncovering his face',
  care: 'Checking breathing',
}

function gearPrompt(g: Rescue, item: Gear): Prompt | null {
  if (!g.unpacked.has(item)) {
    if (!g.pack) return ['pack', 'pack', 'Take off pack']
    if (g.missingGear)
      return Math.abs(wrap(bearing(g.player, g.pack) - g.yaw)) > 0.3
        ? ['pack', 'pack', 'Face pack']
        : null
    if (!g.packAway && !g.pack.open) return ['pack', 'pack', 'Open pack']
  }
  return item === 'probe'
    ? ['takeProbe', 'probe', 'Take probe']
    : ['takeShovel', 'shovel', 'Take shovel']
}

function beaconPrompt(g: Rescue): Prompt {
  if (g.tool !== 'beacon') return ['beacon', 'beacon', 'Take beacon']
  return g.searching ? ['send', 'beacon', 'Switch to Send'] : ['search', 'beacon', 'Switch to Search']
}

// The interface can suggest actions or turn the view. It cannot move the player,
// see where the skier is buried or bypass tool and proximity checks.
export function prompt(g: Rescue): Prompt | null {
  if (g.phase !== 'rescue') return null
  if (g.task) return [g.task.kind, 'pause', 'Stop']
  if (g.requested) return gearPrompt(g, g.requested)
  if (g.exposed) {
    if (!g.withinReach) return facingAnchor(g) ? null : ['faceStrike', 'locate', 'Face Léo']
    if (!g.airway) return ['clear', 'cross', 'Uncover face']
    if (!g.cared) return ['care', 'care', 'Check breathing']
    if (!g.called) return ['call', 'call', 'Call rescue']
  }
  if (g.pack && !g.packAway && !g.pack.open) return ['pack', 'pack', 'Open pack']
  if (g.strike) {
    if (g.searching && g.options.guided) return beaconPrompt(g)
    if (!g.withinReach) return facingAnchor(g) ? null : ['faceStrike', 'locate', 'Face probe']
    if (g.tool !== 'shovel') return g.options.guided ? gearPrompt(g, 'shovel') : null
    if (g.travelMode === 'skis') return ['skis', 'skis', 'Take off skis to dig']
    return ['dig', 'shovel', g.digging ? 'Keep digging' : 'Start digging']
  }
  if (g.tool === 'probe') return ['probe', 'probe', 'Probe here']
  if (g.tool === 'shovel')
    return g.travelMode === 'skis'
      ? ['skis', 'skis', 'Take off skis to dig']
      : ['dig', 'shovel', 'Dig here']
  if (!g.options.guided) return null
  if (!g.checked) return ['assess', 'scan', 'Check the slope']
  if (!g.called) return ['call', 'call', 'Call rescue']
  if (!g.searching) return beaconPrompt(g)
  const signal = g.reading
  if (signal && signal.turn === null) return gearPrompt(g, 'probe')
  if (signal?.turn && Math.abs(signal.turn) > 0.55) return ['faceSignal', 'locate', 'Face signal']
  return null
}

type Guidance = [title: string, tip: string]
export function guidance(g: Rescue): Guidance {
  if (g.missingGear)
    return ['Return to your pack', 'Follow the pack marker to get your ' + g.requested + '.']
  if (g.requested) {
    const item = g.requested
    if (!g.pack) return ['Take off your pack', 'Set it down to get your ' + item + '.']
    if (!g.pack.open) return ['Open your pack', 'Your ' + item + ' is inside.']
    return ['Take the ' + item, 'Any tools you leave inside will stay here.']
  }
  if (g.exposed) {
    if (!g.withinReach) return ['Return to Léo', 'Move close enough to help him.']
    if (!g.airway) return ['Clear the airway', 'Free his face from the snow first.']
    if (!g.cared) return ['Check breathing', 'Check for normal breathing.']
    return ['Call for help', 'Report the burial to mountain rescue.']
  }
  if (g.pack && !g.packAway && !g.pack.open)
    return ['Open your pack', 'Take both tools or put the pack back on before moving away.']
  if (g.strike) {
    if (g.searching)
      return ['Search complete', 'Léo was the only burial. Select the beacon and switch back to Send.']
    if (!g.withinReach) return ['Return to the probe', 'Move to the marker to reach Léo.']
    if (g.tool !== 'shovel')
      return ['Probe strike', 'Leave the probe in place. Take your shovel to dig toward it.']
    if (!g.downhill && g.task?.kind === 'dig')
      return ['Slow digging', 'Stop and move downhill of the probe to clear snow faster.']
    if (!g.downhill)
      return [
        'Stand downhill',
        'Move ' + (g.depth * 1.5).toFixed(1) + ' m downhill of the probe, then dig back toward it.',
      ]
    if (g.travelMode === 'skis')
      return [
        'Take off your skis',
        'Press 5 or use the action button before digging. Your skis stay here.',
      ]
    return [
      'Dig toward the probe',
      'Léo is ' +
        g.depth.toFixed(1) +
        ' m deep. ' +
        g.snow.label +
        (g.stamina < 0.3
          ? ' and low stamina make digging slower.'
          : ' · Save your strength for digging.'),
    ]
  }
  if (!g.checked && g.player.z < 9)
    return ['Check the slope', 'Look for further avalanche danger before entering the debris.']
  if (!g.called && g.player.z < 9)
    return ['Call for help', 'Report one burial and your location from the ridge.']
  if (!g.searching) return ['Find Léo', 'Select the beacon and switch from Send to Search.']
  if (g.stamina < 0.3 && !g.task)
    return [
      'Pace yourself',
      'Stop to recover stamina. Climbing, walking through deep snow and ski steps use energy even without Hurry.',
    ]
  if (!g.reading) {
    if (g.task?.kind === 'call')
      return ['Calling rescue', 'Sending your location and reporting one burial.']
    return [
      'Pick up a signal',
      'Reception varies each rescue. Sweep closer passes across the debris until you get a reading.',
    ]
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
  if (!g.pack && !g.unpacked.has('probe'))
    return ['Fine search', 'Move slowly in a cross. At the lowest reading, take off your pack.']
  return ['Fine search', 'Move slowly in a cross. Take your probe at the lowest reading.']
}

export function perform(g: Rescue, action: Action) {
  if (g.task && g.task.kind !== action) return
  switch (action) {
    case 'faceSignal':
      if (g.reading?.turn) g.yaw = wrap(g.yaw + g.reading.turn)
      g.pitch = -0.31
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
      } else if (action === 'pack' && !g.pack && g.tool === 'beacon') {
        g.pitch = -0.35
      } else if (g.task?.kind === 'dig' && g.strike && g.withinReach) {
        g.face(g.strike)
        g.pitch = -Math.atan2(1.62 + g.depth * 0.46, Math.max(0.45, distance(g.player, g.strike)))
      } else if (action === 'takeProbe' && previous !== 'probe' && g.tool === 'probe') {
        g.face(g.probePoint, 0.04)
      } else if (action === 'takeShovel' && g.tool === 'shovel') {
        if (!g.strike) g.pitch = -0.87
        else if (g.withinReach) {
          if (g.options.guided && !g.downhill) g.face(g.digSpot, 0.08)
          else g.face(g.strike)
        }
      } else if (action === 'beacon' && previous !== 'beacon') g.pitch = -0.35
    }
  }
}
