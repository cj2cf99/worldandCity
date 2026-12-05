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
// ---------------- photographic-realism pass ----------------
// Real pillar photos are dominated by fine, vertical, filament-like structure (ridged, flow-aligned), dark dust creases,
// and a thin, crisp, bright ionisation front along every ridge. The surface is therefore made of ridged strata, not of soft blobs.
float strata(vec3 p){
  vec3 w = vec3(fbm2(p*1.1+vec3(1.0,0.0,0.0)), fbm2(p*1.1+vec3(4.0,2.0,0.0)), 0.0) - 0.5;
  vec3 q = p*vec3(7.5,1.4,7.5) + w*vec3(2.4,0.7,2.4) + vec3(0.0,-uTime*0.008,0.0);
  return 1.0 - abs(2.0*fbm4(q)-1.0);                         // 1 on a ridge, 0 in a crease
}
float erode(vec3 p, float s){
  float lo  = (fbm4(p*vec3(1.8,0.8,1.8))-0.5)*0.14;
  float mid = (fbm2(p*vec3(9.0,3.0,9.0)+vec3(0.0,-uTime*0.02,0.0))-0.5)*0.10;
  float hi  = (fbm2(p*26.0)-0.5)*0.045;
  return s + lo + mid + hi - 0.055*pow(strata(p),3.0);       // ridges stand proud: crisp relief
}
float baseFade(vec3 p){
  float smoke = smoothstep(0.35,0.72, fbm2(vec3(p.x*3.0, p.y*0.35-uTime*0.03, p.z*3.0)));
  return mix(smoke*0.6, 1.0, smoothstep(-1.3,0.3,p.y)) * smoothstep(-2.8,-1.5,p.y);
}
float dens(vec3 p, float s){
  float d = erode(p,s);
  float wisp = 0.5 + fbm2(p*5.0);
  return (smoothstep(0.035,-0.035,d) + 0.10*smoothstep(0.22,0.03,d)*wisp) * baseFade(p);   // narrow transition = sharp edge, faint wispy shell
}
float densL(vec3 p){ return smoothstep(0.03,-0.03, sdf(p) + (fbm2(p*7.0)-0.5)*0.12) * smoothstep(-2.4,0.6,p.y); }   // cheap occluder for self-shadow
void main(){
  vec3 ro = cameraPosition, rd = normalize(vWorld - ro);
  vec3 t0 = (uMin-ro)/rd, t1 = (uMax-ro)/rd, tmn = min(t0,t1), tmx = max(t0,t1);
  float tn = max(max(max(tmn.x,tmn.y),tmn.z), 0.0), tf = min(min(tmx.x,tmx.y),tmx.z);
  if (tn >= tf) discard;
  float t = tn + 0.03*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
  vec3 acc = vec3(0.0); float T = 1.0;
  // Webb palette sampled from the reference frame (linear): dark 0.105/0.026/0.021, mid 0.243/0.087/0.061, bright 0.638/0.274/0.13, halo 0.036/0.05/0.128
  vec3 dark = mix(vec3(0.045,0.022,0.012), vec3(0.075,0.018,0.014), uWebb);
  vec3 orng = mix(vec3(0.55,0.32,0.13), vec3(0.30,0.10,0.06), uWebb);
  vec3 vein = mix(vec3(1.0,0.72,0.32), vec3(0.95,0.42,0.14), uWebb);
  vec3 halo = mix(vec3(0.20,0.62,0.80), vec3(0.10,0.16,0.42), uWebb);
  vec3 L = normalize(vec3(-0.45,0.80,0.40));
  float ext = mix(30.0, 22.0, uWebb), tm = uTime*0.012;
  for (int i=0; i<170; i++){
    vec3 p = ro + rd*t;
    float s = sdf(p);
    float stp = s > 0.35 ? max(0.07, (s-0.3)*0.8) : (s > 0.0 ? 0.03 : 0.022);     // fine steps through the gas, long strides through empty space
    if (s < 0.5){
      float de = dens(p, s);
      if (de > 0.004){
        float st = strata(p);
        // self-shadow: four taps toward the star cluster
        float sh = densL(p+uLight*0.05) + densL(p+uLight*0.13) + densL(p+uLight*0.30) + densL(p+uLight*0.62);
        float Tl = exp(-sh*2.4);
        const float e = 0.06;
        vec3 gN = normalize(vec3(sdf(p+vec3(e,0,0))-sdf(p-vec3(e,0,0)), sdf(p+vec3(0,e,0))-sdf(p-vec3(0,e,0)), sdf(p+vec3(0,0,e))-sdf(p-vec3(0,0,e))) + 1e-5);
        float lam = clamp(dot(gN, L)*0.6+0.4, 0.0, 1.0);
        float lit = Tl*lam*lam;
        // colour: dark dust body, orange where lit; large lobes + creases
        vec3 w = vec3(fbm2(p*1.3+vec3(1.0,tm,0.0)), fbm2(p*1.3+vec3(5.2,tm,1.3)), fbm2(p*1.3+vec3(9.1,tm,4.4))) - 0.5;
        float cav = smoothstep(0.30,0.70, fbm2(p*vec3(1.6,0.7,1.6)+vec3(3.0,-tm,0.0)));
        float flame = pow(1.0 - abs(2.0*fbm4(p*vec3(1.3,0.85,1.3) + w*1.8 + vec3(0.0,-tm,0.0)) - 1.0), 3.5);
        vec3 col = mix(dark, orng, clamp(0.04 + 0.70*lit*(0.4+0.8*cav) + 0.16*flame, 0.0, 1.0));
        // crisp bright ionisation front along ridges that face the light (this is the signature of the real photographs)
        float front = smoothstep(0.050,0.0,abs(erode(p,s)+0.012)) * (0.25+0.75*smoothstep(0.35,1.0,lam)) * (0.35+0.9*st);
        col += vein*front*(0.5 + 2.2*Tl);
        // dark dust creases between ridges
        float crease = smoothstep(0.42,0.08,st);
        col *= 1.0 - 0.72*crease*(1.0-0.5*lit);
        col *= (0.25 + 0.95*lam) * mix(0.55,1.15, smoothstep(0.0,4.5,p.y));
        col += vec3(1.0,0.82,0.62)*lit*smoothstep(3.6,5.3,p.y)*0.30;
        col = mix(col, vec3(0.30,0.24,0.34)*(0.5+0.6*Tl), smoothstep(0.2,-1.4,p.y)*0.75);
        col = mix(col, vec3(0.30,0.24,0.21)*(0.45+0.8*Tl), smoothstep(4.0,5.0,p.y)*smoothstep(-0.4,-1.0,p.x)*0.6);
        float knot = exp(-dot(p-vec3(0.51,5.02,0.0), p-vec3(0.51,5.02,0.0))*30.0) + exp(-dot(p-vec3(2.30,3.98,0.70), p-vec3(2.30,3.98,0.70))*18.0);
        col += vec3(1.0,0.22,0.06)*knot*1.6;
        float mist = 1.0 - smoothstep(0.0,0.30,de);
        col = mix(col, halo*0.5, mist*0.18);
        float a = 1.0 - exp(-de*stp*ext);
        acc += T*a*col; T *= 1.0-a;
      }
    }
    vec3 sp = p + vec3(0.35,-0.5,0.0)*p.y*0.15;
    float wisp = 0.3 + 1.1*smoothstep(0.35,0.75, fbm2(vec3(sp.x*2.6, sp.y*0.7 - uTime*0.02, sp.z*2.6)));
    acc += T*halo*max(exp(-max(s,0.0)*3.0) - exp(-0.58*3.0), 0.0)*wisp*stp*0.42*(0.6 + 1.2*smoothstep(1.5,4.5,p.y))*smoothstep(-1.8,2.0,p.y);
    if (T < 0.02) break;
    t += stp;
    if (t > tf) break;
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
