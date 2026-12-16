import * as T from 'three'
import {
  clamp,
  deposit,
  ground,
  noise,
  randomSequence,
  slideMask,
  smooth,
  snowHeight,
  type Point,
} from '../sim/terrain.ts'

export const up = new T.Vector3(0, 1, 0)
export const sunlight = new T.Vector3(0.87, 0.62, -0.38).normalize()
export const worldPoint = (p: Point, offset = 0, before = false) =>
  new T.Vector3(p.x, (before ? snowHeight : ground)(p.x, p.z) + offset, -p.z)

export function slopeNormal(x: number, z: number, height = ground, delta = 0.25) {
  return new T.Vector3(
    height(x - delta, z) - height(x + delta, z),
    2 * delta,
    height(x, z + delta) - height(x, z - delta),
  ).normalize()
}

export function sky(texture: T.Texture) {
  texture.wrapS = T.MirroredRepeatWrapping
  const material = new T.ShaderMaterial({
    uniforms: { panorama: { value: texture } },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform sampler2D panorama;
      varying vec3 direction;
      void main() {
        vec3 dir = normalize(direction);
        float angle = asin(dir.y);
        vec2 uv = vec2(0.5 + atan(dir.x, -dir.z) / 3.141593, 0.556 + angle / 1.20);
        vec3 mountains = texture2D(panorama, uv).rgb;
        vec3 zenith = mix(vec3(.086,.335,.60), vec3(.008,.125,.30), smoothstep(.45,1.45,angle));
        vec3 col = mix(mountains, zenith, smoothstep(.9,1.01,uv.y));
        col = mix(vec3(.48,.64,.8),col, smoothstep(-.03,.09,uv.y));
        col = mix(col,vec3(.72,.835,.969),.50*(1.-smoothstep(-.37,-.11,angle)));
        gl_FragColor = vec4(col,1.);
      }
    `,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1, 42, 26), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  return mesh
}

// A periodic micro-normal field. Mip levels remove glitter and subpixel texture at distance.
function powderMap() {
  const size = 512
  const rand = randomSequence(7552)
  const values = new Float32Array(size * size)
  const at = (x: number, y: number) => (x & (size - 1)) + (y & (size - 1)) * size
  for (let k = 1; k <= 64; k *= 2) {
    const grid = Float32Array.from({ length: (size * size) / k / k }, () => rand() - 0.5)
    const value = (x: number, y: number) =>
      grid[((x + size / k) % (size / k)) + ((y + size / k) % (size / k)) * (size / k)]
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = Math.floor(x / k),
          j = Math.floor(y / k)
        let u = x / k - i,
          v = y / k - j
        u = u * u * (3 - 2 * u)
        v = v * v * (3 - 2 * v)
        values[at(x, y)] +=
          k ** 0.73 *
          ((1 - v) * ((1 - u) * value(i, j) + u * value(i + 1, j)) +
            v * ((1 - u) * value(i, j + 1) + u * value(i + 1, j + 1)))
      }
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const index = at(x, y) * 4
      data[index] = clamp(128 + (values[at(x - 1, y)] - values[at(x + 1, y)]) * 57, 0, 255)
      data[index + 1] = clamp(128 + (values[at(x, y - 1)] - values[at(x, y + 1)]) * 57, 0, 255)
      data[index + 2] = rand() * 255
      data[index + 3] = clamp(128 + values[at(x, y)] * 7, 0, 255)
    }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function spaced(min: number, max: number, step: number, outer: number) {
  const values: number[] = []
  for (let delta = step; delta < outer; delta *= 1.185) values.unshift(min - delta * 5)
  const count = Math.ceil((max - min) / step)
  for (let i = 0; i <= count; i++) values.push(min + (i * (max - min)) / count)
  for (let delta = step; delta < outer; delta *= 1.185) values.push(max + delta * 5)
  return values
}

function groundGeometry(lean: boolean) {
  const xs = spaced(-29, 29, lean ? 0.72 : 0.325, 43)
  const zs = spaced(-6, 110, lean ? 0.72 : 0.325, 55)
  const positions = [],
    indices = [],
    slide = [],
    after: number[] = []
  const w = xs.length
  for (let row = 0; row < zs.length; row++)
    for (let col = 0; col < w; col++) {
      const x = xs[col],
        z = zs[row]
      const oldY = snowHeight(x, z),
        delta = deposit(x, z)
      const idx = col + w * row
      positions.push(x, oldY, -z)
      after.push(x, oldY + delta, -z)
      slide.push(delta, slideMask(x, z), noise(x * 0.34, z * 0.22))
      if (col > 0 && row > 0) indices.push(idx - w - 1, idx - w, idx, idx - 1, idx - w - 1, idx)
    }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('slide', new T.Float32BufferAttribute(slide, 3))
  geometry.setAttribute('position', new T.Float32BufferAttribute(after, 3))
  geometry.computeVertexNormals()
  geometry.setAttribute('afterNormal', geometry.getAttribute('normal'))
  geometry.deleteAttribute('normal')
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  // Interpolate the exact triangles the GPU draws, including in low-detail mode.
  function surfaceHeight(x: number, z: number, pit?: T.Vector4) {
    const col = xs.findIndex((v) => v > x) - 1,
      row = zs.findIndex((v) => v > z) - 1
    const u = (x - xs[col]) / (xs[col + 1] - xs[col]),
      v = (z - zs[row]) / (zs[row + 1] - zs[row])
    const i = 3 * (col + row * w) + 1
    // Match the vertex shader before interpolating, even on the coarser snow mesh.
    function height(index: number, col: number, row: number) {
      if (!pit?.w) return after[index]
      const r = Math.hypot((xs[col] - pit.x) * 0.98, (0.26 - zs[row] - pit.y) * 0.81)
      return after[index] + (pit.z - after[index]) * smooth(1.66, 0.69, r) * pit.w
    }
    const a = height(i, col, row),
      b = height(i + 3, col + 1, row),
      c = height(i + w * 3, col, row + 1),
      d = height(i + w * 3 + 3, col + 1, row + 1)
    return u > v ? a * (1 - u) + b * (u - v) + d * v : a * (1 - v) + c * (v - u) + d * u
  }
  return { geometry, surfaceHeight }
}

export function snowField(lean: boolean) {
  const material = new T.ShaderMaterial({
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      powder: { value: powderMap() },
      sun: { value: sunlight },
      blade: { value: new T.Vector3(500, 500, 500) },
      contact: { value: new T.Vector2(500, 500) },
      front: { value: -100 },
      pit: { value: new T.Vector4(0, 0, 0, 0) },
    },
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      uniform float front;
      uniform vec4 pit;
      attribute vec3 slide;
      attribute vec3 afterNormal;
      varying vec3 vNormal;
      varying vec3 point;
      varying vec3 detail;
      void main() {
        float progress = smoothstep(-2., 1., front + position.z + slide.b * 2.);
        vec3 pos = position + vec3(0., progress * slide.r, 0.);
        vec2 local = pos.xz - pit.xy;
        local.y += .26;
        float r = length(local*vec2(.98,.81));
        float well = (1. - smoothstep(.69,1.66,r)) * pit.w;
        float t=clamp((r-.69)/.97,0.,1.);
        float slope=6.*t*(1.-t)*pit.w*(pos.y-pit.z);
        vec2 gradient=slope*local/max(.01,r)*vec2(.96,.66);
        pos.y = mix(pos.y,pit.z,well);
        point = pos;
        detail = vec3(slide.g * progress, slide.b, well);
        vec3 original = mix(normal, afterNormal, progress);
        vNormal = normalize(mix(original,vec3(0.,1.,0.),well)-vec3(gradient.x,0.,gradient.y));
        vec3 transformedNormal = normalMatrix * vNormal;
        vec4 worldPosition = vec4(pos,1.);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <packing>
      uniform bool receiveShadow;
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      uniform sampler2D powder;
      uniform vec2 contact;
      uniform vec3 blade;
      uniform vec4 pit;
      uniform vec3 sun;
      varying vec3 vNormal;
      varying vec3 point;
      varying vec3 detail;
      void main() {
        vec2 uv = point.xz + point.y * vec2(.09,.14);
        vec3 eye = cameraPosition - point;
        float dist = length(eye);
        eye /= max(.01,dist);
        vec4 fine = texture2D(powder, uv * .54);
        vec4 rough = texture2D(powder, uv * vec2(.083,.128));
        vec4 drifts = texture2D(powder, uv * vec2(.014,.046) + .23);
        float debris = detail.r;
        vec2 slopes = (fine.rg - .5) * .31 + (rough.rg - .5) * (.27 + debris*.38)
          + (drifts.rg - .5) * .19;
        vec3 n = normalize(vNormal);
        vec3 faceNormal = normalize(cross(dFdx(point),dFdy(point)));
        n = normalize(mix(n, faceNormal, 0.18*debris*(1.-detail.b)) + vec3(slopes.x,0.,slopes.y));
        float light = clamp(dot(n,sun),0.,1.);
        float shadow = getShadowMask();
        vec2 xy = point.xz - contact;
        float local = length(vec2(xy.x*.69,xy.y+xy.x*.37)*vec2(1.,2.8));
        shadow *= .24+.76*smoothstep(.36,1.,local);
        float speckle = smoothstep(.80,.99,fine.b) * pow(max(0., dot(eye, reflect(-sun,n))),6.);
        float broad = drifts.a * .085 + rough.a * .035 + fine.b * .045;
        float occlusion = 1. - detail.b*.134 - debris*(.078 - detail.g*.066);
        occlusion *= .66 + .34 * smoothstep(.08,.27,distance(point,blade));
        vec2 nearBody = point.xz-pit.xy;
        nearBody.x += .15;
        float ao = length(nearBody*vec2(.8,1.5));
        occlusion *= 1.-.58*(1.-smoothstep(.3,.84,ao))*smoothstep(.65,.99,detail.b);
        shadow *= (1.-.83*detail.b);
        vec3 shade = mix(vec3(.21,.355,.56),vec3(.54,.677,.843),n.y*.84);
        vec3 lit = vec3(.64,.492,.305) * (sqrt(light) * .28 + light * .72);
        float ridge = smoothstep(.11,.20,drifts.a * .26 + .14 * sin(point.z*.13+point.x*.075) - 0.075);
        vec3 col = shade + lit * shadow * (1.0 - ridge*.36);
        col *= (0.918 + broad + speckle * shadow * .54) * occlusion;
        float haze = 1. - exp(-.000032*dist*dist);
        col = mix(col, vec3(.674,.791,.92), haze*.94);
        gl_FragColor = vec4(col,1.);
      }
    `,
  })
  const { geometry, surfaceHeight } = groundGeometry(lean)
  const mesh = new T.Mesh(geometry, material)
  mesh.receiveShadow = true
  return { mesh, surfaceHeight }
}

export function forest(atlas: T.Texture) {
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  const rand = randomSequence(60552)
  const verts: number[] = [],
    colors: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  const tree = (x: number, z: number, h: number, index: number) => {
    const [left, center, right] = [
      [0, 244, 447],
      [449, 749, 1082],
      [1087, 1339, 1535],
    ][index]
    const y = snowHeight(x, z) - h * 0.065
    const width = (h * (0.85 + rand() * 0.27)) / 1024
    const yaw = Math.atan2(-x, z - 47) + (rand() - 0.5) * 0.38
    const shade = rand() * 0.35 + 0.61
    const planes = Math.abs(x) < 48 && z < 125 ? 2 : 1
    for (let k = 0; k < planes; k++) {
      const rotation = yaw + k * 1.56
      const i = verts.length / 3
      for (let v = 0; v <= 1; v++)
        for (const u of [left, right]) {
          const d = (u - center) * width
          verts.push(x + Math.cos(rotation) * d, y + v * h, -z - Math.sin(rotation) * d)
          uvs.push(u / 1536, v)
          const s = shade * (v ? 1.06 : 0.64)
          colors.push(s * 0.92, s * 0.97, s + 0.04)
        }
      indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    }
  }
  for (let i = 0; i < 950; i++) {
    const z = -40 + rand() * 256
    const x = (rand() - 0.5) * 218
    const band = 30 + Math.sin(z * 0.11 + 0.25) * 4 + Math.cos(z * 0.057) * 6
    if (Math.abs(x) < band && z < 118 && z > -9) continue
    if (noise(x / 14, z / 23) > 0.43 || (rand() < 0.4 && z < 0)) continue
    tree(x, z, 2.6 + Math.pow(rand(), 1.4) * 9.8, Math.floor(rand() * 3))
  }
  for (const [x, z, h, t] of [
    [16, 13, 8, 0],
    [18, 15, 6, 1],
    [-18, 18, 9, 2],
    [-17, 20, 6, 0],
    [-19.4, 14, 3, 1],
    [19, 28, 5, 0],
    [21, 31, 7, 1],
    [-24, 47, 7, 0],
    [27, 53, 9, 0],
    [24, 64, 5.5, 1],
    [-25, 74, 9, 1],
    [26, 73, 11, 2],
    [-26, 86, 7, 0],
    [25, 94, 8, 0],
    [21, 104, 5, 1],
    [-14, 108, 3, 0],
    [-17, 109, 5, 1],
    [11, 122, 3.6, 0],
  ])
    tree(x, z, h, t)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      map: atlas,
      side: T.DoubleSide,
      vertexColors: true,
      alphaTest: 0.4,
    }),
  )
  mesh.castShadow = true
  return mesh
}

export function outcrops(rockMap: T.Texture, lean: boolean) {
  rockMap.wrapS = rockMap.wrapT = T.MirroredRepeatWrapping
  rockMap.anisotropy = 4
  const rand = randomSequence(81733)
  const geometry = new T.IcosahedronGeometry(1, 1)
  const coarse = new T.IcosahedronGeometry(1, 0)
  const verts: number[] = [],
    colors: number[] = []
  const p = new T.Vector3()
  function stone(x: number, z: number, r: number) {
    const y = snowHeight(x, z) - r * 0.24
    const stretch = 0.65 + rand() * 0.66,
      start = rand() * 75
    const shade = 0.67 + rand() * 0.35
    const item = (lean && Math.abs(x) > 28 ? coarse : geometry).getAttribute('position')
    for (let i = 0; i < item.count; i++) {
      p.fromBufferAttribute(item, i)
      const perturb = noise(p.x * 2 + start, p.z * 2) * 0.21
      const snow = p.y + perturb
      p.multiplyScalar(1 + perturb + 0.1 * noise(p.z * 3, p.y * 3))
      verts.push(x + r * (p.x + 0.29 * p.y), y + r * p.y * stretch, -z + r * 0.82 * p.z)
      colors.push(snow, shade, perturb)
    }
  }
  for (let i = 0; i < 115; i++) {
    const z = -32 + rand() * 180
    const x = (rand() > 0.5 ? 1 : -1) * (32 + rand() * 62)
    const scale = 2 + rand() * Math.min(19, (Math.abs(x) - 24) * 0.4)
    for (let j = 0; j < 4; j++) stone(x + rand() * 8, z + rand() * 7, scale * (0.3 + rand() * 0.9))
  }
  for (const [x, z, r] of [
    [-13, 12, 2.6],
    [-15, 13, 2],
    [14, 20, 1.6],
    [-20, 29, 2.4],
    [24, 72, 2.1],
    [-24, 65, 1.6],
    [-20, 90, 1.9],
    [14, 103, 1.4],
    [17, 107, 1],
  ]) {
    for (let i = 0; i < 5; i++) stone(x + rand() * 2.3, z + rand() * 3, r / (i + 1) ** 0.7)
  }
  const meshGeometry = new T.BufferGeometry()
  meshGeometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  meshGeometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  meshGeometry.computeVertexNormals()
  geometry.dispose()
  coarse.dispose()
  const mesh = new T.Mesh(
    meshGeometry,
    new T.ShaderMaterial({
      uniforms: { cliff: { value: rockMap }, sun: { value: sunlight } },
      vertexShader: `
      attribute vec3 color;
      varying vec3 vPoint;
      varying vec3 vNormal;
      varying vec3 variation;
      void main() {
        vPoint=position;
        vNormal=normal;
        variation=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: `
      uniform sampler2D cliff;
      uniform vec3 sun;
      varying vec3 vPoint;
      varying vec3 vNormal;
      varying vec3 variation;
      void main() {
        vec3 n=normalize(vNormal);
        float dist=length(cameraPosition-vPoint);
        vec3 weight=pow(abs(n),vec3(5.));
        weight/=max(.01,dot(weight,vec3(1.)));
        vec3 p=vPoint*.134;
        vec3 face=texture2D(cliff, p.xy).rgb*weight.z+texture2D(cliff, p.zy).rgb*weight.x+
          texture2D(cliff, p.xz).rgb*weight.y;
        vec3 cracks=texture2D(cliff, p.zy+p.xy*.79+variation.z).rgb;
        float light=max(0.,dot(n,sun));
        float slope=variation.x*.79+n.y*.21+(.83*face.b+.45*cracks.r-.54)*1.4;
        float cap=smoothstep(.54,.76,slope);
        vec3 shadow=vec3(.51,.652,.81);
        vec3 snow=shadow+light*vec3(.61,.46,.31);
        vec3 stone=face*(cracks*.94+.46)*variation.y*(vec3(.356,.524,.79)+light*.74);
        vec3 color=mix(stone,snow*(.947+.125*face.r),cap);
        float haze=1.-exp(-.000053*dist*dist);
        gl_FragColor=vec4(mix(color,vec3(.63,.755,.91),haze),1.);
      }
    `,
    }),
  )
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
