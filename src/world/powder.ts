import * as T from 'three'
import { clamp, noise, smooth } from '../sim/terrain.ts'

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

const mist = powderCloud()

export class Powder {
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
      uniforms: { cloud: { value: mist } },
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
