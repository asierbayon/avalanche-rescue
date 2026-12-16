import * as T from 'three'
import {
  BURIED,
  RELEASE,
  SETTLED,
  TAU,
  clamp,
  crown,
  deposit,
  distance,
  ground,
  mix,
  noise,
  randomSequence,
  skiLine,
  slideFront,
  slideWidth,
  smooth,
  snowHeight,
  type Point,
} from '../sim/terrain.ts'

// Fractal density and diffuse light per puff. The puffs move independently through
// the 3D avalanche front. Snow plates and the ground occlude them in the depth buffer.
function powderCloud() {
  const size = 128,
    pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 2 - 1,
        v = (y / size) * 2 - 1
      const r = Math.hypot(u, v)
      let b = 0
      for (let k = 1; k < 32; k *= 2)
        b += (noise(u * 3.7 * k + 23, v * 3.7 * k + 14) * 0.6) / Math.pow(k, 0.67)
      const i = 4 * (y * size + x)
      const shade = clamp(
        0.79 + u * 0.056 + v * 0.144 + b * 0.14 + 0.11 * Math.sqrt(Math.max(0, 1 - r * r)),
        0,
        1,
      )
      pixels[i] = 255 * shade
      pixels[i + 1] = 255 * clamp(shade + 0.051, 0, 1)
      pixels[i + 2] = 255 * clamp(shade + 0.102, 0, 1)
      pixels[i + 3] = 255 * smooth(0.98, 0.21, r) * smooth(0.91, 0.28, r - b * 0.39)
    }
  const map = new T.DataTexture(pixels, size, size)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

class Powder {
  mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  points: T.InstancedBufferAttribute
  values: T.InstancedBufferAttribute
  count = 0
  constructor(max: number) {
    const geometry = new T.InstancedBufferGeometry()
    const quad = new T.PlaneGeometry(1, 1)
    geometry.index = quad.index
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('uv', quad.getAttribute('uv'))
    this.points = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3)
    this.values = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4)
    this.points.setUsage(T.DynamicDrawUsage)
    this.values.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('center', this.points)
    geometry.setAttribute('sizeOpacity', this.values)
    const material = new T.ShaderMaterial({
      uniforms: { cloud: { value: powderCloud() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 center;
        attribute vec4 sizeOpacity;
        varying vec2 uvP;
        varying vec2 params;
        void main() {
          uvP = uv;
          params = sizeOpacity.zw;
          float a = sizeOpacity.y;
          mat2 rot = mat2(cos(a),sin(a),-sin(a),cos(a));
          vec4 v = viewMatrix * vec4(center,1.);
          v.xy += rot * position.xy * sizeOpacity.x;
          gl_Position = projectionMatrix * v;
        }
      `,
      fragmentShader: `
        uniform sampler2D cloud;
        varying vec2 uvP;
        varying vec2 params;
        void main() {
          vec4 col = texture2D(cloud, uvP);
          gl_FragColor = vec4(col.rgb*params.y,col.a*params.x);
        }
      `,
    })
    this.mesh = new T.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
  }
  puff(x: number, y: number, z: number, size: number, spin: number, opacity: number, white: number) {
    if (opacity <= 0.001) return
    this.points.setXYZ(this.count, x, y, -z)
    this.values.setXYZW(this.count, size, spin, opacity, white)
    this.count++
  }
  finish() {
    this.mesh.visible = this.count > 0
    this.mesh.geometry.instanceCount = this.count
    this.points.needsUpdate = this.values.needsUpdate = true
    this.count = 0
  }
}

// Thin grooves side by side, with a ridge of displaced powder on each edge.
function tracks(mirror: number) {
  const pos: number[] = [],
    indices: number[] = [],
    colors: number[] = []
  const band = [-0.084, -0.056, -0.038, 0.034, 0.055, 0.091]
  const dark = [1, 0.85, 0.6, 0.49, 1, 1]
  const alpha = [0, 0.63, 0.64, 0.29, 0.81, 0]
  for (let j = 0; j <= 480; j++) {
    const z = j * 0.1 - 4
    const center = mirror * (0.4 + 4.4 * Math.sin((z - 2) * 0.168))
    const gradient = mirror * 4.4 * 0.168 * Math.cos((z - 2) * 0.168)
    for (const s of [-1, 1]) {
      for (let k = 0; k < band.length; k++) {
        const i = pos.length / 3
        const x = center + (s * 0.161 + band[k]) * Math.hypot(1, gradient)
        const light = dark[k]
        pos.push(x, snowHeight(x, z) + 0.019, -z)
        colors.push(light * 0.92, light * 0.94 + 0.05, light * 0.84 + 0.16, alpha[k])
        if (j && k > 0) indices.push(i - 13, i - 12, i, i - 13, i, i - 1)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  const material = new T.ShaderMaterial({
    uniforms: { end: { value: 3.5 } },
    vertexShader: `
      attribute vec4 color;
      varying vec4 groove;
      varying float z;
      void main(){
        z=-position.z;
        groove=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec4 groove;
      varying float z;
      uniform float end;
      void main(){gl_FragColor=vec4(groove.rgb,groove.a*(1.-smoothstep(end-.24,end,z)));}`,
    transparent: true,
    depthWrite: false,
  })
  return new T.Mesh(geometry, material)
}

const rand = randomSequence(44938)
const clouds = Array.from({ length: 352 }, () => ({
  lane: 2 * rand() - 1,
  section: rand(),
  radius: rand(),
  rise: rand(),
  phase: rand() * TAU,
})).sort((a, b) => b.section - a.section)
const snowChunks = Array.from({ length: 530 }, () => {
  const x = rand() * 2 - 1
  return {
    x,
    launch: crown(x * 12) + rand() * 8,
    stop: 43 + rand() * 50,
    spin: rand() * TAU,
    r: 0.048 + 0.445 * rand() ** 2.3,
    width: 0.41 + rand() * 1.2,
    taper: 0.26 + rand() * 0.62,
    lift: rand(),
  }
})
const escapeSpray = Array.from({ length: 80 }, () => ({
  phase: rand(),
  speed: rand(),
  side: rand() > 0.5 ? -1 : 1,
  spin: rand() * TAU,
}))

function snowChunkMaterial() {
  return new T.ShaderMaterial({
    uniforms: { powder: { value: null } },
    vertexShader: `
      varying vec3 point;
      varying float facing;
      void main(){
        vec3 p=position;
        p *= 1.0+.18*cos(p.y*8.+p.x*11.)+.17*sin(p.z*9.-p.x*6.);
        vec4 pos=instanceMatrix*vec4(p,1.);
        facing=normalize(mat3(instanceMatrix)*position).y;
        point=pos.xyz;
        gl_Position=projectionMatrix*viewMatrix*pos;
      }
    `,
    fragmentShader: `
      uniform sampler2D powder;
      varying vec3 point;
      varying float facing;
      void main(){
        vec3 n=normalize(cross(dFdx(point),dFdy(point)));
        vec4 grain=texture2D(powder,point.xy*.9+point.zy*.62);
        float l=clamp(dot(n,vec3(.75,.55,-.33))*.44+facing*.24+grain.b*.24+grain.a*.16,0.,1.);
        vec3 col=mix(vec3(.61,.735,.876),vec3(1.,1.,1.),l);
        gl_FragColor=vec4(col,1.);
      }
    `,
  })
}

export class Slide {
  root = new T.Group()
  private vapour = new Powder(clouds.length + escapeSpray.length)
  private plates = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    snowChunkMaterial(),
    snowChunks.length,
  )
  private skiTracks = [tracks(-1), tracks(1)]
  private transform = new T.Object3D()
  private settled = false
  private hasPit = false

  constructor(
    powder: T.Texture,
    private readonly lean: boolean,
  ) {
    if (lean) {
      this.plates.geometry.dispose()
      this.plates.geometry = new T.IcosahedronGeometry(1, 0)
    }
    this.plates.material.uniforms.powder.value = powder
    this.plates.frustumCulled = false
    this.plates.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.root.add(this.vapour.mesh, this.plates, ...this.skiTracks)
  }

  update(t: number, mirror: number, pit: Point, dug: number) {
    const front = slideFront(t)
    for (const [i, path] of this.skiTracks.entries()) {
      path.visible = mirror === i * 2 - 1
      path.material.uniforms.end.value = Math.min(skiLine(t, mirror).z - 0.25, front > 0 ? 9.25 : 48)
      path.geometry.setDrawRange(0, Math.ceil((path.material.uniforms.end.value + 4) * 10) * 60)
    }
    if (t < BURIED + 0.9) this.spray(t, mirror)
    if (t >= RELEASE && t < SETTLED) this.plume(t, front, mirror)
    this.vapour.finish()
    this.plates.visible = t >= RELEASE
    if (t < SETTLED) this.settled = false
    if (t < RELEASE || (this.settled && this.hasPit === !!dug)) return
    this.settled = t >= SETTLED
    this.hasPit = !!dug
    let count = 0
    const obj = this.transform
    for (let i = 0; i < snowChunks.length; i += this.lean ? 2 : 1) {
      const chunk = snowChunks[i]
      const { x: lane, launch, stop, r, spin, taper, width, lift } = chunk
      const travel = front - launch + Math.sin(spin) * 2.5
      if (travel < 0) continue
      const s = clamp(travel / (98 - launch), 0, 1)
      const z = mix(launch, stop, 1 - (1 - s) ** 1.52)
      const x = lane * (slideWidth(z) - 1.52) + 1.65 * Math.sin(z * 0.12 + spin * 0.2)
      if (dug && distance({ x, z }, pit) < 2.2) continue
      const tumble = smooth(0, 0.045, s) * (1 - smooth(0.56, 1, s))
      const h = ground(x, z) + r * (tumble * (0.93 + Math.sin(spin + z * 0.73) * lift) - 0.48)
      obj.position.set(x, h, -z)
      obj.rotation.set(z * 0.43 + spin, spin, spin * 0.83 + z * 0.19)
      const extent = r * smooth(0, 1.2, travel) * (0.8 + 0.2 * tumble)
      obj.scale.set(extent * width, extent * taper, extent)
      obj.updateMatrix()
      this.plates.setMatrixAt(count++, obj.matrix)
    }
    this.plates.count = count
    this.plates.instanceMatrix.needsUpdate = true
  }

  private spray(t: number, mirror: number) {
    for (const p of escapeSpray) {
      const age = (p.phase + t * 1.62) % 1
      const time = t - age * 0.64
      const strength = smooth(1.2, 3.2, time) * (1 - smooth(BURIED - 0.3, BURIED, time))
      if (strength < 0.01) continue
      const pos = skiLine(time, mirror)
      const x = pos.x + p.side * (0.17 + age * p.speed * 1.38 * strength)
      const z = pos.z - 0.42 + age * strength * 1.44
      const y = snowHeight(x, z) + 0.07 + strength * age * (1 - age) * p.speed * 2.7
      this.vapour.puff(
        x,
        y,
        z,
        (0.23 + age * 0.96) * strength,
        p.spin + age * 2,
        strength * 0.54 * (1 - age),
        1.1,
      )
    }
  }
  private plume(t: number, front: number, mirror: number) {
    const age = t - RELEASE
    const dissolve = 1 - smooth(8.65, SETTLED, t)
    for (let i = 0; i < clouds.length; i += this.lean ? 3 : 1) {
      const p = clouds[i]
      const { lane, section, radius, rise, phase } = p
      const n = smooth(0.14, 1.8, age + 0.3 * Math.cos(phase))
      const f = Math.max(0, front - 8)
      // Faster billows at the head, sparse snow suspended behind them.
      const z = 8 + f * (0.2 + 0.8 * Math.pow(section, 0.36)) + Math.sin(phase) * 2.12
      const full = smooth(0.1, 1.45, age) * smooth(0, 9, z - 6)
      const s = 0.8 + 0.2 * Math.sin(lane * 15 + age * 2)
      const x = lane * (slideWidth(z) + n * 1.72) + Math.sin(phase + age) * 0.91
      const surge = smooth(1.96, 2.66, age + 0.73 * lane * mirror + 0.36 * Math.abs(lane))
      const wall = (0.09 + surge * 0.91) * n * full * s * smooth(0.15, 0.7, section)
      const size = (1.25 + n * (2.36 + radius * 7.6) * (0.26 + 0.74 * surge)) * (1 + 0.125 * age)
      const y =
        snowHeight(x, z) +
        deposit(x, z) +
        wall * (rise * rise * 8.7 + 1.1) +
        smooth(7.8, 11.4, t) * (2 + rise * 6)
      const opacity =
        dissolve *
        full *
        (0.28 + 0.68 * section) *
        smooth(0, 0.45, age - 0.08 * radius) *
        (0.5 + 0.5 * surge)
      const shade = 0.9 + 0.17 * rise + 0.035 * Math.sin(phase + t)
      this.vapour.puff(
        x,
        y,
        z,
        size,
        phase + 0.73 * age,
        this.lean ? Math.min(1, opacity * 1.7) : opacity,
        shade,
      )
    }
  }
}

export function driftingSnow() {
  const positions = []
  for (let i = 0; i < 540; i++) positions.push(rand() * 30 - 15, rand() * 18 - 9, rand() * 30 - 15)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, density: { value: 1 } },
    vertexShader: `
      uniform float time;
      uniform float density;
      varying float alpha;
      void main(){
        float gust = sin(time*.62+position.z*.3);
        vec3 pos=mod(position+vec3(-time*2.4+.7*gust,-.4*time+gust*.28,time*.21),vec3(30.,18.,30.))-vec3(15.,9.,15.);
        vec4 view=modelViewMatrix*vec4(pos+cameraPosition,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(9./(-view.z),1.,3.)*density;
        alpha=.73*smoothstep(.4,1.3,-view.z)*(1.-smoothstep(6.,14.,-view.z));
      }
    `,
    fragmentShader: `
      varying float alpha;
      void main(){gl_FragColor=vec4(1.,1.,1.,alpha*(1.-smoothstep(.1,.48,length(gl_PointCoord-.5))));}
    `,
    transparent: true,
    depthWrite: false,
  })
  const points = new T.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 14
  return points
}
