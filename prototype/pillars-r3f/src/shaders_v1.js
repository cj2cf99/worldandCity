// Shared GLSL: gradient noise + fbm. World axes: x right, y UP, z toward the camera.
export const NOISE = /* glsl */`
uniform highp sampler3D uNoise;
float gnoise(vec3 p){ return texture(uNoise, p*0.25).r*2.0-1.0; }   // volume period = 4 units
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*gnoise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=0.5; } return s*0.5+0.5; }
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
  // long vertical streak noise (stretched along y)
  float n1 = fbm(vW*vec3(3.6,0.32,3.6));
  float n2 = fbm4(vW*9.0);
  float curv = clamp((length(dFdx(N))+length(dFdy(N)))*6.0, 0.0, 1.0);
  float f = clamp(n1 + (curv-0.5)*0.5 - 0.05, 0.0, 1.0);
  vec3 c0=vec3(0.018,0.008,0.004), c1=vec3(0.085,0.038,0.014), c2=vec3(0.17,0.08,0.03), c3=vec3(0.44,0.28,0.14);
  vec3 dust = f<0.5 ? mix(c0,c1,smoothstep(0.22,0.5,f)) : (f<0.72 ? mix(c1,c2,smoothstep(0.5,0.72,f)) : mix(c2,c3,smoothstep(0.72,0.95,f)));
  float band = smoothstep(0.42,0.60, fbm4(vW*vec3(5.0,0.22,5.0)+vec3(3.0,1.0,0.0)));
  dust = mix(dust, vec3(0.010,0.005,0.0025), band);
  // pale gas veils: vertical streaks
  float veil = smoothstep(0.62,0.80, fbm4(vW*vec3(3.6,0.22,3.6)*0.7));
  dust = mix(dust, vec3(0.34,0.37,0.36), veil);
  // key light from upper left front
  vec3 L = normalize(vec3(-0.35,0.8,0.5));
  float lam = max(dot(N,L),0.0);
  vec3 col = dust*(vec3(0.16,0.18,0.24)+vec3(0.9,0.85,0.8)*lam);
  // rim along the contour, mostly on upward faces
  float facing = pow(1.0-max(dot(N,V),0.0), 2.6);
  float up = smoothstep(-1.0,0.7, dot(N, normalize(vec3(0.0,1.0,0.25))));
  float rim = facing*up*n2*1.25;
  float r = smoothstep(0.12,0.38, rim);
  vec3 rimCol = mix(vec3(0.95,0.50,0.10), vec3(1.0,0.86,0.55), smoothstep(0.10,0.55,rim));
  float yfade = smoothstep(-2.6,0.7,vW.y);
  col = mix(col, rimCol*3.8*uRim, r) + vec3(0.55,0.72,0.86)*veil*0.22*1.3;
  float a = uFade>0.5 ? clamp(yfade/0.85 + (fbm4(vW*2.4)-0.25), 0.0, 1.0) : 1.0;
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
  col = mix(col, vec3(0.95,0.26,0.60)*0.9, pk*0.8);
  gl_FragColor = vec4(col*0.95, 1.0);
}`

// ---- Billowy base fog (blue), density by height ----
export const fogFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uTime; uniform float uTop; uniform float uAmt;
${NOISE}
void main(){
  vec2 p = vUv*vec2(6.0,3.0);
  float n = fbm(vec3(p*1.1, uTime*0.01));
  float top = uTop + (n-0.5)*0.35;
  float d = smoothstep(top, top-0.35, vUv.y);
  d *= smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.92,vUv.x);
  vec3 col = mix(vec3(0.38,0.60,0.74), vec3(0.62,0.82,0.95), n);
  gl_FragColor = vec4(col*0.9, d*uAmt);
}`
