import { Suspense, useMemo, useRef, useState, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF, Stars, Sparkles, Stats, AdaptiveDpr } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette, Noise, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { makeNoiseTexture } from './noiseTex.js'
import { volVert, volFrag, loadSdf } from './volume.js'
import { nebBack, nebMid, nebFront } from './nebula.js'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { dustVert, dustFrag, backVert, backFrag, fogFrag, sheetFrag, partVert, partFrag } from './shaders.js'

const BASE = import.meta.env.BASE_URL
const NOISE_TEX = makeNoiseTexture()
useGLTF.setDecoderPath(BASE + 'draco/')   // local Draco decoder (no CDN)

function dustMaterial(fade, rim = 1) {
  // the ridge is an open heightfield + skirt: draw both faces; the closed pillars only need the front
  return new THREE.ShaderMaterial({
    vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, side: fade ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: { uFade: { value: fade ? 1 : 0 }, uRim: { value: rim }, uTime: { value: 0 }, uMul: { value: 1 }, uAlphaMul: { value: 1 }, uCore: { value: 0 }, uInset: { value: 0 }, uNoise: { value: NOISE_TEX } },
  })
}

function Model({ file, fade, order, rim = 1, visible = true, core = false }) {
  const { scene } = useGLTF(BASE + 'models/' + file)
  const mat = useMemo(() => dustMaterial(fade, rim), [fade, rim])
  useMemo(() => scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.renderOrder = order; o.frustumCulled = false } }), [scene, mat, order])
  useEffect(() => { mat.uniforms.uMul.value = 1; mat.uniforms.uAlphaMul.value = core ? 0.95 : 1; mat.uniforms.uCore.value = core ? 1 : 0; mat.uniforms.uInset.value = core ? 0.06 : 0 }, [mat, core])   // with particles on, the mesh is only the dark core
  useFrame((s) => { mat.uniforms.uTime.value = s.clock.elapsedTime })
  return <primitive object={scene} visible={visible} />
}

// ---- dense particle gas sampled on the pillar surface (soft sprites, edge particles diffuse outward and drift up) ----
const PART_COUNT = 650000
function PillarParticles({ visible }) {
  const { scene } = useGLTF(BASE + 'models/pillars.glb')
  const geo = useMemo(() => {
    const meshes = []; scene.traverse((o) => { if (o.isMesh) meshes.push(o) })
    const tris = meshes.map((m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3)
    const total = tris.reduce((p, c) => p + c, 0)
    const pos = new Float32Array(PART_COUNT * 3), nor = new Float32Array(PART_COUNT * 3), seed = new Float32Array(PART_COUNT), size = new Float32Array(PART_COUNT)
    const p = new THREE.Vector3(), n = new THREE.Vector3(); let k = 0
    let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    meshes.forEach((m, i) => {
      const cnt = Math.round(PART_COUNT * tris[i] / total); m.updateWorldMatrix(true, false)
      const sampler = new MeshSurfaceSampler(m).build()
      for (let j = 0; j < cnt && k < PART_COUNT; j++, k++) {
        sampler.sample(p, n); p.applyMatrix4(m.matrixWorld); n.transformDirection(m.matrixWorld)
        const off = r() * 0.10 - 0.07   // a little inside, a little outside: gives the shell some thickness
        pos[k * 3] = p.x + n.x * off; pos[k * 3 + 1] = p.y + n.y * off; pos[k * 3 + 2] = p.z + n.z * off
        nor[k * 3] = n.x; nor[k * 3 + 1] = n.y; nor[k * 3 + 2] = n.z
        seed[k] = r(); size[k] = 0.55 + r() * 0.95
      }
    })
    // ---- extra structure the smooth tubes lack: knobbly globules on the upper edges and ragged drips down the flanks ----
    const P = Array.from(pos.subarray(0, k * 3)), Nn = Array.from(nor.subarray(0, k * 3)), S = Array.from(seed.subarray(0, k)), Z = Array.from(size.subarray(0, k))
    const push = (x, y, z, nx, ny, nz, sz) => { P.push(x, y, z); Nn.push(nx, ny, nz); S.push(r()); Z.push(sz) }
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r())
    const pick = (ok) => { for (let t = 0; t < 60; t++) { const i = Math.floor(r() * k); const y = pos[i * 3 + 1], ny = nor[i * 3 + 1]; if (ok(y, ny)) return i } return Math.floor(r() * k) }
    for (let c = 0; c < 260; c++) {              // globules: dense lumps that bulge out of the surface, mostly high up and on the lit side
      const i = pick((y, ny) => y > 1.2 && ny > -0.3)
      const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2], R = 0.04 + r() * 0.11, out = R * (0.3 + r() * 0.5)
      const cx = pos[i * 3] + nx * out, cy = pos[i * 3 + 1] + ny * out, cz = pos[i * 3 + 2] + nz * out
      const m = Math.floor(180 + R * 2600)
      for (let j = 0; j < m; j++) {
        let dx = gauss(), dy = gauss(), dz = gauss(); const l = Math.hypot(dx, dy, dz) + 1e-6, rr = R * Math.pow(r(), 0.33)
        dx /= l; dy /= l; dz /= l
        push(cx + dx * rr, cy + dy * rr, cz + dz * rr, dx * 0.35 + nx * 0.65, dy * 0.35 + ny * 0.65, dz * 0.35 + nz * 0.65, 0.5 + r() * 0.8)
      }
    }
    for (let c = 0; c < 130; c++) {              // drips: thin trails hanging down from side-facing surfaces
      const i = pick((y, ny) => y > 0.3 && y < 4.4 && Math.abs(ny) < 0.45)
      const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2], L = 0.25 + r() * 1.1, w0 = 0.015 + r() * 0.03
      let x = pos[i * 3] + nx * 0.03, y = pos[i * 3 + 1], z = pos[i * 3 + 2] + nz * 0.03
      const m = Math.floor(L * 260)
      for (let j = 0; j < m; j++) {
        const f = j / m, w = w0 * (1 - 0.7 * f)
        x += (r() - 0.5) * 0.006 + nx * 0.0012; z += (r() - 0.5) * 0.006 + nz * 0.0012; y -= L / m
        push(x + gauss() * w, y, z + gauss() * w, nx, ny, nz, 0.45 + r() * 0.5)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3))
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(Z, 1))
    window.__particles = S.length; g.userData.base = k; return g
  }, [scene])
  const mk = (u, add = false) => new THREE.ShaderMaterial({
    vertexShader: partVert, fragmentShader: partFrag, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uDark: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uTintAmt: { value: 0 }, uEdgeOnly: { value: 0 }, uNoise: { value: NOISE_TEX }, ...u },
  })
  // dense grains + a sparse halo of large, faint, far-drifting grains (the "slight diffusion")
  const mats = useMemo(() => ({
    grain: mk({ uSize: { value: 0.019 }, uDiffuse: { value: 1 }, uAlpha: { value: 0.7 }, uDark: { value: 1.0 } }),
    halo: mk({ uSize: { value: 0.12 }, uDiffuse: { value: 2.0 }, uAlpha: { value: 0.03 }, uDark: { value: 1 }, uTint: { value: new THREE.Color(0.45, 0.78, 1.0) }, uTintAmt: { value: 0.85 }, uEdgeOnly: { value: 1 } }, true),   // cyan ionisation glow around the pillars
  }), [])
  const haloGeo = useMemo(() => {   // every 5th grain: an even spread over all pillars
    const src = geo.attributes, n = Math.floor(geo.userData.base / 10), g = new THREE.BufferGeometry()   // halo only from the surface shell, not from globules/drips
    for (const [name, size] of [['position', 3], ['normal', 3], ['aSeed', 1], ['aSize', 1]]) {
      const out = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = src[name].array[i * 10 * size + c]
      g.setAttribute(name, new THREE.BufferAttribute(out, size))
    }
    return g
  }, [geo])
  useFrame((s) => {
    const sc = s.gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(s.camera.fov / 2))) * s.camera.zoom
    for (const m of Object.values(mats)) { m.uniforms.uTime.value = s.clock.elapsedTime; m.uniforms.uScale.value = sc }
  })
  return (
    <group visible={visible}>
      <points geometry={geo} material={mats.grain} renderOrder={2.2} frustumCulled={false} />
      <points geometry={haloGeo} material={mats.halo} renderOrder={2.3} frustumCulled={false} />
    </group>
  )
}

// ---- Eagle Nebula cavity: three layers baked once into textures, placed at different depths (parallax), each facing the camera ----
function BakedLayer({ frag, size, res, position, order, opaque = false, fade }) {
  const { gl } = useThree()
  const mat = useRef()
  // near layers only frame the wide shot: they fade out as the camera zooms in toward the pillars
  useFrame(({ camera }) => { if (!fade || !mat.current) return; const d = camera.position.length(); mat.current.opacity = THREE.MathUtils.smoothstep(d, fade[0], fade[1]) })
  const tex = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(res[0], res[1])
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const m = new THREE.ShaderMaterial({ vertexShader: backVert, fragmentShader: frag, blending: THREE.NoBlending, uniforms: { uNoise: { value: NOISE_TEX } } })
    sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m))
    const prev = gl.getRenderTarget(), pc = new THREE.Color(); gl.getClearColor(pc); const pa = gl.getClearAlpha()
    gl.setClearColor(0x000000, 0); gl.setRenderTarget(rt); gl.clear(); gl.render(sc, cam); gl.setRenderTarget(prev); gl.setClearColor(pc, pa)
    m.dispose(); rt.texture.colorSpace = THREE.LinearSRGBColorSpace; return rt.texture
  }, [gl, frag, res])
  return (
    <Yaw position={position}>
      <mesh renderOrder={order}>
        <planeGeometry args={size} />
        <meshBasicMaterial ref={mat} map={tex} transparent={!opaque} depthWrite={false} />
      </mesh>
    </Yaw>
  )
}
function Nebula() {
  return (
    <>
      <BakedLayer frag={nebBack} size={[130, 86]} res={[2048, 1356]} position={[0, 5.6, -150]} order={-9} opaque />
      <BakedLayer frag={nebMid} size={[80, 53]} res={[2048, 1356]} position={[0, 4.6, -40]} order={-8} fade={[90, 160]} />
      <BakedLayer frag={nebFront} size={[52, 35]} res={[1536, 1034]} position={[0, 4.05, 70]} order={6} fade={[140, 200]} />
    </>
  )
}
function ClusterStars() {   // the young cluster (NGC 6611) above-right of the pillars
  const tex = useFlare()
  const stars = useMemo(() => {
    let s = 17; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    return Array.from({ length: 46 }, () => { const a = r() * 6.283, d = Math.sqrt(-2 * Math.log(r() + 1e-6)) * 1.6; return { p: [4.5 + Math.cos(a) * d * 1.4, 9.5 + Math.sin(a) * d, -14 + (r() - 0.5) * 8], k: 0.5 + r() * 1.3, c: r() < 0.55 ? '#ffd6f2' : '#e0e8ff' } })
  }, [])
  return stars.map((s, i) => (
    <sprite key={i} position={s.p} scale={[s.k, s.k, 1]} renderOrder={-7}>
      <spriteMaterial map={tex} color={s.c} blending={THREE.AdditiveBlending} depthWrite={false} transparent />
    </sprite>
  ))
}

// the sky is static: render its (heavy) shader once into a texture, then just show the texture
// ---- volumetric pillars: raymarch the baked signed-distance volume (NASA visualisation look) ----
function VolumePillars({ visible, webb }) {
  const [vol, setVol] = useState(null)
  useEffect(() => { loadSdf(BASE).then(setVol) }, [])
  const mat = useMemo(() => vol && new THREE.ShaderMaterial({
    vertexShader: volVert, fragmentShader: volFrag, transparent: true, depthWrite: false, side: THREE.BackSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,   // the shader outputs premultiplied colour
    uniforms: { uSdf: { value: vol.tex }, uMin: { value: vol.min }, uMax: { value: vol.max }, uRange: { value: vol.range }, uTime: { value: 0 }, uWebb: { value: 0 },
      uLight: { value: new THREE.Vector3(0.15, 0.85, -0.5).normalize() }, uNoise: { value: NOISE_TEX } },
  }), [vol])
  useFrame((s) => { if (!mat) return; mat.uniforms.uTime.value = s.clock.elapsedTime; mat.uniforms.uWebb.value += ((webb ? 1 : 0) - mat.uniforms.uWebb.value) * 0.08 })
  if (!vol) return null
  const c = vol.min.clone().add(vol.max).multiplyScalar(0.5), sz = vol.max.clone().sub(vol.min)
  return <mesh position={c.toArray()} material={mat} renderOrder={2.1} visible={visible} frustumCulled={false}><boxGeometry args={sz.toArray()} /></mesh>
}

function Backdrop() {
  const { gl } = useThree()
  const tex = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(2048, 1536, { type: THREE.HalfFloatType })
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const m = new THREE.ShaderMaterial({ vertexShader: backVert, fragmentShader: backFrag, uniforms: { uTime: { value: 0 }, uNoise: { value: NOISE_TEX } } })
    sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m))
    const prev = gl.getRenderTarget(); gl.setRenderTarget(rt); gl.render(sc, cam); gl.setRenderTarget(prev)
    m.dispose(); return rt.texture
  }, [gl])
  return (
    <mesh position={[0, 0, 0]} renderOrder={-10}>
      <planeGeometry args={[46, 34.5]} />
      <meshBasicMaterial map={tex} depthWrite={false} />
    </mesh>
  )
}

function Fog({ z, top, amt, order, col = [0.38, 0.60, 0.74], add = false, rim = 0 }) {
  const m = useRef()
  useFrame((s) => { if (m.current) m.current.uniforms.uTime.value = s.clock.elapsedTime })
  return (
    <Yaw position={[0, -0.6, z]}><mesh renderOrder={order}>
      <planeGeometry args={[44, 14]} />
      <shaderMaterial ref={m} vertexShader={backVert} fragmentShader={fogFrag} transparent depthWrite={false} blending={add ? THREE.AdditiveBlending : THREE.NormalBlending}
        uniforms={{ uTime: { value: 0 }, uTop: { value: top }, uAmt: { value: amt }, uCol: { value: new THREE.Color(...col) }, uRimAmt: { value: rim }, uNoise: { value: NOISE_TEX } }} />
    </mesh></Yaw>
  )
}

// keeps a flat layer facing the camera horizontally, so fog and dust sheets still read when you orbit to the side
function Yaw({ position, children }) {
  const g = useRef()
  useFrame(({ camera }) => { g.current.rotation.y = Math.atan2(camera.position.x - position[0], camera.position.z - position[2]) })
  return <group ref={g} position={position}>{children}</group>
}

// dark dust sheets (ported from the Blender scene: same positions, y-up)
const SHEETS = [
  // only the low dust band stays: the crest wisps and the mid veil floated in empty sky when seen from the side
  { p: [0.3, -1.5, 2.4], s: [15, 6.4], roll: 8, seed: 1, mode: 0, k: 0.75 },
]
function Sheets() {
  return SHEETS.map((d, i) => (
    <Yaw key={i} position={d.p}>
      <mesh rotation={[0, 0, THREE.MathUtils.degToRad(d.roll)]} renderOrder={d.mode === 0 ? 5 : 3.5}>
        <planeGeometry args={d.s} />
        <shaderMaterial vertexShader={backVert} fragmentShader={sheetFrag} transparent depthWrite={false}
          uniforms={{ uSeed: { value: d.seed }, uStrength: { value: d.k }, uMode: { value: d.mode }, uNoise: { value: NOISE_TEX } }} />
      </mesh>
    </Yaw>
  ))
}

// 4-ray flare texture for the bright stars (drawn once on a canvas)
function useFlare() {
  return useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d'); g.translate(128, 128)
    const rad = g.createRadialGradient(0, 0, 0, 0, 0, 128)
    rad.addColorStop(0, 'rgba(255,255,255,1)'); rad.addColorStop(0.06, 'rgba(255,255,255,.9)'); rad.addColorStop(0.2, 'rgba(255,255,255,.06)'); rad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = rad; g.fillRect(-128, -128, 256, 256)
    for (let a = 0; a < 4; a++) {
      g.save(); g.rotate(a * Math.PI / 2)
      const l = g.createLinearGradient(0, 0, 128, 0); l.addColorStop(0, 'rgba(255,255,255,.9)'); l.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = l; g.fillRect(0, -1.2, 128, 2.4); g.restore()
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  }, [])
}

function BigStars() {
  const tex = useFlare()
  const stars = useMemo(() => {
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    const cols = ['#fff1da', '#d8e8ff', '#ffd2c0']
    return Array.from({ length: 12 }, (_, i) => ({ p: [(r() - 0.5) * 17, (r() * 0.9 - 0.15) * 8.5, 1], k: (i < 4 ? 1.25 : 0.5) * (0.6 + r() * 0.7), c: cols[i % 3] }))
  }, [])
  const cluster = useMemo(() => {   // young cluster (NGC 6611 side) above-right of the pillar tips
    let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    return Array.from({ length: 26 }, () => { const a = r() * 6.283, d = Math.sqrt(-2 * Math.log(r() + 1e-6)) * 0.35; return { p: [1.4 + Math.cos(a) * d * 1.3, 3.2 + Math.sin(a) * d, 1], k: 0.18 + r() * 0.35, c: r() < 0.6 ? '#ffc8f0' : '#d8e4ff' } })
  }, [])
  return [...stars, ...cluster].map((s, i) => (
    <sprite key={i} position={s.p} scale={[s.k, s.k, 1]} renderOrder={-5}>
      <spriteMaterial map={tex} color={s.c} blending={THREE.AdditiveBlending} depthWrite={false} transparent />
    </sprite>
  ))
}

// distant layers stay glued 100 units in front of the camera: no edges when you orbit, no parallax (they are far away)
function FollowCam({ children }) {
  const g = useRef(); const f = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }) => { f.set(0, 0, -100).applyQuaternion(camera.quaternion); g.current.position.copy(camera.position).add(f); g.current.quaternion.copy(camera.quaternion) })
  return <group ref={g}>{children}</group>
}

// slow idle sway between +-0.3 rad until the user grabs the scene
function Sway({ ctl }) {
  const st = useRef({ dir: 1, user: false })
  useEffect(() => { window.__view = (az, pol = Math.PI / 2, dist) => {
    const c = ctl.current; st.current.user = true; c.autoRotate = false
    const d = dist || c.getDistance(), t = c.target
    c.object.position.set(t.x + d * Math.sin(pol) * Math.sin(az), t.y + d * Math.cos(pol), t.z + d * Math.sin(pol) * Math.cos(az))
    c.update()
    return { far: c.object.far, dist: +c.getDistance().toFixed(1), pos: c.object.position.toArray().map((v) => +v.toFixed(2)) }
  }}, [ctl])   // test hook: window.__view(azimuth, polar)
  useEffect(() => { const c = ctl.current; const f = () => { st.current.user = true }; c?.addEventListener('start', f); return () => c?.removeEventListener('start', f) }, [ctl])
  useFrame((_, dt) => {
    const c = ctl.current; if (!c || st.current.user) return
    const a = c.getAzimuthalAngle(); if (a > 0.3) st.current.dir = -1; if (a < -0.3) st.current.dir = 1
    c.autoRotate = true; c.autoRotateSpeed = 0.35 * st.current.dir
  })
  return null
}

function Rig() {
  const { camera, size, scene } = useThree()
  useEffect(() => { window.__scene = scene }, [scene])   // test hook
  useEffect(() => { camera.zoom = Math.min(1, (size.width / size.height) / (4 / 3)); camera.updateProjectionMatrix() }, [camera, size])
  return null
}

window.__t = { appStart: Math.round(performance.now()), frames: [] }
function Ready({ onReady }) { const n = useRef(0); useFrame(() => { n.current++; if (n.current <= 6) window.__t.frames.push(Math.round(performance.now())); if (n.current === 3) { window.__readyMs = Math.round(performance.now()); onReady() } }); return null }

export default function App() {
  const [fx, setFx] = useState(true)
  const [ready, setReady] = useState(false)
  const [meshOn, setMeshOn] = useState(true)
  const [partOn, setPartOn] = useState(true)
  const [volOn, setVolOn] = useState(true)
  const [webb, setWebb] = useState(true)
  const ctl = useRef()
  useEffect(() => { const h = (e) => { if (e.key === 'p') setFx((v) => !v); if (e.key === 'm') setMeshOn((v) => !v); if (e.key === 'o') setPartOn((v) => !v); if (e.key === 'v') setVolOn((v) => !v); if (e.key === 'w') setWebb((v) => !v) }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  return (
    <>
      <Canvas camera={{ position: [0.1, 2.6, 240], fov: 8.4, near: 1, far: 2000 }} dpr={[1, 1.25]}
        gl={{ antialias: false, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}>
        <color attach="background" args={['#050a14']} />
        <Rig />
        <Sway ctl={ctl} />
        <Ready onReady={() => setReady(true)} />
        {volOn ? <Nebula /> : <FollowCam><Backdrop /><BigStars /></FollowCam>}
        {volOn && <ClusterStars />}
        <group position={[0, 0, -60]}><Stars radius={40} depth={20} count={3000} factor={2.5} saturation={0.5} fade speed={0.4} /></group>
        <Suspense fallback={null}>
          {!volOn && <Fog z={-6} top={0.70} amt={0.55} order={1} col={[0.20, 0.32, 0.45]} />}
          <Model file="pillars.glb" fade order={2} visible={!volOn && meshOn} core={partOn} />
          <PillarParticles visible={!volOn && partOn} />
          <VolumePillars visible={volOn} webb={webb} />
          {!volOn && <>   {/* the volume dissolves into its own smoke; the warm cloud banks belong to the mesh/particle look */}
            <Fog z={0.8} top={0.60} amt={0.35} order={2.5} col={[0.95, 0.55, 0.22]} add />
            <Fog z={1.6} top={0.56} amt={0.85} order={3} col={[0.38, 0.22, 0.11]} rim={1.5} />
            <Fog z={4.0} top={0.40} amt={0.95} order={4} col={[0.26, 0.14, 0.07]} rim={1.2} />
          </>}
        </Suspense>
        <Sparkles count={110} scale={[14, 8, 6]} size={3.2} speed={0.25} color="#ffd9a0" position={[0.4, 2.2, 2]} opacity={0.7} />
        <OrbitControls ref={ctl} target={[0.1, 2.6, 0]} enablePan={false} enableDamping zoomSpeed={2.2} minDistance={32} maxDistance={300}
          minAzimuthAngle={-1.45} maxAzimuthAngle={1.45} minPolarAngle={Math.PI / 2 - 0.5} maxPolarAngle={Math.PI / 2 + 0.25} />
        <AdaptiveDpr pixelated={false} />
        {fx && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={0.5} luminanceThreshold={1.0} luminanceSmoothing={0.25} radius={0.85} />
            <Vignette offset={0.3} darkness={0.55} />
            <Noise opacity={0.05} blendFunction={BlendFunction.SOFT_LIGHT} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
        <Stats />
      </Canvas>
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#050a14', color: '#9fc0d8', font: '14px system-ui', letterSpacing: 2, pointerEvents: 'none', opacity: ready ? 0 : 1, transition: 'opacity 1.2s' }}>载入星云…</div>
      <div style={{ position: 'fixed', left: 12, bottom: 10, font: '12px system-ui', color: '#9fc0d8', opacity: 0.8 }}>
        拖动旋转 · 滚轮缩放 · P 后期（{fx ? '开' : '关'}）· M 网格（{meshOn ? '开' : '关'}）· O 粒子（{partOn ? '开' : '关'}）· V 体积（{volOn ? '开' : '关'}）· W {webb ? '韦伯' : '哈勃'}
      </div>
    </>
  )
}
