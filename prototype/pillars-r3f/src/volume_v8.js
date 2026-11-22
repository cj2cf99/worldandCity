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
// eroded signed distance: billowy, slowly flowing surface
float erode(vec3 p, float s){
  vec3 q = p*vec3(1.8,0.8,1.8) + vec3(0.0,-uTime*0.02,0.0);
  return s + (fbm4(q)-0.5)*0.16 + (fbm2(p*6.0+vec3(0.0,-uTime*0.05,0.0))-0.5)*0.12 + (fbm2(p*14.0)-0.5)*0.05;   // light erosion: the silhouette comes from the reference frame
}
// below the pillars the gas trails off into vertical smoke
float baseFade(vec3 p){
  float smoke = smoothstep(0.35,0.72, fbm2(vec3(p.x*3.0, p.y*0.35-uTime*0.03, p.z*3.0)));
  return mix(smoke*0.6, 1.0, smoothstep(-1.3,0.3,p.y)) * smoothstep(-2.8,-1.5,p.y);   // the dense bodies reach lower now, as in the reference frame
}
float dens(vec3 p, float s){ float d = erode(p,s); return (smoothstep(0.08,-0.10,d) + 0.12*smoothstep(0.28,0.04,d)) * baseFade(p); }   // condensed core + thin misty shell
float densCheap(vec3 p){ float s = sdf(p); return smoothstep(0.1,-0.2, s + (fbm2(p*2.0)-0.5)*0.4) * smoothstep(-2.4,0.6,p.y); }
void main(){
  vec3 ro = cameraPosition, rd = normalize(vWorld - ro);
  vec3 t0 = (uMin-ro)/rd, t1 = (uMax-ro)/rd, tmn = min(t0,t1), tmx = max(t0,t1);
  float tn = max(max(max(tmn.x,tmn.y),tmn.z), 0.0), tf = min(min(tmx.x,tmx.y),tmx.z);
  if (tn >= tf) discard;
  const int N = 80; float dt = (tf-tn)/float(N);
  float t = tn + dt*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
  vec3 acc = vec3(0.0); float T = 1.0;
  // Webb (default): translucent dark red-brown gas with bright orange turbulent veins, blue haze; Hubble: dark brown, gold, cyan
  // Webb palette sampled from the reference frame (linear): dark 0.105/0.026/0.021, mid 0.243/0.087/0.061, bright 0.638/0.274/0.13, halo 0.036/0.05/0.128
  vec3 dark = mix(vec3(0.045,0.022,0.012), vec3(0.090,0.022,0.018), uWebb);
  vec3 orng = mix(vec3(0.55,0.32,0.13), vec3(0.26,0.09,0.06), uWebb);
  vec3 vein = mix(vec3(1.0,0.72,0.32), vec3(0.75,0.32,0.14), uWebb);
  vec3 halo = mix(vec3(0.20,0.62,0.80), vec3(0.10,0.16,0.42), uWebb);
  float ext = mix(22.0, 14.0, uWebb);
  float tm = uTime*0.015;
  for (int i=0; i<N; i++){
    vec3 p = ro + rd*t;
    float s = sdf(p);
    if (s < 0.5){
      float de = dens(p, s);
      if (de > 0.003){
        float sh = densCheap(p+uLight*0.16) + densCheap(p+uLight*0.42) + densCheap(p+uLight*0.85);
        float Tl = exp(-sh*3.6);                                  // stronger self-shadow: only the outer, star-facing gas is lit
        // broad form shading from the distance-field gradient: upper-left faces lit, lower-right flanks fall into dark red-brown
        const float e = 0.07;
        vec3 gN = normalize(vec3(sdf(p+vec3(e,0,0))-sdf(p-vec3(e,0,0)), sdf(p+vec3(0,e,0))-sdf(p-vec3(0,e,0)), sdf(p+vec3(0,0,e))-sdf(p-vec3(0,0,e))) + 1e-5);
        float lam = clamp(dot(gN, normalize(vec3(-0.45,0.80,0.40)))*0.6+0.4, 0.0, 1.0);
        Tl *= lam*lam;
        // turbulent, flame-like veins (domain-warped ridged noise)
        vec3 w = vec3(fbm2(p*1.3+vec3(1.0,tm,0.0)), fbm2(p*1.3+vec3(5.2,tm,1.3)), fbm2(p*1.3+vec3(9.1,tm,4.4))) - 0.5;
        float rv = 1.0 - abs(2.0*fbm4(p*vec3(3.0,2.2,3.0) + w*2.6) - 1.0);
        float veinsF = pow(rv, 6.0);
        float rvL = 1.0 - abs(2.0*fbm4(p*vec3(1.3,0.85,1.3) + w*1.8 + vec3(0.0,-tm,0.0)) - 1.0);
        float veins = max(pow(rvL, 3.5)*0.95, veinsF*0.6);                     // big flame-like swirls + fine filaments
        float cav = smoothstep(0.30,0.70, fbm2(p*vec3(1.6,0.7,1.6)+vec3(3.0,-tm,0.0)));     // large darker hollows / brighter lobes
        vec3 col = mix(dark, orng, clamp(0.05 + 0.65*Tl*cav + 0.20*veins, 0.0, 1.0));
        col += vein*veins*(0.15 + 1.4*Tl)*(0.5+0.8*cav);
        col += vec3(1.0,0.82,0.62)*Tl*smoothstep(3.6,5.3,p.y)*0.35;              // hot, sunlit tips
        col *= (0.22 + 0.95*lam) * mix(0.55, 1.15, smoothstep(0.0,4.5,p.y));   // form shading + brighter toward the lit tips
        // cooler, purple-grey smoke where the pillars trail off at the bottom
        col = mix(col, vec3(0.30,0.24,0.34)*(0.5+0.6*Tl), smoothstep(0.2,-1.4,p.y)*0.75);
        // the left head is paler, dustier (as in the Webb/Hubble frames)
        col = mix(col, vec3(0.30,0.24,0.21)*(0.45+0.8*Tl), smoothstep(4.0,5.0,p.y)*smoothstep(-0.4,-1.0,p.x)*0.6);
        // embedded hot knots (young stars warming the gas) near the tips
        float knot = exp(-dot(p-vec3(0.51,5.02,0.0), p-vec3(0.51,5.02,0.0))*30.0) + exp(-dot(p-vec3(2.30,3.98,0.70), p-vec3(2.30,3.98,0.70))*18.0);
        col += vec3(1.0,0.22,0.06)*knot*1.6;
        float mist = 1.0 - smoothstep(0.0,0.30,de);                             // thin outer gas: bluish fog on the surface
        col = mix(col, halo*0.5, mist*0.22);
        float a = 1.0 - exp(-de*dt*ext);
        acc += T*a*col; T *= 1.0-a;
      }
    }
    // blue haze hugging the gas, broken into wisps
    vec3 sp = p + vec3(0.35,-0.5,0.0)*p.y*0.15;                                   // streamers lean up-left, away from the cluster wind
    float wisp = 0.3 + 1.1*smoothstep(0.35,0.75, fbm2(vec3(sp.x*2.6, sp.y*0.7 - uTime*0.02, sp.z*2.6)));
    acc += T*halo*max(exp(-max(s,0.0)*3.0) - exp(-0.58*3.0), 0.0)*wisp*dt*0.42*(0.6 + 1.2*smoothstep(1.5,4.5,p.y))*smoothstep(-1.8,2.0,p.y);   // zero where the distance field saturates (no box-shaped haze)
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
