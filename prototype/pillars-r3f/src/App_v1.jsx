import { Suspense, useMemo, useRef, useState, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF, Stars, Sparkles, Stats, AdaptiveDpr } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette, Noise, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { makeNoiseTexture } from './noiseTex.js'
import { dustVert, dustFrag, backVert, backFrag, fogFrag } from './shaders.js'

const BASE = import.meta.env.BASE_URL
const NOISE_TEX = makeNoiseTexture()

function dustMaterial(fade, rim = 1) {
  return new THREE.ShaderMaterial({
    vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, side: THREE.DoubleSide,
    uniforms: { uFade: { value: fade ? 1 : 0 }, uRim: { value: rim }, uTime: { value: 0 }, uNoise: { value: NOISE_TEX } },
  })
}

function Model({ file, fade, order, rim = 1 }) {
  const { scene } = useGLTF(BASE + 'models/' + file)
  const mat = useMemo(() => dustMaterial(fade, rim), [fade, rim])
  useMemo(() => scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.renderOrder = order; o.frustumCulled = false } }), [scene, mat, order])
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

function Fog({ z, top, amt, order }) {
  const m = useRef()
  useFrame((s) => { if (m.current) m.current.uniforms.uTime.value = s.clock.elapsedTime })
  return (
    <mesh position={[0, -1.2, z]} renderOrder={order}>
      <planeGeometry args={[34, 12]} />
      <shaderMaterial ref={m} vertexShader={backVert} fragmentShader={fogFrag} transparent depthWrite={false}
        uniforms={{ uTime: { value: 0 }, uTop: { value: top }, uAmt: { value: amt }, uNoise: { value: NOISE_TEX } }} />
    </mesh>
  )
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
    return Array.from({ length: 16 }, (_, i) => ({ p: [(r() - 0.5) * 17, (r() * 0.9 - 0.15) * 8.5, 1], k: (i < 4 ? 1.6 : 0.7) * (0.6 + r() * 0.7), c: cols[i % 3] }))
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

function Rig() {
  const { camera, size } = useThree()
  useEffect(() => { camera.zoom = Math.min(1, (size.width / size.height) / (4 / 3)); camera.updateProjectionMatrix() }, [camera, size])
  return null
}

function Ready({ onReady }) { const n = useRef(0); useFrame(() => { if (++n.current === 3) onReady() }); return null }

export default function App() {
  const [fx, setFx] = useState(true)
  const [ready, setReady] = useState(false)
  useEffect(() => { const h = (e) => { if (e.key === 'p') setFx((v) => !v) }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  return (
    <>
      <Canvas camera={{ position: [0, 2.3, 60], fov: 9, near: 1, far: 400 }} dpr={[1, 1.5]}
        gl={{ antialias: false, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}>
        <color attach="background" args={['#050a14']} />
        <Rig />
        <Ready onReady={() => setReady(true)} />
        <FollowCam><Backdrop /><BigStars /></FollowCam>
        <group position={[0, 0, -60]}><Stars radius={40} depth={20} count={2600} factor={4} saturation={0.5} fade speed={0.4} /></group>
        <Suspense fallback={null}>
          <Fog z={-4} top={0.78} amt={0.6} order={1} />
          <Model file="pillars.glb" fade order={2} />
          <Fog z={1.0} top={0.76} amt={1.0} order={3} />
          <Model file="ridge.glb" fade={false} order={4} rim={0.0} />
        </Suspense>
        <Sparkles count={110} scale={[14, 8, 6]} size={3.2} speed={0.25} color="#ffd9a0" position={[0.4, 2.2, 2]} opacity={0.7} />
        <OrbitControls target={[0.3, 2.3, 0]} enablePan={false} enableDamping minDistance={32} maxDistance={70}
          minAzimuthAngle={-0.7} maxAzimuthAngle={0.7} minPolarAngle={Math.PI / 2 - 0.25} maxPolarAngle={Math.PI / 2 + 0.2} />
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
