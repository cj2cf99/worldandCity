// Raymarched volumetric pillars (look of the NASA/STScI Hubble+Webb visualisation):
// shape = baked signed-distance volume of the Blender pillars; billowy edges = noise erosion of that distance;
// light = short march toward the star cluster (self-shadowing); halo = glow integrated just outside the surface.
import * as THREE from 'three'
import { NOISE } from './shaders.js'

export const volVert = /* glsl */`
varying vec3 vWorld;
void main(){ vec4 w = modelMatrix*vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`

export const volFrag = /* glsl */`
precision highp float;
precision highp sampler3D;
uniform sampler3D uSdf; uniform vec3 uMin; uniform vec3 uMax; uniform float uRange;
uniform float uTime; uniform float uWebb; uniform vec3 uLight;
varying vec3 vWorld;
${NOISE}
float sdf(vec3 p){ vec3 uvw = (p-uMin)/(uMax-uMin); return (textureLod(uSdf, uvw, 0.0).r*255.0-128.0)/127.0*uRange; }
float dens(vec3 p, float s){
  vec3 q = p*vec3(2.0,0.9,2.0) + vec3(0.0,-uTime*0.02,0.0);
  float d = s + (fbm4(q)-0.5)*0.55 + (fbm2(p*6.5+vec3(0.0,-uTime*0.04,0.0))-0.5)*0.16;   // billowy, eroded surface
  return smoothstep(0.06,-0.16,d) * smoothstep(-2.4,0.6,p.y);                           // base dissolves into the nebula
}
float densCheap(vec3 p){ float s = sdf(p); return smoothstep(0.08,-0.2, s + (fbm2(p*2.0)-0.5)*0.4) * smoothstep(-2.4,0.6,p.y); }
void main(){
  vec3 ro = cameraPosition, rd = normalize(vWorld - ro);
  vec3 t0 = (uMin-ro)/rd, t1 = (uMax-ro)/rd, tmn = min(t0,t1), tmx = max(t0,t1);
  float tn = max(max(max(tmn.x,tmn.y),tmn.z), 0.0), tf = min(min(tmx.x,tmx.y),tmx.z);
  if (tn >= tf) discard;
  const int N = 88; float dt = (tf-tn)/float(N);
  float t = tn + dt*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
  vec3 acc = vec3(0.0); float T = 1.0;
  // palettes: Hubble = opaque dark-brown dust, warm-lit tops, cyan halo; Webb = translucent orange-red dust, deep blue halo
  vec3 core = mix(vec3(0.07,0.035,0.018), vec3(0.22,0.06,0.03), uWebb);
  vec3 lit  = mix(vec3(1.0,0.62,0.30),  vec3(1.0,0.45,0.16), uWebb);
  vec3 halo = mix(vec3(0.20,0.62,0.80), vec3(0.18,0.35,0.95), uWebb);
  float ext = mix(22.0, 9.0, uWebb);
  for (int i=0; i<N; i++){
    vec3 p = ro + rd*t;
    float s = sdf(p);
    if (s < 0.45){
      float de = dens(p, s);
      if (de > 0.003){
        float sh = densCheap(p+uLight*0.16) + densCheap(p+uLight*0.40) + densCheap(p+uLight*0.80);
        float Tl = exp(-sh*mix(2.2,1.1,uWebb));                    // how much starlight reaches this point
        float rim = 1.0 - smoothstep(0.0,0.6,de);                  // thin outer gas glows more
        vec3 col = mix(core, lit*(0.55+0.9*Tl), Tl*0.85) + halo*rim*0.35 + mix(vec3(0.0), vec3(0.6,0.12,0.04), uWebb)*de*0.25;
        float a = 1.0 - exp(-de*dt*ext);
        acc += T*a*col; T *= 1.0-a;
      }
    }
    acc += T*halo*exp(-max(s,0.0)*4.5)*dt*0.22*smoothstep(-1.5,2.5,p.y);   // ionised glow hugging the surface
    if (T < 0.02) break;
    t += dt;
  }
  gl_FragColor = vec4(acc, 1.0-T);
}`

export async function loadSdf(base) {
  const meta = await (await fetch(base + 'models/pillars_sdf.json')).json()
  const buf = new Uint8Array(await (await fetch(base + 'models/pillars_sdf.bin')).arrayBuffer())
  const [w, h, d] = meta.dims
  const tex = new THREE.Data3DTexture(buf, w, h, d)
  tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping
  tex.unpackAlignment = 1; tex.needsUpdate = true
  return { tex, min: new THREE.Vector3(...meta.min), max: new THREE.Vector3(...meta.max), range: meta.range }
}
