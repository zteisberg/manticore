import * as T from 'three'
import { mesh, radiance, sharedGlow } from './paint.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const solid = (color) => new T.MeshStandardMaterial({ color, flatShading: true })
const luminous = (color) => new T.MeshBasicMaterial({ color })

// Modulate light on the painted surface in linear space. UVs stay fixed to
// the world and the standard material still receives the cards' shadows.
const lighting = {
  hollow: `
    float veil = sin(uv.y * 28.0 + 4.0 * sin(uv.x * 12.0 + t * 0.5) - t);
    diffuseColor.rgb += vec3(0.0, 0.1, 0.065) * edge * pow(veil * 0.5 + 0.5, 5.0);
  `,
  tides: `
    float sea = smoothstep(0.0, 0.065, diffuseColor.b - diffuseColor.r);
    float ripple = sin(uv.y * 124.0 + 5.0 * sin(uv.x * 53.0 + t) + 1.7 * t);
    float wave = sin(uv.x * 32.0 - t + 3.0 * cos(uv.y * 36.0));
    diffuseColor.rgb += vec3(0.04, 0.12, 0.12) * sea * (0.14 + 0.86 * edge) * pow(0.5 + 0.25 * (ripple + wave), 14.0);
  `,
  meadow: `
    float leaves = sin(48.0 * uv.x + 1.4 * sin(uv.y * 35.0 + t * 0.65));
    float sun = sin(25.0 * uv.y + 3.0 * sin(uv.x * 16.0 - t * 0.45) + leaves);
    diffuseColor.rgb *= 0.82 + 0.22 * edge * sun;
  `,
  caldera: `
    float flow = sin(uv.y * 34.0 + 3.0 * sin(uv.x * 28.0 - t) + t * 2.2);
    float heat = smoothstep(0.13, 0.68, diffuseColor.r - diffuseColor.b);
    diffuseColor.rgb += vec3(0.52, 0.19, 0.018) * heat * (0.55 + 0.45 * flow);
  `,
  frost: `
    float fold = sin(uv.x * 13.0 + t * 0.41) + 0.25 * cos(uv.x * 27.0 - t * 0.6);
    float ribbon = sin(uv.y * 8.0 + fold);
    float ray = sin(uv.x * 210.0 + 3.0 * fold + t);
    diffuseColor.rgb += vec3(0.012, 0.09, 0.1) * (0.72 + 0.28 * ray) * pow(0.5 + 0.5 * ribbon, 21.0);
  `,
}

export function surfaceLighting(material, id, time) {
  const effect = lighting[id]
  material.customProgramCacheKey = () => (effect ? 'playmat-' + id : '')
  material.onBeforeCompile = (shader) => {
    if (!effect) return
    shader.uniforms.playmatTime = time
    shader.fragmentShader =
      'uniform float playmatTime;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      {
        vec2 uv = vMapUv;
        float t = playmatTime;
        float edge = smoothstep(0.15, 0.45, abs(uv.x - 0.5));
        ${effect}
      }`,
      )
  }
  material.needsUpdate = true
}

function group(parent, x, y, z) {
  const obj = new T.Group()
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}

function cylinder(parent, material, top, bottom, height, y, sides = 16) {
  return mesh(parent, new T.CylinderGeometry(top, bottom, height, sides), material, 0, y)
}

function light(parent, color, intensity, height) {
  const bulb = new T.PointLight(color, intensity, 4.8)
  bulb.position.y = height
  parent.add(bulb)
  return bulb
}

// Each effect shares one draw call across both sides. Keep the travel lanes
// beyond the outermost zone so even drifting snow stays off the cards.
function drift(parent, color, size, speed, count = 110) {
  const geo = new T.BufferGeometry()
  const pos = new T.Float32BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  const points = new T.Points(
    geo,
    new T.PointsMaterial({
      size,
      color,
      map: sharedGlow(),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  points.frustumCulled = false
  parent.add(points)
  const seeds = Array.from({ length: count }, () => [
    10.1 + Math.random() * 2.6,
    Math.random(),
    Math.random() * 13 - 6.5,
  ])
  return (t) => {
    for (let i = 0; i < count; i++) {
      const [x, phase, z] = seeds[i]
      const u = (phase + t * Math.abs(speed) * (0.7 + 0.25 * cos(i))) % 1
      pos.setXYZ(
        i,
        (i % 2 ? 1 : -1) * (x + 0.4 * sin(i + t)),
        3 * (speed < 0 ? 1 - u : u),
        z + 0.36 * sin(t * 0.8 + i),
      )
    }
    pos.needsUpdate = true
  }
}

// Broken stone spires cradle levitating soul lights. A trailing helix of
// emissive mist curls around each one.
function ghostlight(root, tick) {
  const stone = solid(0x223843),
    trim = solid(0x759284)
  const core = solid(0x55ffce)
  core.emissive.setHex(0x1c976a)
  for (const side of [-1, 1]) {
    const shrine = group(root, side * 10.96, 0, -side * 2.45)
    cylinder(shrine, stone, 0.79, 0.91, 0.2, 0.1, 8)
    cylinder(shrine, trim, 0.74, 0.79, 0.07, 0.23, 8)
    cylinder(shrine, stone, 0.49, 0.67, 0.35, 0.43, 8)
    cylinder(shrine, trim, 0.68, 0.49, 0.15, 0.66, 8)
    cylinder(shrine, stone, 0.52, 0.42, 0.04, 0.75)
    mesh(shrine, new T.TorusGeometry(0.42, 0.025, 6, 32), luminous(0x53ffba), 0, 0.79).rotation.x = PI / 2
    for (let i = 0; i < 5; i++) {
      const a = (tau * i) / 5
      const claw = group(shrine, 0, 0, 0)
      claw.rotation.y = a
      const h = 1.17 - 0.4 * cos(a)
      const spike = cylinder(claw, stone, 0, 0.195, h, 0.52 + h / 2, 4)
      spike.position.z = 0.64
      spike.rotation.x = 0.12
    }
    const gem = mesh(shrine, new T.OctahedronGeometry(0.29), core)
    gem.scale.y = 2
    const glow = radiance(shrine, 0x18ffab, 2.7)
    const lamp = light(shrine, 0x00ffbf, 6, 1.3)
    const trail = new T.CatmullRomCurve3(
      Array.from({ length: 36 }, (_, i) => {
        const u = i / 35,
          a = u * 5.6
        return new T.Vector3(cos(a) * (1.22 - u * 0.63), 0.32 + u * 1.8, sin(a) * (1.22 - u * 0.63))
      }),
    )
    const wisp = group(shrine, 0, 0, 0)
    mesh(
      wisp,
      new T.TubeGeometry(trail, 48, 0.013, 5),
      new T.MeshBasicMaterial({
        color: 0x5effcc,
        transparent: true,
        opacity: 0.63,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    for (let i = 0; i < 10; i++) {
      const p = trail.getPoint(i / 9)
      radiance(wisp, 0x45ffbb, 0.9, p.x, p.y, p.z, 0.09 + i * 0.035)
    }
    tick.push((t) => {
      const a = t * 1.5 + side
      gem.position.y = glow.position.y = 1.73 + 0.19 * sin(a)
      lamp.position.y = gem.position.y - 0.61
      gem.rotation.y = t
      glow.material.opacity = 0.78 + 0.18 * sin(a * 1.7)
      lamp.intensity = 6 + 1.6 * cos(a)
      wisp.rotation.y = side + t * 0.68
    })
  }
  tick.push(drift(root, 0x68ffce, 0.23, 0.12))
}

function voyage(root, tick) {
  const wood = solid(0x613328),
    brass = solid(0xf9b850),
    ink = solid(0x102737)
  const sail = solid(0xffedc5),
    red = solid(0xd62d32)
  sail.side = red.side = T.DoubleSide
  const mooring = group(root, -8.82, 0, 5.72)
  const vessel = group(mooring, 0, 0.18, 0)
  vessel.scale.setScalar(0.8)
  const ship = group(vessel, 0, 0, 0)
  cylinder(ship, wood, 0.53, 0.34, 0.35, 0, 10).scale.z = 2.25
  cylinder(ship, brass, 0.54, 0.53, 0.07, 0.21, 10).scale.z = 2.25
  cylinder(ship, wood, 0.47, 0.47, 0.03, 0.25, 10).scale.z = 2.25
  mesh(ship, new T.BoxGeometry(0.05, 0.05, 1.03), wood, 0, 0.33, -1.06).rotation.x = 0.23
  for (const [z, scale] of [
    [-0.5, 0.73],
    [0.36, 1],
  ]) {
    const mast = group(ship, 0, 0.25, z)
    mast.scale.setScalar(scale)
    cylinder(mast, wood, 0.025, 0.044, 1.8, 0.9)
    for (const [height, width, h] of [
      [1.03, 1.42, 0.72],
      [1.57, 1.04, 0.48],
    ]) {
      mesh(mast, new T.BoxGeometry(width + 0.16, 0.045, 0.05), brass, 0, height, 0)
      // Billow the cloth toward the bow and taper the foot of each sail.
      const cloth = new T.PlaneGeometry(width, h, 8, 8)
      const pos = cloth.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / width,
          v = 0.5 - pos.getY(i) / h
        pos.setXYZ(
          i,
          u * width * (1 - 0.13 * v),
          -v * h,
          -h * (0.28 * sin(PI * v) + 0.4 * v) * (1 - 1.6 * u * u),
        )
      }
      cloth.computeVertexNormals()
      mesh(mast, cloth, height > 1.5 ? red : sail, 0, height, -0.025)
    }
    const pennant = mesh(mast, new T.ConeGeometry(0.11, 0.55, 3), red, 0, 1.77, 0.26)
    pennant.rotation.x = PI / 2
  }
  for (const side of [-1, 1]) {
    const foam = new T.MeshBasicMaterial({ color: 0xc6fffa, transparent: true, depthWrite: false })
    const wake = mesh(vessel, new T.TorusGeometry(0.56, 0.02, 5, 32, 2.4), foam, 0, -0.16, 0)
    wake.rotation.x = PI / 2
    wake.rotation.z = side === 1 ? -1.3 : 2.05
    tick.push((t) => {
      const wave = 0.5 + 0.5 * cos(t * 2)
      wake.scale.set(0.95 + wave * 0.34, 2.08, 1)
      foam.opacity = 0.8 - wave * 0.55
    })
  }
  const compass = group(root, 10.81, 0, -2.13)
  cylinder(compass, brass, 1.03, 1.08, 0.17, 0.09, 48)
  cylinder(compass, ink, 0.91, 0.91, 0.05, 0.19, 48)
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24
    mesh(
      compass,
      new T.BoxGeometry(0.032, 0.035, i % 3 ? 0.09 : 0.24),
      brass,
      0.79 * sin(a),
      0.23,
      0.79 * cos(a),
    ).rotation.y = a
  }
  const needle = group(compass, 0, 0.28, 0)
  for (const side of [-1, 1]) {
    mesh(needle, new T.ConeGeometry(0.16, 0.82, 4), side === 1 ? sail : red, 0, 0, side * 0.41).rotation.x =
      (side * PI) / 2
  }
  cylinder(compass, brass, 0.1, 0.12, 0.16, 0.32)
  tick.push((t) => {
    vessel.position.x = 0.32 * sin(t * 0.34)
    vessel.rotation.y = -1.96 + 0.12 * cos(t * 0.34)
    ship.rotation.z = 0.085 * sin(t * 1.7)
    ship.rotation.x = 0.06 * cos(t * 1.35)
    ship.position.y = 0.06 * sin(t * 2)
    needle.rotation.y = 0.41 + 0.43 * sin(t * 0.72) + 0.09 * cos(t * 2.2)
  })
  return (clearCorner) => {
    // Keep the sails out of a custom left column even in Cinematic view.
    if (clearCorner) mooring.position.set(-10.36, 0, 6.65)
    else mooring.position.set(-8.82, 0, 5.72)
  }
}

function orchard(root, tick) {
  const mill = group(root, 11.14, 0, 1.27)
  mill.scale.setScalar(0.91)
  mill.rotation.y = -0.45
  const oak = solid(0x6b3b27),
    roof = solid(0xc54726),
    plaster = solid(0xffe6af)
  const linen = solid(0xfff6d4)
  cylinder(mill, plaster, 0.47, 0.69, 1.63, 0.82)
  cylinder(mill, oak, 0.7, 0.72, 0.16, 0.08)
  cylinder(mill, oak, 0.6, 0.59, 0.14, 1.58)
  cylinder(mill, roof, 0.05, 0.76, 0.93, 2.1)
  cylinder(mill, oak, 0.04, 0.08, 0.22, 2.63)
  mesh(mill, new T.BoxGeometry(0.32, 0.6, 0.12), oak, 0, 0.3, 0.64)
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6
    mesh(mill, new T.BoxGeometry(0.19, 0.32, 0.08), oak, 0.55 * sin(a), 1.08, 0.55 * cos(a)).rotation.y = a
  }
  mesh(mill, new T.BoxGeometry(0.11, 0.11, 0.72), oak, 0, 1.64, 0.73)
  const hub = group(mill, 0, 1.64, 1.07)
  hub.rotation.x = -0.72
  const blades = group(hub, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const blade = group(blades, 0, 0, 0)
    blade.rotation.z = (i * PI) / 2
    mesh(blade, new T.BoxGeometry(0.07, 1.38, 0.07), oak, 0, 0.69, 0)
    mesh(blade, new T.BoxGeometry(0.26, 0.96, 0.04), linen, 0.16, 0.88, 0).rotation.y = 0.22
    for (const y of [0.43, 0.87, 1.32]) mesh(blade, new T.BoxGeometry(0.32, 0.038, 0.04), roof, 0.15, y, 0.03)
  }
  mesh(blades, new T.SphereGeometry(0.15, 12, 8), roof)
  tick.push((t) => (blades.rotation.z = 0.6 - t * 0.55))
  // Two lobes on each wing pivot together around the butterfly's body.
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? -1 : 1) * (10.86 + 0.32 * cos(i))
    const z = i % 2 ? 1.65 * (i - 3) : -4.3 + i * 0.82
    const butterfly = group(root, x, 0, z)
    const color = luminous([0xffbb3a, 0xfff3d8, 0xff9482][i % 3])
    const wings = [-1, 1].map((side) => {
      const wing = group(butterfly, 0, 0, 0)
      mesh(wing, new T.SphereGeometry(0.12, 10, 6), color, 0.14 * side, 0, -0.08).scale.set(1.25, 0.14, 0.92)
      mesh(wing, new T.SphereGeometry(0.09, 10, 6), color, 0.1 * side, 0, 0.07).scale.y = 0.17
      return wing
    })
    tick.push((t) => {
      const a = t * 0.68 + i * 1.7
      butterfly.position.set(x + 0.52 * sin(a), 0.65 + 0.26 * sin(3 * a), z + 1.06 * cos(a))
      butterfly.rotation.y = a - PI / 2
      wings[0].rotation.z = -(wings[1].rotation.z = 0.4 + 0.76 * sin(19 * t + i))
    })
  }
  tick.push(drift(root, 0xffe78b, 0.17, 0.08))
}

function caldera(root, tick) {
  const basalt = solid(0x73342b)
  const magma = luminous(0xff6814),
    sparks = luminous(0xffea88)
  for (const side of [-1, 1]) {
    const vent = group(root, side * 11.16, 0, side * 2.46)
    vent.scale.setScalar(side === 1 ? 0.83 : 0.96)
    // Uneven overlapping basalt columns form the rim around each lava pool.
    for (let i = 0; i < 13; i++) {
      const a = (tau * i) / 13
      const h = 0.61 + 0.24 * sin(i * 17) - 0.16 * cos(a)
      const rock = cylinder(vent, basalt, 0.24 + 0.1 * sin(i * 9), 0.53, h, h / 2, 5)
      rock.position.x = 0.95 * sin(a)
      rock.position.z = 0.95 * cos(a)
      rock.rotation.set(-0.24 * cos(a), a, 0.24 * sin(a))
    }
    const pool = cylinder(vent, magma, 0.86, 0.75, 0.23, 0.39, 32)
    const heat = light(vent, 0xff5010, 9, 0.96)
    const lava = radiance(vent, 0xffcd46, 2.1, 0, 0.59, 0, 1)
    const flare = radiance(vent, 0xff4800, 3.9, 0, 1, 0)
    tick.push((t) => {
      const pulse = sin(2 * t + side) + 0.4 * cos(5.2 * t)
      pool.position.y = 0.38 + 0.068 * pulse
      lava.scale.setScalar(2.3 + 0.4 * pulse)
      heat.intensity = 11 + 2.6 * pulse
      flare.material.opacity = 0.73 + 0.16 * pulse
    })
    for (let i = 0; i < 11; i++) {
      const drop = mesh(vent, new T.IcosahedronGeometry(0.054 + i * 0.004), i % 2 ? magma : sparks)
      const a = (tau * i) / 11
      tick.push((t) => {
        const u = (t * (0.63 + 0.17 * sin(i)) + i * 0.27) % 1
        const arc = 4 * u * (1 - u)
        drop.position.set(
          0.66 * u * sin(a),
          pool.position.y + 0.08 + (0.89 + 0.52 * sin(4 * i)) * arc,
          0.66 * u * cos(a),
        )
        drop.scale.set(arc, arc * (1 + Math.abs(2 * u - 1)), arc)
      })
    }
  }
  tick.push(drift(root, 0xff8624, 0.25, 0.32, 175))
}

function glacier(root, tick) {
  const ice = new T.MeshStandardMaterial({
    color: 0x87deff,
    emissive: 0x135db0,
    flatShading: true,
    roughness: 0.19,
    metalness: 0.18,
    transparent: true,
    opacity: 0.58,
    side: T.DoubleSide,
  })
  for (const side of [-1, 1]) {
    const floe = group(root, 10.9 * side, 0, 1.4 * side)
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 7,
        h = i === 7 ? 1.93 : 0.78 + 0.42 * cos(i * 7.8)
      const shard = group(floe, 0, 0, 0)
      shard.rotation.y = a
      const prism = group(shard, 0, 0, i === 7 ? 0 : 0.57)
      prism.rotation.x = i === 7 ? 0.14 : 0.48 + 0.18 * sin(i)
      const r = i === 7 ? 0.38 : 0.23
      cylinder(prism, ice, r, r * 1.34, h, h / 2, 5)
      cylinder(prism, ice, 0, r, 1.83 * r, h + 0.915 * r, 5)
      const glint = radiance(prism, 0xafffff, 1.12, 0, h + 1.66 * r, 0)
      tick.push(
        (t) =>
          (glint.material.opacity = 0.13 + 0.86 * Math.pow(Math.max(0, cos(1.8 * t + side + i * 2.3)), 8)),
      )
    }
    const fill = light(floe, 0x5ffaff, 6, 1.53)
    fill.position.z = 1.07
    tick.push((t) => {
      fill.position.x = sin(t * 0.86 + side)
      fill.intensity = 6 + 2.6 * cos(t * 1.43)
    })
  }
  tick.push(drift(root, 0xe2faff, 0.2, -0.19, 220))
}

const scenes = { hollow: ghostlight, tides: voyage, meadow: orchard, caldera, frost: glacier }

export function scenery(parent, id) {
  const build = scenes[id]
  if (!build) return
  const tick = []
  const align = build(parent, tick)
  parent.traverse((obj) => {
    if (obj.isMesh && !obj.material.transparent) obj.castShadow = true
  })
  const update = (t) => {
    for (const step of tick) step(t)
  }
  update.align = align
  return update
}
