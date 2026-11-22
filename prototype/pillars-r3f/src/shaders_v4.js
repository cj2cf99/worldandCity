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
  float nv = clamp(dot(N,V),0.0,1.0);
  float t = uTime*0.04;
  // flowing, domain-warped density: reads as dense nebula gas, not rock
  vec3 q = vW*vec3(2.0,0.55,2.0) + vec3(0.0,-t,0.0);
  vec3 w = vec3(fbm2(q*0.8+vec3(3.1,0.0,0.0)), fbm2(q*0.8+vec3(0.0,5.2,1.3)), fbm2(q*0.8+vec3(7.7,2.2,0.0))) - 0.5;
  float d  = fbm(q + 2.2*w);
  float d2 = fbm4(q*3.0 + 3.0*w + vec3(0.0,-t*2.0,0.0));
  float dens = smoothstep(0.22,0.82, clamp(d*0.75 + d2*0.35 - 0.1, 0.0, 1.0));   // contrast: clear thick/thin structure
  float up = smoothstep(-0.8,0.8,N.y);
  // dark umber where the gas is thick and faces us -> ochre -> pale cream where thin / grazing
  vec3 cDark=vec3(0.035,0.016,0.008), cMid=vec3(0.30,0.14,0.05), cOch=vec3(0.78,0.46,0.18), cCream=vec3(1.0,0.86,0.62);
  float s = clamp(dens*0.45 + (1.0-nv)*0.22 - 0.13, 0.0, 1.0);
  vec3 col = s<0.45 ? mix(cDark,cMid,smoothstep(0.1,0.45,s)) : (s<0.75 ? mix(cMid,cOch,smoothstep(0.45,0.75,s)) : mix(cOch,cCream,smoothstep(0.75,1.0,s)));
  // blue-white veils streaming down the flanks
  float vel = smoothstep(0.55,0.80, fbm4(vW*vec3(3.0,0.25,3.0)+vec3(0.0,-t*1.5,0.0)));
  col = mix(col, vec3(0.55,0.75,0.95)*0.9, vel*0.40);
  // broad scattered light from the cluster above and behind
  float edge = pow(1.0-nv, 1.8);
  col += mix(vec3(0.35,0.58,0.90), vec3(1.0,0.72,0.40), up)*edge*(0.4+0.8*d2)*0.8*uRim;
  // ionisation front: glow gathers at the tips
  float tip = exp(-max(4.6-vW.y,0.0)*0.7)*smoothstep(0.0,2.0,vW.y);
  col += mix(vec3(0.95,0.55,0.20), vec3(1.0,0.92,0.75), tip)*tip*(0.25+edge)*0.85*uRim;
  // soft wrap light so the form reads without hard rock-like shading
  col *= 0.55 + 0.65*smoothstep(-0.6,0.9, dot(N,normalize(vec3(-0.3,0.7,0.6))));
  float yfade = smoothstep(-0.4,2.6,vW.y);
  float a = clamp(yfade + (fbm4(vW*1.8)-0.35)*0.9, 0.0, 1.0);
  a *= mix(0.82,1.0,dens);                         // thin gas stays see-through
  a *= 1.0 - 0.38*smoothstep(0.5,1.0,1.0-nv);       // grazing edges dissolve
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
  vec2 p = vUv*vec2(5.0,2.5);
  vec3 q = vec3(p, uTime*0.01);
  vec3 w = vec3(fbm2(q*0.9), fbm2(q*0.9+4.0), 0.0) - 0.5;
  float n = fbm(q*1.2 + 1.6*w);
  float top = uTop + (n-0.5)*0.55;
  float d = smoothstep(top, top-0.45, vUv.y);       // thick at the bottom, ragged billowing top
  float billow = smoothstep(0.35,0.75,n);
  d *= 0.35 + 0.9*billow;
  d *= smoothstep(0.0,0.1,vUv.x)*smoothstep(1.0,0.9,vUv.x);
  vec3 col = mix(uCol*0.6, uCol*1.3, billow);
  gl_FragColor = vec4(col, clamp(d,0.0,1.0)*uAmt);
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
