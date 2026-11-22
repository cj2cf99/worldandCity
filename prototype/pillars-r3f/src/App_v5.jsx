import { Suspense, useMemo, useRef, useState, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF, Stars, Sparkles, Stats, AdaptiveDpr } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette, Noise, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { makeNoiseTexture } from './noiseTex.js'
import { dustVert, dustFrag, backVert, backFrag, fogFrag, sheetFrag } from './shaders.js'

const BASE = import.meta.env.BASE_URL
const NOISE_TEX = makeNoiseTexture()
useGLTF.setDecoderPath(BASE + 'draco/')   // local Draco decoder (no CDN)

function dustMaterial(fade, rim = 1) {
  // the ridge is an open heightfield + skirt: draw both faces; the closed pillars only need the front
  return new THREE.ShaderMaterial({
    vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, side: fade ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: { uFade: { value: fade ? 1 : 0 }, uRim: { value: rim }, uTime: { value: 0 }, uNoise: { value: NOISE_TEX } },
  })
}

function Model({ file, fade, order, rim = 1 }) {
  const { scene } = useGLTF(BASE + 'models/' + file)
  const mat = useMemo(() => dustMaterial(fade, rim), [fade, rim])
  useMemo(() => scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.renderOrder = order; o.frustumCulled = false } }), [scene, mat, order])
  useFrame((s) => { mat.uniforms.uTime.value = s.clock.elapsedTime })
  return <primitive object={scene} />
}

function Backdrop() {
  const m = useRef()
  useFrame((s) => { if (m.current) m.current.uniforms.uTime.value = s.clock.elapsedTime })
  return (
    <mesh position={[0, 0, 0]} renderOrder={-10}>
      <planeGeometry args={[46, 34.5]} />
      <shaderMaterial ref={m} vertexShader={backVert} fragmentShader={backFrag} depthWrite={false} uniforms={{ uTime: { value: 0 }, uNoise: { value: NOISE_TEX } }} />
    </mesh>
  )
}

function Fog({ z, top, amt, order, col = [0.38, 0.60, 0.74], add = false }) {
  const m = useRef()
  useFrame((s) => { if (m.current) m.current.uniforms.uTime.value = s.clock.elapsedTime })
  return (
    <Yaw position={[0, -2.0, z]}><mesh renderOrder={order}>
      <planeGeometry args={[44, 14]} />
      <shaderMaterial ref={m} vertexShader={backVert} fragmentShader={fogFrag} transparent depthWrite={false} blending={add ? THREE.AdditiveBlending : THREE.NormalBlending}
        uniforms={{ uTime: { value: 0 }, uTop: { value: top }, uAmt: { value: amt }, uCol: { value: new THREE.Color(...col) }, uNoise: { value: NOISE_TEX } }} />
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
    return Array.from({ length: 34 }, (_, i) => ({ p: [(r() - 0.5) * 17, (r() * 0.9 - 0.15) * 8.5, 1], k: (i < 5 ? 1.7 : 0.6) * (0.6 + r() * 0.7), c: cols[i % 3] }))
  }, [])
  return stars.map((s, i) => (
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
  useEffect(() => { window.__view = (az, pol = Math.PI / 2) => { const c = ctl.current; st.current.user = true; c.autoRotate = false; c.setAzimuthalAngle(az); c.setPolarAngle(pol); c.update(); return { dist: c.getDistance(), pos: c.object.position.toArray().map((v) => +v.toFixed(2)), fov: c.object.fov, zoom: c.object.zoom } } }, [ctl])   // test hook: window.__view(azimuth, polar)
  useEffect(() => { const c = ctl.current; const f = () => { st.current.user = true }; c?.addEventListener('start', f); return () => c?.removeEventListener('start', f) }, [ctl])
  useFrame((_, dt) => {
    const c = ctl.current; if (!c || st.current.user) return
    const a = c.getAzimuthalAngle(); if (a > 0.3) st.current.dir = -1; if (a < -0.3) st.current.dir = 1
    c.autoRotate = true; c.autoRotateSpeed = 0.35 * st.current.dir
  })
  return null
}

function Rig() {
  const { camera, size } = useThree()
  useEffect(() => { camera.zoom = Math.min(1, (size.width / size.height) / (4 / 3)); camera.updateProjectionMatrix() }, [camera, size])
  return null
}

window.__t = { appStart: Math.round(performance.now()), frames: [] }
function Ready({ onReady }) { const n = useRef(0); useFrame(() => { n.current++; if (n.current <= 6) window.__t.frames.push(Math.round(performance.now())); if (n.current === 3) { window.__readyMs = Math.round(performance.now()); onReady() } }); return null }

export default function App() {
  const [fx, setFx] = useState(true)
  const [ready, setReady] = useState(false)
  const ctl = useRef()
  useEffect(() => { const h = (e) => { if (e.key === 'p') setFx((v) => !v) }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  return (
    <>
      <Canvas camera={{ position: [0, 2.3, 60], fov: 9, near: 1, far: 400 }} dpr={[1, 1.25]}
        gl={{ antialias: false, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}>
        <color attach="background" args={['#050a14']} />
        <Rig />
        <Sway ctl={ctl} />
        <Ready onReady={() => setReady(true)} />
        <FollowCam><Backdrop /><BigStars /></FollowCam>
        <group position={[0, 0, -60]}><Stars radius={40} depth={20} count={9000} factor={4} saturation={0.5} fade speed={0.4} /></group>
        <Suspense fallback={null}>
          <Fog z={-6} top={0.72} amt={0.7} order={1} col={[0.30, 0.50, 0.68]} />
          <Model file="pillars.glb" fade order={2} />
          <Fog z={0.8} top={0.60} amt={0.45} order={2.5} col={[0.95, 0.55, 0.22]} add />
          <Fog z={1.6} top={0.58} amt={0.42} order={3} col={[0.50, 0.60, 0.70]} />
          <Fog z={4.0} top={0.44} amt={0.5} order={4} col={[0.52, 0.62, 0.72]} />
        </Suspense>
        <Sparkles count={110} scale={[14, 8, 6]} size={3.2} speed={0.25} color="#ffd9a0" position={[0.4, 2.2, 2]} opacity={0.7} />
        <OrbitControls ref={ctl} target={[0.3, 2.3, 0]} enablePan={false} enableDamping minDistance={32} maxDistance={70}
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
        拖动旋转（限角）· 滚轮缩放 · P 键开关后期（{fx ? '开' : '关'}）
      </div>
    </>
  )
}
