import * as T from 'three'
import { ENTRANCE_TIMELINE } from './commander-entrance.js'

// Each vertex carries its piece's local pivot and initial motion. Build the
// solid faces and bevels once, then animate the entire break in one draw.
export function shardGeometry(mesh) {
  const positions = [],
    normals = [],
    pivots = [],
    velocity = [],
    spin = []
  const scale = Math.max(0.55, Math.min(mesh.width, mesh.height) / 900)
  function solid(points, x, y, p, chip) {
    const shape = new T.Shape(points.map((v) => new T.Vector2(chip ? v.x : v.x - x, chip ? -v.y : y - v.y)))
    const depth = scale * (chip ? 0.94 : 2.26)
    const geometry = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: !chip,
      bevelSize: scale * 1.25,
      bevelOffset: -scale * 1.25,
      bevelThickness: scale * 0.85,
      bevelSegments: 1,
    })
    const { position, normal } = geometry.attributes
    const delay = 0.001 * (chip ? p.delayMs : p.detachDelayMs)
    const twist = chip ? p.rotSpeed : p.pitchSpeed
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i) - depth / 2)
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      pivots.push(x, y, delay, chip ? 1 : 0)
      velocity.push(p.vx, -p.vy, p.gravity, chip ? p.glintPhase : p.id)
      spin.push(twist, p.rotSpeed, chip ? p.rot : p.tintShift)
    }
    geometry.dispose()
  }
  for (const p of mesh.chunks) solid(p.points, p.cx, p.cy, p, false)
  for (const p of mesh.particles) solid(p.shape, p.x, p.y, p, true)
  const geometry = new T.BufferGeometry()
  for (const [key, data, dim] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['pivot', pivots, 4],
    ['velocity', velocity, 4],
    ['spin', spin, 3],
  ])
    geometry.setAttribute(key, new T.Float32BufferAttribute(data, dim))
  return geometry
}

const vertexShader = `
  uniform vec2 size;
  uniform float age;
  attribute vec4 pivot, velocity;
  attribute vec3 spin;
  varying vec2 rest;
  varying vec3 N, eye;
  varying float time, shift, side, chip;
  mat2 turn(float a){
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
  void main(){
    chip=pivot.w;
    float dt=age-pivot.z;
    time=max(0.,dt);
    if((chip>0.5 && dt<=0.)||dt>1.14){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    vec2 center=(pivot.xy-size*0.5)*vec2(1.,-1.);
    rest=0.5+(center+position.xy)/size;
    float seed=velocity.w;
    shift=sin(seed*24.1+1.0);
    // Rotate around independent in-plane axes and roll around the line of sight.
    // The short outward impulse resolves into ordinary free fall.
    float t=time;
    float impulse=1.0-exp(-t*11.);
    float pitch=spin.x*(0.54*t+0.058*impulse);
    float yaw=cos(58.1*seed)*pitch;
    float roll=spin.y*t+chip*spin.z;
    vec3 p=position;
    N=normal;
    side=1.-abs(normal.z);
    mat2 a=turn(pitch),b=turn(yaw),c=turn(roll);
    p.yz=a*p.yz; p.xz=b*p.xz; p.xy=c*p.xy;
    N.yz=a*N.yz; N.xz=b*N.xz; N.xy=c*N.xy;
    p.xy+=center+velocity.xy*(t*0.74+0.067*impulse);
    p.y-=0.5*velocity.z*t*t;
    p.z+=min(size.x,size.y)*(0.18+shift*0.14)*impulse;
    float focal=max(size.x,size.y)*0.96;
    eye=vec3(-p.xy,focal-p.z);
    gl_Position=vec4(2.0*p.xy*focal/size,-p.z,eye.z);
  }
`

const fragmentShader = `
  uniform sampler2D board, environment;
  uniform bool hasBoard, hasEnvironment;
  uniform vec2 viewport;
  uniform float stress, age;
  uniform vec3 accent;
  varying vec2 rest;
  varying vec3 N, eye;
  varying float time, shift, side, chip;

  vec3 sky(vec3 d){
    vec2 uv=vec2(atan(d.z,d.x)*0.15915494,asin(clamp(d.y,-1.0,1.0))*0.31830989)+0.5;
    if(hasEnvironment)return texture2D(environment,uv).rgb;
    return mix(vec3(0.008,0.018,0.06),vec3(0.56,0.78,1.0),smoothstep(-0.1,0.9,d.y))
      +accent*pow(max(0.,1.-abs(d.y)),7.);
  }
  void main(){
    vec3 v=normalize(eye),n=normalize(N);
    n=faceforward(n,-v,n);
    float fresnel=pow(1.-max(0.,dot(n,v)),4.);
    float loose=smoothstep(0.,0.09,time);
    float facet=clamp(side*1.38,0.,1.);
    vec2 uv=gl_FragCoord.xy/viewport;
    vec2 offset=vec2(shift,cos(shift*16.0))*0.004*stress+n.xy*0.033;
    vec2 sampleAt=mix(rest,uv,loose*0.68)+offset;
    vec3 transmitted=hasBoard?texture2D(board,sampleAt).rgb:vec3(0.035,0.065,0.105);
    vec3 ray=reflect(-v,n);
    if(!hasBoard)transmitted+=0.32*sky(normalize(ray+vec3(shift*0.45,0.12,0.0)));
    vec3 env=sky(ray);
    vec3 reflection=env/(0.7+env);
    // A pair of long studio lights read as narrow streaks on turning faces.
    float strip=pow(max(0.,1.-abs(dot(ray,normalize(vec3(0.75,1.,0.3)))-0.65)),44.);
    float glint=pow(max(0.,dot(ray,normalize(vec3(-0.68,0.63,0.39)))),62.);
    float light=clamp(fresnel+0.3*facet,0.,1.);
    vec3 body=mix(transmitted,transmitted*vec3(0.4,0.61,0.72),loose);
    body*=mix(1.,0.34+0.11*shift,stress*(1.-loose));
    body+=stress*(0.057*shift+vec3(0.012,0.036,0.056));
    body=mix(body,reflection,loose*(0.27+light*0.62));
    vec3 bevel=mix(vec3(0.018,0.09,0.15),vec3(0.68,0.91,1.),smoothstep(-0.6,0.98,dot(n,vec3(-0.65,0.68,0.3))));
    float sweep=0.5+0.5*cos(21.0*dot(uv,vec2(.82,.51))+shift*5.-age*9.);
    vec3 silver=bevel*(0.24+0.82*sweep*sweep)+reflection*0.43;
    body=mix(body,silver,facet*(0.12+0.85*loose));
    body+=loose*(strip*(0.59+0.42*accent)+glint*vec3(1.4,1.45,1.5));
    body+=chip*(vec3(0.29)+accent*0.37);
    float pulse=1.0-smoothstep(0.,0.24,time);
    body+=accent*pulse*loose*(0.33+0.57*facet);
    float fade=1.-smoothstep(0.29+chip*0.20,0.63+chip*0.38,time);
    float alpha=mix(stress,0.55+0.43*max(light,facet),loose)*fade;
    gl_FragColor=vec4(body,alpha);
  }
`

// A transparent WebGL layer composites into the existing entrance canvas.
// It never changes the table's camera, depth, shadow or tone-mapping state.
// Keep one context for subsequent casts and release its buffers while idle.
export function commanderGlass() {
  let renderer,
    mesh,
    solid,
    unavailable = false
  const scene = new T.Scene(),
    camera = new T.Camera()
  function release() {
    if (!solid) return
    scene.remove(solid)
    solid.geometry.dispose()
    const { board, environment } = solid.material.uniforms
    board.value?.dispose()
    environment.value?.dispose()
    solid.material.dispose()
    solid = mesh = null
    renderer.setSize(1, 1, false)
  }
  function prepare(next, snapshot, probe, accent) {
    release()
    const board = snapshot ? new T.CanvasTexture(snapshot) : null
    if (board) {
      board.generateMipmaps = false
      board.minFilter = T.LinearFilter
    }
    // Sample the same linear HDR pixels as the table, without holding or
    // disposing the table renderer's texture.
    const environment = probe?.clone() ?? null
    if (environment) {
      environment.mapping = T.UVMapping
      environment.magFilter = environment.minFilter = T.LinearFilter
      environment.needsUpdate = true
    }
    const uniforms = {
      board: { value: board },
      hasBoard: { value: !!board },
      environment: { value: environment },
      hasEnvironment: { value: !!environment },
      accent: { value: new T.Color(accent).convertLinearToSRGB() },
      size: { value: new T.Vector2(next.width, next.height) },
      viewport: { value: new T.Vector2() },
      age: { value: 0 },
      stress: { value: 0 },
    }
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })
    mesh = next
    solid = new T.Mesh(shardGeometry(mesh), material)
    solid.frustumCulled = false
    scene.add(solid)
  }
  function render(ctx, active, phase, elapsed, dpr) {
    if (!renderer) {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
      if (!context) {
        unavailable = true
        return false
      }
      renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    }
    if (renderer.getContext().isContextLost()) return false
    if (active.mesh !== mesh)
      prepare(active.mesh, active.boardSnap, active.probe, active.item.accent ?? '#f2c880')
    const { width: w, height: h } = mesh
    const ratio = Math.min(dpr, Math.sqrt(2400000 / (w * h)))
    const u = solid.material.uniforms
    const rw = Math.round(w * ratio),
      rh = Math.round(h * ratio)
    if (u.viewport.value.x !== rw || u.viewport.value.y !== rh) {
      renderer.setSize(rw, rh, false)
      u.viewport.value.set(rw, rh)
    }
    u.age.value = (elapsed - ENTRANCE_TIMELINE.shatterMs) * 0.001
    u.stress.value = Math.min(1, phase.crackProgress * 1.4)
    renderer.render(scene, camera)
    ctx?.drawImage(renderer.domElement, 0, 0, w, h)
    return true
  }
  function draw(ctx, active, phase, elapsed, dpr) {
    if (unavailable || typeof document === 'undefined') return false
    try {
      return render(ctx, active, phase, elapsed, dpr)
    } catch (error) {
      // A second context or a snapshot upload can fail on constrained devices.
      // Leave the table alone and finish the entrance with the canvas renderer.
      unavailable = true
      release()
      renderer?.dispose()
      renderer = null
      console.warn('Commander glass switched to canvas', error)
      return false
    }
  }
  function prime(active, dpr) {
    draw(null, active, { crackProgress: 0 }, 0, dpr)
  }
  return { draw, prime, release }
}
