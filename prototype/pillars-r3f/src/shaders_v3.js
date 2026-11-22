// Shared GLSL: gradient noise + fbm. World axes: x right, y UP, z toward the camera.
export const NOISE = /* glsl */`
uniform highp sampler3D uNoise;
float gnoise(vec3 p){ return textureLod(uNoise, p*0.25, 0.0).r*2.0-1.0; }   // explicit LOD: no implicit derivatives, so the compiler does not have to unroll every loop   // volume period = 4 units
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*gnoise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=0.5; } return s*0.5+0.5; }
float fbm2(vec3 p){ return (gnoise(p)*0.6+gnoise(p*2.1+vec3(3.3,1.1,7.7))*0.4)*0.5+0.5; }
float fbm4(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*gnoise(p); p=p*2.03+vec3(5.3,1.7,8.2); a*=0.5; } return s*0.5+0.5; }
`

// ---- Pillars / ridge: dark dust, long vertical bands, rim light along the contour, pale gas veils, base fade ----
export const dustVert = /* glsl */`
varying vec3 vW; varying vec3 vN;
void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`
export const dustFrag = /* glsl */`
precision highp float;
uniform float uFade; uniform float uRim; uniform float uTime;
varying vec3 vW; varying vec3 vN;
${NOISE}
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  { // micro relief: perturb the normal with the gradient of a stretched noise (kills the plastic look)
    vec3 q = vW*vec3(7.0,1.6,7.0); float e = 0.06;
    float h0 = fbm2(q), hx = fbm2(q+vec3(e,0,0)), hy = fbm2(q+vec3(0,e,0)), hz = fbm2(q+vec3(0,0,e));
    vec3 g = vec3(hx-h0, hy-h0, hz-h0)/e;
    N = normalize(N - 0.22*(g - dot(g,N)*N));
  }
  // long vertical streak noise (stretched along y)
  float n1 = fbm(vW*vec3(3.6,0.32,3.6));
  float n2 = fbm4(vW*9.0);
  float curv = clamp((length(dFdx(N))+length(dFdy(N)))*6.0, 0.0, 1.0);
  bool terr = uFade < 0.5;                       // the foreground terrain: dark dust, no gold speckle
  float f = clamp(n1 + (curv-0.5)*0.5 - 0.05, 0.0, 1.0);
  if (terr) f *= 0.62;
  vec3 c0=vec3(0.018,0.008,0.004), c1=vec3(0.085,0.038,0.014), c2=vec3(0.17,0.08,0.03), c3=vec3(0.44,0.28,0.14);
  vec3 dust = f<0.5 ? mix(c0,c1,smoothstep(0.22,0.5,f)) : (f<0.72 ? mix(c1,c2,smoothstep(0.5,0.72,f)) : mix(c2,c3,smoothstep(0.72,0.95,f)));
  float band = smoothstep(0.42,0.60, fbm4(vW*vec3(5.0,0.22,5.0)+vec3(3.0,1.0,0.0)));
  dust = mix(dust, vec3(0.010,0.005,0.0025), band);
  // pale gas veils: vertical streaks
  float veil = terr ? 0.0 : smoothstep(0.62,0.80, fbm4(vW*vec3(3.6,0.22,3.6)*0.7));
  dust = mix(dust, vec3(0.34,0.37,0.36), veil);
  // key light from upper left front
  vec3 L = normalize(vec3(-0.35,0.8,0.5));
  float lam = max(dot(N,L),0.0);
  vec3 col = dust*(vec3(0.16,0.18,0.24)+vec3(0.9,0.85,0.8)*lam);
  // rim along the contour, mostly on upward faces
  float facing = pow(1.0-max(dot(N,V),0.0), 2.6);
  float up = smoothstep(-1.0,0.7, dot(N, normalize(vec3(0.0,1.0,0.25))));
  float rim = facing*up*n2*1.25;
  float r = smoothstep(0.10,0.34, rim);
  vec3 rimCol = mix(vec3(0.95,0.50,0.10), vec3(1.0,0.86,0.55), smoothstep(0.10,0.55,rim));
  float nv = max(dot(N,V),0.0);
  float edgeAmt = pow(1.0-nv, 1.7);
  // scattered light: thin / grazing dust glows pale blue-cream (light comes from the cluster above and behind), thick core stays dark
  vec3 scat = mix(vec3(0.40,0.62,0.85), vec3(1.0,0.78,0.48), smoothstep(0.1,0.9, up));
  col += scat*edgeAmt*(0.25+0.75*up)*(0.35+0.9*n2)*1.15*uRim*(terr?0.0:1.0);
  // glow gathers toward the tips (ionisation front) and fades down the pillar
  float tip = exp(-max(4.6-vW.y,0.0)*0.75)*smoothstep(0.0,2.0,vW.y);
  col += mix(vec3(0.9,0.55,0.2), vec3(1.0,0.9,0.7), tip)*tip*edgeAmt*1.6*uRim;
  if (terr) col += vec3(0.05,0.08,0.13)*(0.35+up)*smoothstep(-0.2,0.8,N.y);   // faint cool fill so the dark masses keep their shape
  if (terr) col += mix(vec3(0.9,0.5,0.16), vec3(1.0,0.85,0.6), curv) * smoothstep(0.30,0.85,curv) * (0.25+0.75*up) * 1.1;   // glowing crest lines
  if (terr) col = mix(col, vec3(0.20,0.34,0.46), smoothstep(58.0,72.0,distance(cameraPosition,vW))*0.6);   // aerial perspective by distance from the camera: near ridges stay dark, far ones melt into the mist (works from any side)   // glow on the shoulders of the ridges
  float yfade = smoothstep(-2.6,0.7,vW.y);
  col = mix(col, rimCol*3.8*uRim, r) + vec3(0.55,0.72,0.86)*veil*0.22*1.3;
  float a = terr ? 1.0-smoothstep(14.0,14.9,length(vW.xz)) : uFade>0.5 ? clamp(yfade/0.85 + (fbm4(vW*2.4)-0.25), 0.0, 1.0) : 1.0;
  if (uFade>0.5) a *= 1.0 - 0.45*smoothstep(0.55,1.0,1.0-nv)*(0.5+n2);   // grazing edges dissolve: gas, not a rock silhouette
  gl_FragColor = vec4(col, a);
}`

// ---- Backdrop nebula (teal/blue gas + pink on the right) ----
export const backVert = /* glsl */`varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`
export const backFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uTime;
${NOISE}
void main(){
  vec2 p = vUv*vec2(4.0,3.0);
  vec3 q = vec3(p*0.8, uTime*0.004);
  float w = fbm4(q*1.3)-0.5;
  float g = fbm(vec3(p*0.9+w*0.5, 1.7));
  g = clamp((g-0.30)/0.40,0.0,1.0);
  vec3 c0=vec3(0.012,0.030,0.075), c1=vec3(0.040,0.14,0.30), c2=vec3(0.10,0.34,0.52), c3=vec3(0.22,0.48,0.60);
  vec3 col = g<0.5? mix(c0,c1,g*2.0/ (1.0)) : mix(c1,c2,(g-0.5)*2.0); col = mix(col,c3,smoothstep(0.85,1.0,g));
  float pk = smoothstep(0.44,0.70, fbm(vec3(p*1.1+vec2(5.0,3.0)+w, 4.0))) * smoothstep(0.45,1.0,vUv.x);
  float rid = 1.0-abs(2.0*fbm4(vec3(p*2.6+w*1.5, 9.0))-1.0);
  pk *= 0.55+0.9*pow(rid,2.0);
  col = mix(col, vec3(0.95,0.26,0.60)*0.95, clamp(pk*0.9,0.0,1.0));
  // second, finer layer of glowing filaments (domain-warped ridged noise)
  vec3 wq = vec3(p*3.2 + w*2.5, 3.0);
  float f2 = 1.0-abs(2.0*fbm4(wq + 0.6*vec3(fbm2(wq*1.7),fbm2(wq*1.7+4.0),0.0))-1.0);
  col += mix(vec3(0.20,0.55,0.85), vec3(0.95,0.35,0.70), smoothstep(0.35,0.9,vUv.x))*pow(f2,5.0)*0.24;
  // dark dust lanes
  float lane = smoothstep(0.55,0.75, fbm(vec3(p*vec2(0.7,1.6)+vec2(2.0,7.0), 6.0)));
  col *= 1.0-0.6*lane;
  gl_FragColor = vec4(col*0.72, 1.0);
}`

// ---- Billowy base fog (blue), density by height ----
export const fogFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uTime; uniform float uTop; uniform float uAmt; uniform vec3 uCol;
${NOISE}
void main(){
  vec2 p = vUv*vec2(6.0,3.0);
  float n = fbm(vec3(p*1.1, uTime*0.01));
  float top = uTop + (n-0.5)*0.35;
  float d = smoothstep(top, top-0.35, vUv.y);
  d *= smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.92,vUv.x);
  vec3 col = mix(uCol*0.8, uCol*1.25, n);
  gl_FragColor = vec4(col*0.9, d*uAmt);
}`

// ---- Dark dust sheets: long thin streaks (alpha from stretched noise), no glow ----
export const sheetFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uSeed; uniform float uStrength; uniform float uMode;
${NOISE}
void main(){
  vec2 c = vUv-0.5;
  float wob = (fbm2(vec3(vUv*vec2(1.0,2.0), uSeed))-0.5)*0.03;
  float streak = mix(fbm2(vec3((c.x+wob)*90.0, c.y*1.3, uSeed*3.0)), fbm2(vec3((c.x+wob)*22.0, c.y*1.0, uSeed*5.0)), 0.55);  // fine and coarse hairs: varied widths
  float gate = fbm2(vec3(vUv*vec2(2.2,2.2), uSeed*7.0));
  gate = smoothstep(0.42,0.62,gate);
  float ex = smoothstep(0.5,0.36,abs(c.x));
  float region = uMode<0.5 ? ex*smoothstep(0.30,-0.10,c.y)                       // bottom band
               : (uMode<1.5 ? ex*smoothstep(0.5,0.22,abs(c.y))                    // ragged veil
               : smoothstep(0.46,0.12,length(c)));                                // radial wisp
  float v = streak + (gate*region-0.8)*0.45;
  float a = (uMode>1.5 ? smoothstep(0.38,0.64,v) : smoothstep(0.47,0.57,v))*uStrength;   // wisps are softer smoke, not hatching
  gl_FragColor = vec4(vec3(0.05,0.026,0.013), a);
}`
