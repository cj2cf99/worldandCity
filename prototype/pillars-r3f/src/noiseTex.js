import * as THREE from 'three'
// One tileable 3D gradient-noise volume (period P units, N^3 voxels) replaces the procedural hash noise in the shaders:
// the heavy unrolled hash/sin code was making the first frame take ~30 s to compile.
export function makeNoiseTexture(N = 64, P = 4) {
  let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const G = new Float32Array(P * P * P * 3)
  for (let i = 0; i < P * P * P; i++) { let x, y, z, l; do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; z = rnd() * 2 - 1; l = x * x + y * y + z * z } while (l > 1 || l < 0.01); l = Math.sqrt(l); G[i * 3] = x / l; G[i * 3 + 1] = y / l; G[i * 3 + 2] = z / l }
  const g = (ix, iy, iz) => ((((ix % P) + P) % P) * P * P + (((iy % P) + P) % P) * P + (((iz % P) + P) % P)) * 3
  const fade = (t) => t * t * (3 - 2 * t)
  const data = new Uint8Array(N * N * N)
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x * P / N, py = y * P / N, pz = z * P / N
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz), fx = px - ix, fy = py - iy, fz = pz - iz
    const d = (dx, dy, dz) => { const k = g(ix + dx, iy + dy, iz + dz); return G[k] * (fx - dx) + G[k + 1] * (fy - dy) + G[k + 2] * (fz - dz) }
    const u = fade(fx), v = fade(fy), w = fade(fz)
    const l = (a, b, t) => a + (b - a) * t
    const n = l(l(l(d(0, 0, 0), d(1, 0, 0), u), l(d(0, 1, 0), d(1, 1, 0), u), v), l(l(d(0, 0, 1), d(1, 0, 1), u), l(d(0, 1, 1), d(1, 1, 1), u), v), w)
    data[(z * N + y) * N + x] = Math.max(0, Math.min(255, Math.round((n * 0.9 + 0.5) * 255)))
  }
  const t = new THREE.Data3DTexture(data, N, N, N)
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.unpackAlignment = 1; t.needsUpdate = true
  return t
}
