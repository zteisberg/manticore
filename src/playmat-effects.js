import * as T from 'three'

// Keep each mat's targets and animation clock together. Small, model-local
// spheres follow moving props without raycasting the batched landscape.
export function playmatEffects() {
  const tick = [],
    targets = []
  const sphere = new T.Sphere(),
    point = new T.Vector3()
  let now = 0
  function onTap(object, radius, y = 0, react) {
    let start = -Infinity
    const activate = () => {
      start = now
      react?.()
    }
    targets.push({ object, radius, y, activate })
    return () => now - start
  }
  function pick(ray) {
    let nearest = Infinity,
      hit
    for (const { object, radius, y, activate } of targets) {
      if (!object.visible) continue
      sphere.center.set(0, y, 0)
      sphere.radius = radius
      sphere.applyMatrix4(object.matrixWorld)
      if (!ray.intersectSphere(sphere, point)) continue
      const distance = ray.origin.distanceToSquared(point)
      if (distance < nearest) {
        nearest = distance
        hit = activate
      }
    }
    return hit
  }
  // Timed interactions use elapsed seconds even when the renderer caps
  // the integration step for camera easing and continuous motion.
  function update(t, dt, elapsed = dt) {
    now = t
    for (const step of tick) step(t, dt, elapsed)
  }
  return { tick, onTap, pick, update }
}

// A quick rise and a soft return, with no tail once the prop is idle.
export function pulse(age, duration) {
  if (age <= 0 || age >= duration) return 0
  const u = age / duration
  return Math.sin(Math.PI * Math.sqrt(u)) ** 2
}

// The drops share a heading but leave at different speeds, like a short
// slanted fountain. Reuse one draw call per active vent, even on rapid taps.
export function lavaBurst(parent, { tick, onTap }, x, y, z, size) {
  const vent = new T.Group()
  vent.position.set(x, y, z)
  vent.scale.setScalar(size)
  parent.add(vent)
  const geometry = new T.IcosahedronGeometry(1, 1)
  const { position } = geometry.attributes
  const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
  for (let i = 0; i < position.count; i++) {
    const heat = (position.getY(i) + 1) / 2
    colors.setXYZ(i, 0.8 + heat, heat ** 2, 0.35 * heat ** 4)
  }
  geometry.setAttribute('color', colors)
  const drops = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ vertexColors: true }), 16)
  drops.frustumCulled = false
  drops.visible = false
  vent.add(drops)
  const particles = Array.from({ length: drops.count }, () => ({}))
  const drop = new T.Object3D()
  const up = new T.Vector3(0, 1, 0),
    velocity = new T.Vector3()
  const hot = new T.Color(0xffffff),
    cool = new T.Color(0xff5309),
    color = new T.Color()
  const age = onTap(vent, 1.32, -0.18, () => {
    const heading = Math.random() * Math.PI * 2
    for (const particle of particles) {
      const a = heading + (Math.random() - 0.5) * 1.4
      const speed = 0.62 + Math.random() * 0.86
      Object.assign(particle, {
        dx: Math.cos(a) * speed,
        dz: Math.sin(a) * speed,
        dy: 6.1 + Math.random() * 2.7,
        radius: 0.044 + Math.random() * 0.074,
        delay: Math.random() * 0.21,
      })
    }
  })
  tick.push(() => {
    const elapsed = age()
    if (elapsed >= 1.2) {
      drops.visible = false
      return
    }
    drops.count = 0
    for (const { dx, dy, dz, radius, delay } of particles) {
      const t = elapsed - delay
      const u = (9 * t) / dy
      if (u <= 0 || u >= 1) continue
      drop.position.set(dx * t, (dy - 9 * t) * t, dz * t)
      velocity.set(dx, dy - 18 * t, dz)
      const r = radius * Math.min(1, (1 - u) * 5)
      drop.scale.set(r, r * (1 + 0.26 * velocity.length()), r)
      drop.quaternion.setFromUnitVectors(up, velocity.normalize())
      drop.updateMatrix()
      drops.setMatrixAt(drops.count, drop.matrix)
      drops.setColorAt(drops.count++, color.lerpColors(hot, cool, Math.min(1, u * u + delay)))
    }
    drops.visible = drops.count > 0
    drops.instanceMatrix.needsUpdate = true
    if (drops.instanceColor) drops.instanceColor.needsUpdate = true
  })
  return age
}
