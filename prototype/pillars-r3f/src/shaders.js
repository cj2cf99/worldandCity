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
varying vec3 vW; varying vec3 vN; uniform float uInset;
void main(){ vec4 w = modelMatrix*vec4(position - normal*uInset,1.0); /* core mode: pulled inside the particle shell */ vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`
export const dustFrag = /* glsl */`
precision highp float;
uniform float uFade; uniform float uRim; uniform float uTime; uniform float uMul; uniform float uAlphaMul; uniform float uCore;
varying vec3 vW; varying vec3 vN;
${NOISE}
// Material reference: the Hubble/JWST look - dense umber dust with dark vertical rivulets, thin bright gold ridge lines,
// pale blue-grey translucent veils low on the flanks, warm glow at the tips.
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N,V),0.0,1.0);
  float t = uTime*0.03;
  float up = smoothstep(-0.8,0.8,N.y);
  // vertical fibres + large masses
  vec3 q = vW*vec3(4.5,0.40,4.5) + vec3(0.0,-t,0.0);
  vec3 w = vec3(fbm2(q*0.6+vec3(3.1,0.0,0.0)), fbm2(q*0.6+vec3(0.0,5.2,1.3)), 0.0) - 0.5;
  float fib = fbm(q + 1.6*w);
  float coarse = fbm4(vW*vec3(1.4,0.35,1.4)+vec3(5.0,0.0,0.0));
  float m = clamp(fib*0.62 + coarse*0.35 - 0.16 + (1.0-nv)*0.12, 0.0, 1.0);
  vec3 cDark=vec3(0.028,0.012,0.005), cMid=vec3(0.16,0.07,0.026), cOch=vec3(0.44,0.23,0.075), cGold=vec3(1.0,0.72,0.26);
  vec3 col = m<0.38 ? mix(cDark,cMid,smoothstep(0.08,0.38,m)) : (m<0.72 ? mix(cMid,cOch,smoothstep(0.38,0.72,m)) : mix(cOch,cGold,smoothstep(0.72,1.0,m)));
  // pale blue-grey veils, stronger low on the flanks
  float veil = smoothstep(0.48,0.76, fbm4(vW*vec3(2.6,0.30,2.6)+vec3(0.0,-t*1.5,0.0))) * smoothstep(4.4,0.6,vW.y);
  col = mix(col, vec3(0.62,0.72,0.80)*0.9, veil*0.6*smoothstep(3.0,1.0,vW.y));
  // dark brown rivulets running down, on top of everything
  float riv = 1.0 - smoothstep(0.40,0.56, fib);
  col *= 1.0 - 0.62*riv;
  // thin bright gold ridge lines where the gas is edge-lit, plus a soft outer warm glow
  float e = pow(1.0-nv, 2.2);
  float line = smoothstep(0.32,0.78, e) * (0.45 + 0.8*fbm4(vW*vec3(6.0,1.2,6.0)));
  vec3 glow = vec3(1.0,0.72,0.26)*line*2.0*uRim*(0.4+0.6*up) + vec3(0.85,0.50,0.18)*e*0.2*uRim;
  float tip = exp(-max(4.7-vW.y,0.0)*1.6);
  glow += vec3(1.0,0.80,0.40)*tip*(0.05+e)*1.0*uRim;
  col *= (0.60 + 0.60*smoothstep(-0.6,0.9, dot(N,normalize(vec3(-0.3,0.7,0.6)))))*uMul;
  col += glow*(1.0-uCore);                       // in core mode the particles draw every edge; the mesh adds no facets or lines
  float yfade = smoothstep(-0.8,2.2,vW.y);
  float a = clamp(yfade + (fbm4(vW*1.8)-0.35)*0.8, 0.0, 1.0) * 0.95;
  a *= 1.0 - 0.28*smoothstep(0.5,1.0,1.0-nv);
  if (uCore > 0.5) {
    // flat, unlit body colour (no lighting -> no rock facets), and the silhouette fades out so only particles define the outline
    // the body: noise-driven umber palette with rivulets and veils, no directional light (no facets), soft warm rim only at the silhouette
    col = m<0.38 ? mix(cDark,cMid,smoothstep(0.08,0.38,m)) : (m<0.72 ? mix(cMid,cOch,smoothstep(0.38,0.72,m)) : mix(cOch,cGold,smoothstep(0.72,1.0,m)));
    col = mix(col, vec3(0.58,0.68,0.75)*0.8, veil*0.45*smoothstep(3.2,1.0,vW.y));
    col *= 1.0 - 0.55*riv;
    col += vec3(1.0,0.70,0.30)*pow(1.0-nv,3.0)*0.55;
    a *= 1.0 - smoothstep(0.72,0.98,1.0-nv);
  }
  gl_FragColor = vec4(col, a*uAlphaMul);
}`

// ---- Backdrop nebula (teal/blue gas + pink on the right) ----
export const backVert = /* glsl */`varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`
export const backFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uTime;
${NOISE}
// Reference sky: dark navy, mottled dusty texture at many scales, cyan glow behind the pillars,
// pink-magenta filaments on the right, dark lanes, thousands of tiny coloured stars.
void main(){
  vec2 uv = vUv; vec2 p = uv*vec2(4.0,3.0);
  float t = uTime*0.003;
  float n1 = fbm(vec3(p*0.9, 1.0+t));
  float n2 = fbm(vec3(p*2.7+3.0, 2.0));
  float n3 = fbm4(vec3(p*7.0, 5.0));
  float neb = clamp(n1*0.65 + n2*0.30 + n3*0.18 - 0.22, 0.0, 1.0);
  vec3 col = mix(vec3(0.006,0.010,0.024), vec3(0.04,0.11,0.19), smoothstep(0.40,0.85,neb));
  col = mix(col, vec3(0.16,0.32,0.42), smoothstep(0.80,1.0,neb)*0.5);
  vec2 gc = (uv - vec2(0.47,0.60))*vec2(1.5,1.0);
  col += vec3(0.05,0.18,0.26)*exp(-dot(gc,gc)*7.0)*(0.4+0.9*n2);           // cyan glow behind the pillars
  float rid  = 1.0 - abs(2.0*fbm(vec3(p*1.6+vec2(2.0,1.0), 7.0))-1.0);
  float rid2 = 1.0 - abs(2.0*fbm4(vec3(p*4.5, 9.0))-1.0);
  float pinkMask = smoothstep(0.55,0.95,uv.x)*smoothstep(0.30,0.70,n1+0.2) + 0.25*smoothstep(0.5,0.0,uv.x)*smoothstep(0.55,0.8,n2);
  col += vec3(0.60,0.13,0.36)*pow(rid,5.0)*pinkMask*2.2 + vec3(0.70,0.22,0.50)*pow(rid2,8.0)*pinkMask*1.4;
  float lane = smoothstep(0.52,0.72, fbm(vec3(p*vec2(1.0,1.8)+vec2(6.0,2.0), 3.0)));
  col *= 1.0 - 0.55*lane;
  // dense tiny stars: one candidate per cell
  for (int k=0;k<2;k++){
    float sc = k==0 ? 1.0 : 2.3;
    vec2 sp = uv*vec2(520.0,390.0)/sc + float(k)*17.0;
    vec2 cell = floor(sp); vec2 f = fract(sp)-0.5;
    float h = fract(sin(dot(cell, vec2(12.9898,78.233)))*43758.5453);
    vec2 off = vec2(fract(h*13.1), fract(h*7.7))-0.5;
    float st = step(k==0 ? 0.955 : 0.985, h)*smoothstep(0.32/ (k==0?1.0:1.4), 0.0, length(f-off*0.6));
    vec3 c = h*31.0 - floor(h*31.0) < 0.33 ? vec3(1.0,0.72,0.5) : (fract(h*31.0) < 0.66 ? vec3(0.75,0.85,1.0) : vec3(1.0,0.75,0.9));
    col += c*st*(0.35+1.3*fract(h*91.0))*(k==0?1.0:1.6);
  }
  gl_FragColor = vec4(col, 1.0);
}`

// ---- Billowy base fog (blue), density by height ----
export const fogFrag = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uTime; uniform float uTop; uniform float uAmt; uniform vec3 uCol; uniform float uRimAmt;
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
  vec3 col = mix(uCol*0.55, uCol*1.35, billow);
  float rimB = clamp(d*(1.0-d)*4.0, 0.0, 1.0)*smoothstep(0.4,0.8,n);          // sunlit, ragged top of each cloud
  col += vec3(1.0,0.66,0.28)*rimB*uRimAmt;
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

// ---- Dense particle gas: sprites sampled on the pillar surface, soft round, edge particles diffuse outward and drift up ----
export const partVert = /* glsl */`
uniform float uTime; uniform float uScale; uniform float uSize; uniform float uDiffuse;
attribute float aSeed; attribute float aSize;
varying vec3 vW; varying float vEdge; varying float vLife; varying vec3 vN; varying float vSeed;
void main(){
  vec3 N = normalize(normal);
  vec3 p = position;
  vec3 V = normalize(cameraPosition - p);
  float e = pow(1.0 - abs(dot(N,V)), 2.2);
  float ph = fract(uTime*0.035 + aSeed);
  float k = e*ph*uDiffuse;
  p += N*(0.14*k) + vec3(0.0, 0.20*k, 0.0) + N*0.012*sin(uTime*0.5 + aSeed*40.0);
  vW = p; vEdge = e; vN = N; vSeed = aSeed;
  vLife = mix(1.0, smoothstep(0.0,0.12,ph)*(1.0-smoothstep(0.55,1.0,ph)), clamp(e*1.4,0.0,1.0)*step(0.0001,uDiffuse));
  vec4 mv = modelViewMatrix*vec4(p,1.0);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = max(1.0, uSize*aSize*(1.0+0.45*e)*uScale/(-mv.z));
}`
export const partFrag = /* glsl */`
precision highp float;
uniform float uTime; uniform float uAlpha; uniform float uDark; uniform vec3 uTint; uniform float uTintAmt; uniform float uEdgeOnly;
varying vec3 vW; varying float vEdge; varying float vLife; varying vec3 vN; varying float vSeed;
${NOISE}
void main(){
  vec2 c = gl_PointCoord - 0.5; float d = length(c)*2.0;
  if (d > 1.0) discard;
  float soft = exp(-d*d*3.5);                     // gaussian falloff: grains blend into a continuous medium
  float t = uTime*0.03;
  vec3 q = vW*vec3(4.5,0.40,4.5) + vec3(0.0,-t,0.0);
  vec3 w = vec3(fbm2(q*0.6+vec3(3.1,0.0,0.0)), fbm2(q*0.6+vec3(0.0,5.2,1.3)), 0.0) - 0.5;
  float fib = fbm(q + 1.6*w);
  float coarse = fbm4(vW*vec3(1.4,0.35,1.4)+vec3(5.0,0.0,0.0));
  float up = smoothstep(-0.8,0.8,vN.y);
  float m = clamp(fib*0.62 + coarse*0.35 - 0.16 + vEdge*0.22, 0.0, 1.0);
  vec3 cDark=vec3(0.028,0.012,0.005), cMid=vec3(0.16,0.07,0.026), cOch=vec3(0.44,0.23,0.075), cGold=vec3(1.0,0.72,0.26);
  vec3 col = m<0.38 ? mix(cDark,cMid,smoothstep(0.08,0.38,m)) : (m<0.72 ? mix(cMid,cOch,smoothstep(0.38,0.72,m)) : mix(cOch,cGold,smoothstep(0.72,1.0,m)));
  float veil = smoothstep(0.48,0.76, fbm4(vW*vec3(2.6,0.30,2.6)+vec3(0.0,-t*1.5,0.0))) * smoothstep(4.4,0.6,vW.y);
  col = mix(col, vec3(0.62,0.72,0.80)*0.9, veil*0.6*smoothstep(3.0,1.0,vW.y));
  float riv = 1.0 - smoothstep(0.40,0.56, fib);
  col *= 1.0 - 0.62*riv;
  // edge-lit particles glow gold; the very tips glow warm
  col *= 0.50 + 1.00*fract(vSeed*57.0);                         // fine sand: each grain a slightly different shade                         // every grain has its own brightness: reads as dense particulate
  col += mix(vec3(0.8,0.45,0.15), vec3(1.0,0.74,0.28), smoothstep(0.5,1.0,vEdge))*smoothstep(0.55,0.98,vEdge)*(0.3+0.8*coarse)*0.45*(0.4+0.6*up);
  float tip = exp(-max(4.7-vW.y,0.0)*1.6);
  col += vec3(1.0,0.78,0.36)*tip*(0.05+vEdge)*0.4;
  col *= uDark;
  col = mix(col, uTint*(0.7+0.6*coarse), uTintAmt);
  float yfade = smoothstep(-0.8,2.2,vW.y);
  float a = soft*vLife*yfade*uAlpha*mix(1.0, smoothstep(0.35,0.9,vEdge), uEdgeOnly);   // the halo only lives on the silhouette
  gl_FragColor = vec4(col, a);
}`
