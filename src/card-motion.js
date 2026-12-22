// Normalized time. A quick departure leaves room to decelerate and settle.
export function travel(t) {
  return 1 - (1 - t) ** 3 * (1 + 3 * t)
}

// Analytic underdamped spring. Integrating the remaining angle and velocity
// together also handles reversing a tap before the first turn has settled.
export function turnCard(node, dt) {
  const rotation = node.group.rotation
  const offset = rotation.y - node.yaw
  const velocity = node.turnVelocity || 0
  if (Math.abs(offset) < 0.0001 && Math.abs(velocity) < 0.001) {
    rotation.y = node.yaw
    node.turnVelocity = 0
    return
  }
  const damping = 19,
    frequency = 22
  const decay = Math.exp(-damping * dt)
  const c = Math.cos(frequency * dt) * decay
  const s = (Math.sin(frequency * dt) * decay) / frequency
  rotation.y = node.yaw + offset * c + (velocity + damping * offset) * s
  node.turnVelocity =
    velocity * c - (damping * velocity + (damping * damping + frequency * frequency) * offset) * s
}

// The cursor gap is proportional to velocity under exponential following.
// Resolve it along the card's local axes so tapped cards lean the same way.
export function lean(group, point, tilt, k) {
  let pitch = tilt,
    roll = 0
  if (point) {
    const dx = point.x - group.position.x,
      dz = point.z - group.position.z
    const c = Math.cos(group.rotation.y),
      s = Math.sin(group.rotation.y)
    pitch = 0.075 + 0.16 * Math.tanh((dx * s + dz * c) * 1.4)
    roll = -0.22 * Math.tanh((dx * c - dz * s) * 1.4)
  }
  group.rotation.x += (pitch - group.rotation.x) * k
  group.rotation.z += (roll - group.rotation.z) * k
}

// Only a single large loss during combat counts. Snapshot values because
// practice mutates a player's counters in place.
export function tableImpact() {
  let life = new Map(),
    phase,
    age = Infinity
  const reset = () => {
    age = Infinity
  }
  function strike() {
    age = 0
  }
  function observe(game, instant) {
    const next = new Map()
    const combat = phase === 7 || game.phase === 7
    for (const player of game.players) {
      const id = player.id ?? player.name
      if (!instant && combat && id != null && !player.conceded && life.get(id) - player.life >= 5) strike()
      next.set(id, player.life)
    }
    life = next
    phase = game.phase
    if (instant) reset()
  }
  // Spend at most 42 ms of animation time on the hit. Never stall input,
  // network updates or the renderer. Camera coordinates are rebuilt each tick.
  function update(dt, cancel) {
    if (cancel) reset()
    const held = Math.min(dt, Math.max(0, 0.042 - age))
    age += dt
    return dt - held
  }
  function offset(camera, distance, height) {
    if (age >= 0.21 || !height) return
    const scale = (distance * 2) / (camera.projectionMatrix.elements[5] * height)
    const strength = scale * Math.min(3, height * 0.004) * (1 - age / 0.21) ** 2
    camera.translateY(strength * Math.sin(age * 85))
    camera.translateX(strength * 0.53 * Math.sin(age * 112))
  }
  return { observe, strike, update, offset, reset }
}
