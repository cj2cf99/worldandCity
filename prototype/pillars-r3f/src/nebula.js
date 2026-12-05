// Eagle Nebula cavity around the pillars (the user's "final direction" frames): a glowing blue-white cavity,
// orange-yellow gas walls on the left and below, dark brown dust on top, lavender-purple clouds on the right with a teal streak.
// Three layers at different depths (back / mid / front) give parallax; each is rendered once into a texture.
import { NOISE } from './shaders.js'

const CENTER = /* glsl */`vec2 cav(vec2 uv){ return (uv - vec2(0.5,0.47))*vec2(1.5,1.0); }`

export const nebBack = /* glsl */`
precision highp float; varying vec2 vUv;
${NOISE}
${CENTER}
void main(){
  vec2 uv = vUv; vec2 c = cav(uv); float r = length(c);
  vec3 q = vec3(uv*vec2(6.0,4.0), 1.0);
  vec3 w = vec3(fbm2(q*0.5), fbm2(q*0.5+3.1), 0.0) - 0.5;
  float n = fbm(q*0.8 + 1.5*w), n2 = fbm4(q*2.4 + 2.0*w);
  vec3 col = vec3(0.004,0.006,0.016);
  col += vec3(0.30,0.42,0.72)*exp(-r*r*26.0)*(0.45+0.5*n) + vec3(0.75,0.85,1.0)*exp(-r*r*80.0)*0.28;        // blue-white cavity glow
  col += vec3(0.13,0.11,0.22)*exp(-r*r*5.0)*(0.5+0.9*n);                                          // lavender veil
  float lb = smoothstep(-0.4,0.4, -c.x*0.8 - c.y*0.9);                                            // toward left / bottom
  float wall = smoothstep(0.10,0.30, r + (n-0.5)*0.35)*lb;
  vec3 warm = mix(vec3(0.30,0.10,0.03), vec3(0.85,0.45,0.14), smoothstep(0.45,0.14,r))*(0.45+0.9*n2);
  col = mix(col, warm, wall*0.92);
  float right = smoothstep(0.0,0.4,c.x)*smoothstep(0.10,0.35,r+(n-0.5)*0.3);
  col = mix(col, vec3(0.28,0.21,0.40)*(0.4+0.9*n2), right*0.75);
  float teal = smoothstep(0.62,0.85, fbm4(vec3(uv.x*3.0+uv.y*1.5, uv.y*8.0, 4.0)))*smoothstep(0.58,0.8,uv.x)*smoothstep(0.25,0.45,uv.y)*smoothstep(0.7,0.5,uv.y);
  col += vec3(0.04,0.30,0.36)*teal;
  float top = smoothstep(0.50,0.70, uv.y + (n-0.5)*0.25);
  col = mix(col, vec3(0.05,0.03,0.025)*(0.5+n2), top*0.88);
  col *= smoothstep(1.3,0.55, length((uv-0.5)*1.6));                                             // fade to black at the outer edge
  for (int k=0;k<2;k++){                                                                          // tiny stars
    vec2 sp = uv*vec2(900.0,600.0)/(k==0?1.0:2.2) + float(k)*13.0;
    vec2 cell = floor(sp), f = fract(sp)-0.5;
    float h = fract(sin(dot(cell, vec2(12.9898,78.233)))*43758.5453);
    float st = step(k==0?0.965:0.988, h)*smoothstep(0.35,0.0,length(f-(vec2(fract(h*13.1),fract(h*7.7))-0.5)*0.6));
    col += mix(vec3(1.0,0.85,0.7), vec3(0.8,0.85,1.0), fract(h*31.0))*st*(0.3+1.2*fract(h*91.0))*(k==0?0.8:1.6);
  }
  gl_FragColor = vec4(col, 1.0);
}`

export const nebMid = /* glsl */`
precision highp float; varying vec2 vUv;
${NOISE}
${CENTER}
void main(){
  vec2 uv = vUv; vec2 c = cav(uv); float r = length(c);
  vec3 q = vec3(uv*vec2(5.0,3.4), 7.0);
  vec3 w = vec3(fbm2(q*0.6), fbm2(q*0.6+5.3), 0.0) - 0.5;
  float n = fbm(q*0.9 + 1.7*w), n2 = fbm4(q*3.0 + 2.2*w);
  float lb = smoothstep(-0.1,0.5, -c.x*0.9 - c.y*0.8);
  float d = r + (n-0.5)*0.45 + (n2-0.5)*0.12;
  float dens = smoothstep(0.17,0.27,d)*(0.35+0.65*lb);
  float rim = smoothstep(0.17,0.21,d)*(1.0-smoothstep(0.21,0.30,d));                             // walls lit from the cavity
  vec3 col = mix(vec3(0.16,0.06,0.025), vec3(0.95,0.42,0.10), lb*(0.35+0.65*n2));
  float lane = smoothstep(0.55,0.75, fbm4(q*1.8 + w*2.0));
  col *= (0.55 + 0.7*n2)*(1.0 - 0.55*lane);                                                   // billow shading and dark dust lanes
  col += vec3(1.0,0.75,0.40)*rim*1.3*lb;
  col = mix(col, vec3(0.24,0.17,0.30)*(0.6+0.6*n2), smoothstep(0.1,0.6,c.x)*0.7);
  col = mix(col, vec3(0.06,0.035,0.03), smoothstep(0.50,0.74,uv.y)*0.85);
  float edge = smoothstep(0.0,0.08,uv.x)*smoothstep(1.0,0.92,uv.x)*smoothstep(0.0,0.08,uv.y)*smoothstep(1.0,0.92,uv.y);
  gl_FragColor = vec4(col, dens*edge*0.92*(0.6+0.6*n2));
}`

export const nebFront = /* glsl */`
precision highp float; varying vec2 vUv;
${NOISE}
${CENTER}
void main(){
  vec2 uv = vUv; vec2 c = cav(uv); float r = length(c);
  vec3 q = vec3(uv*vec2(4.0,2.7), 13.0);
  float n = fbm(q + 1.2*(vec3(fbm2(q*0.7), fbm2(q*0.7+2.0), 0.0)-0.5)), n2 = fbm4(q*3.0);
  float a = smoothstep(0.34,0.62, r + (n-0.5)*0.5)*(0.35+0.65*n2);                              // dark dust framing the view
  float edge = smoothstep(0.0,0.06,uv.x)*smoothstep(1.0,0.94,uv.x)*smoothstep(0.0,0.06,uv.y)*smoothstep(1.0,0.94,uv.y);
  vec3 col = mix(vec3(0.05,0.025,0.015), vec3(0.30,0.13,0.05), smoothstep(0.0,-0.5,c.y)*n2);
  gl_FragColor = vec4(col, a*edge*0.75);
}`
