// The burin: every surface in the scene is drawn by these functions.
// Lines live in the coordinates of the thing they describe, so they travel with it. Only the number of
// lines changes with distance, by whole octaves, with every second line thinning away to nothing.
const BURIN = /* glsl */ `
precision highp float;
uniform float uTime, uDpr, uCut, uMoonUp, uNight, uDusk;
uniform vec3 uPaper, uInk, uLight, uHi, uGold;
uniform vec3 uKey; // direction to the sun or the moon
uniform vec3 uSunDir, uMoonDir;
uniform vec2 uRes;
uniform sampler2D uNoise;

float n1(vec2 p){ return texture2D(uNoise, p / 256.).r; }
float fbm(vec2 p){ return n1(p)*.55 + n1(p*2.13+17.)*.28 + n1(p*4.31+51.)*.17; }
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }

// shadows of the clouds, drifting over the water and the town
float cloudShade(vec2 p){ return smoothstep(.50,.63, fbm(p*vec2(.013,.010) + vec2(uTime*.05, uTime*.012) + 11.))*(1.-uNight*.8); }
float stroke(float d, float w, float px){ return clamp((w*.5 - d)/px + .5, 0., 1.) * smoothstep(0., .8, w/px); }

// u: coordinate across the lines, fw: how much u changes over one pixel, along: coordinate along them
float rule(float u, float fw, float along, float tone, float gap){
  if (tone <= .012) { return 0.; }
  float l = log2(max(gap*uDpr*fw, 1e-6));
  float o = floor(l), k = smoothstep(.12, .95, l - o);
  float p = exp2(o);
  float px = max(fw/p, 1e-4);
  float x = u/p;
  float e = 2.*floor(x*.5 + .5);
  float od = 2.*floor(x*.5) + 1.;
  // the hand: each line has its own weight, and it swells and thins as the burin is pushed
  float swE = .8 + .4*n1(vec2(along*1.3, e*7.7));
  float swO = .8 + .4*n1(vec2(along*1.3, od*7.7));
  float w = tone;
  float a = stroke(abs(x-e), w*(1.+k)*swE, px);
  float b = stroke(abs(x-od), w*(1.-k)*swO, px);
  return max(a, b);
}
float cutIn(){
  vec2 q = gl_FragCoord.xy/uRes;
  return smoothstep(0., .35, uCut*1.75 - distance(q, vec2(.55,.45)) - n1(gl_FragCoord.xy*.11)*.18);
}
vec3 print(float ink, vec3 wash, float hi){
  float c = cutIn();
  vec3 paper = uPaper * mix(vec3(1.), wash, c);
  float g = n1(gl_FragCoord.xy/uDpr*.9)*.5 + n1(gl_FragCoord.xy/uDpr*.23+9.)*.5;
  paper *= .972 + .05*g;
  vec3 col = mix(paper, uInk, clamp(ink*c, 0., 1.)*(.93 + .07*g));
  return mix(col, uHi, clamp(hi*c, 0., 1.));
}
void put(vec3 c){ gl_FragColor = vec4(c, 1.); }
`;

export const skyVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`;

export const seaVert = /* glsl */ `
varying vec3 vW;
void main(){ vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`;

// the drawn edges of the buildings
export const edgeVert = /* glsl */ `
void main(){ gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position.z -= .000008*gl_Position.w; }`;
export const edgeFrag = BURIN + /* glsl */ `
void main(){ if (cutIn() < .5) { discard; } gl_FragColor = vec4(uInk, .8); }`;

// a lamp at the stern of every vessel afloat
export const lanternVert = /* glsl */ `
attribute float aP; varying float vP; uniform float uDpr;
void main(){ vP = aP; vec4 v = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*v; gl_PointSize = uDpr*clamp(5200./-v.z, 9., 34.); }`;
export const lanternFrag = BURIN + /* glsl */ `
varying float vP;
void main(){
  vec2 q = (gl_PointCoord-.5)*2.; float r = length(q);
  float flicker = .86+.14*sin(uTime*5.+vP*50.)*sin(uTime*2.3+vP*9.);
  float core = smoothstep(.24,.15,r); float a = atan(q.y,q.x);
  float ray = step(.32,r)*smoothstep(1.,.3,r)*smoothstep(.55,.9,cos(a*8.));
  float k = max(core,ray*.6)*flicker*smoothstep(.15,.7,uNight)*cutIn();
  if (k < .03) { discard; }
  gl_FragColor = vec4(uGold*1.12, k);
}`;

export const flagVert = /* glsl */ `
varying vec2 vUv; uniform float uTime, uSeed;
void main(){
  vUv = uv; vec3 p = position; float k = uv.x;
  p.z += sin(k*5.-uTime*3.2+uSeed)*.16*k; p.y += sin(k*4.-uTime*2.6+uSeed)*.07*k-k*k*.10; p.x *= .97;
  gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.);
}`;
export const flagFrag = BURIN + /* glsl */ `
varying vec2 vUv; uniform vec3 uA, uB; uniform float uSeed, uPat;
void main(){
  float m = uPat < .5 ? step(.5,vUv.x) : uPat < 1.5 ? step(.28,abs(vUv.y-.5)) : step(.16,max(abs(vUv.x-.5)*.9,abs(vUv.y-.5))*.72);
  vec3 w = mix(uA,uB,m); float sh = sin(vUv.x*5.-uTime*3.2+uSeed+.8);
  float u = vUv.x+vUv.y*.25; float fw = length(vec2(dFdx(u),dFdy(u)));
  float ink = rule(u,fw,vUv.y*6.,clamp(.16+.22*sh+(1.-dot(w,vec3(.33)))*.2,0.,.7),1.8);
  vec2 e = min(vUv,1.-vUv); ink = max(ink,1.-smoothstep(.012,.026,min(e.x*1.4,e.y)));
  put(mix(print(ink,w,0.), mix(w*vec3(.60,.68,.90),uInk,ink*.9), uNight*cutIn()));
}`;

export const skyFrag = BURIN + /* glsl */ `
varying vec3 vDir;
uniform float uPhase, uMoonSize, uSquall, uSunShow;
void main(){
  vec3 d = normalize(vDir);
  float e = asin(clamp(d.y,-1.,1.)), az = atan(d.x, -d.z);
  float drift = uTime*.0011;
  // clouds are left as bare paper with their undersides ruled
  vec2 cp = vec2(az*13. - drift*13., e*46.);
  float band = smoothstep(.012,.06,e)*(1.-smoothstep(.2,.36,e));
  float cl = fbm(cp + 3.) + .16*(n1(cp*3.7)-.5);
  float mass = smoothstep(.53,.60, cl*band + (1.-band)*.2);
  float under = smoothstep(.50,.72, fbm(cp + vec2(.25,1.15) + 3.));
  float up = clamp(e/.33, 0., 1.);
  float tone = mix(.05,.40, pow(up,.8)) + uDusk*.12*up + (fbm(vec2(az*3.,e*9.)+40.)-.5)*.16;
  tone = mix(tone, .10*(1.-under)+.24*under*band, mass);
  tone += uNight*(.16 + .12*up)*(1.-mass*.75);

  float sd = acos(clamp(dot(d,uSunDir),-1.,1.));
  float md = acos(clamp(dot(d,uMoonDir),-1.,1.));
  float sunHalo = uSunShow*exp(-sd*sd/.012), moonHalo = uMoonUp*exp(-md*md/.010);
  tone *= 1. - .8*max(sunHalo, moonHalo);

  float fe = length(vec2(dFdx(e),dFdy(e)));
  float wob = (n1(vec2(az*14., e*30.))-.5)*.0016 + mass*(n1(cp*2.)-.5)*.006;
  float ink = rule(e+wob, fe, az*60., tone, 3.1);
  float dk = max(tone-.40,0.);
  ink = max(ink, rule(e*.86+az*.5+wob, fe, az*60., dk*1.1, 3.4));

  // rain far out: strokes falling from a cloud
  float sq = az - (.02 + .20*sin(uTime*.006+1.4));
  float col = exp(-sq*sq/.0028)*uSquall*smoothstep(.13,.05,e)*.8;
  float su = az*1. + e*.42; float fs = length(vec2(dFdx(su),dFdy(su)));
  float rainS = rule(su, fs, e*90.+uTime*2.2, col*(.30+.25*n1(vec2(su*160.,e*40.+uTime*1.5))), 3.6);
  ink = max(ink*(1.-col*.5), rainS);

  float hi = 0.;
  vec3 wash = mix(vec3(.90,.95,.97), vec3(1.,.985,.95), smoothstep(.22,.0,e));
  wash = mix(wash, mix(vec3(.94,.86,.86), vec3(1.,.80,.60), smoothstep(.2,.0,e)), uDusk*.85);
  wash = mix(wash, vec3(1.,1.,1.), mass*.6);
  wash = mix(wash, vec3(.92,.95,1.06)*mix(1.,1.25,smoothstep(.2,0.,e)), uNight);

  // the sun: an ochre disc, ruled rings, long rays
  float R = .036; float fsd = length(vec2(dFdx(sd),dFdy(sd)));
  float sx = dot(normalize(cross(uSunDir,vec3(0.,1.,0.))), d), sy = d.y-uSunDir.y;
  float ang = atan(sy,sx);
  float ray = step(R*1.18, sd)*uSunShow*smoothstep(R*4.6*(.72+.5*h1(floor(ang*11.46+.5))), R*1.2, sd);
  float rayd = abs(fract(ang*11.46+.5)-.5)/11.46*sd;
  ink = max(ink, clamp((.00045 - rayd)/fsd+.5,0.,1.)*ray*.75);
  float disc = uSunShow*clamp((R-sd)/fsd+.5,0.,1.);
  float rim = uSunShow*clamp((.0007-abs(sd-R))/fsd+.5,0.,1.);
  ink = mix(ink, rule(sd, fsd, ang*9., .16+.30*smoothstep(.0,R,length(vec2(sx,sy)-vec2(-.012,.014))), 2.8), disc);
  wash = mix(wash, uGold/uPaper, disc);
  ink = max(ink, rim*.9);

  // stars, then the moon in its real phase
  if (uNight > .02) {
    vec2 sg = vec2(az*46., e*46.); vec2 id = floor(sg); vec2 f = fract(sg) - .5 - (vec2(h2(id),h2(id+9.))-.5)*.7;
    float r = h2(id+31.); float s = step(.72, r);
    float mag = fract(r*37.); float px = fe*46.;
    float tw = .75+.25*sin(uTime*(.6+mag)+r*90.);
    float rad = (.7+1.1*mag*mag)*uDpr*px*.62;
    float st = clamp((rad-length(f))/px+.5,0.,1.);
    float arm = step(.86,mag)*max(clamp((.35*uDpr*px-abs(f.x))/px+.5,0.,1.)*step(abs(f.y),4.*uDpr*px), clamp((.35*uDpr*px-abs(f.y))/px+.5,0.,1.)*step(abs(f.x),4.*uDpr*px));
    hi = max(st, arm*.8)*s*tw*(1.-mass)*uNight*smoothstep(.02,.08,e)*step(uMoonSize*1.5, md+(1.-uMoonUp)*9.);
  }
  float mR = uMoonSize; float fm = length(vec2(dFdx(md),dFdy(md)));
  vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))); vec3 my = cross(mx, uMoonDir);
  vec2 mp = vec2(dot(d,mx),dot(d,my))/mR;
  float mdisc = uMoonUp*clamp((mR-md)/fm+.5,0.,1.);
  if (mdisc > 0.) {
    float mz = sqrt(max(0.,1.-dot(mp,mp)));
    float a = uPhase*6.28318;
    float lit = smoothstep(-.03,.10, dot(vec3(mp,mz), vec3(sin(a),0.,-cos(a))));
    float sea = smoothstep(.46,.62, fbm(mp*2.3+20.));
    float mt = .07 + .30*sea + .16*(1.-mz);
    float mu = mp.y + .18*mp.x*mp.x; float fmu = length(vec2(dFdx(mu),dFdy(mu)));
    float mi = rule(mu, fmu, mp.x*5., mt, 2.4);
    ink = mix(ink, mi*.62*lit, mdisc);
    hi = mix(hi, lit*(1.-mi*.72)*uNight + (1.-lit)*.05, mdisc);
  }
  float ring = uMoonUp*uNight*moonHalo;
  hi = max(hi, rule(md, fm, az*50., ring*.16, 4.2)*step(mR*1.12,md)*.5);
  put(print(ink, wash, hi));
}`;

export const seaFrag = BURIN + /* glsl */ `
varying vec3 vW;
uniform vec3 uEye; uniform vec4 uHull; uniform vec3 uHullD;
void main(){
  vec2 p = vW.xz; float dist = length(uEye - vW);
  vec3 rd = normalize(vW-uEye); float az = atan(rd.x,-rd.z);
  float fz = length(vec2(dFdx(p.y),dFdy(p.y)));
  float near = 1./(1.+fz*.55);
  float t = uTime;
  float swell = n1(vec2(p.x*.010+t*.05, p.y*.045+t*.09))-.5;
  float chop  = n1(vec2(p.x*.055-t*.10, p.y*.21+t*.24))-.5;
  float slick = fbm(vec2(p.x*.0045+t*.012, p.y*.017)+70.);
  float z = p.y + (swell*2.6 + chop*1.3*near) + (n1(p*vec2(.02,.1))-.5)*1.2;
  float far = smoothstep(300.,1500.,dist);
  float tone = mix(.30,.20,far) + swell*.42*mix(1.,.35,far) + chop*.34*near;
  tone = mix(tone, .035, smoothstep(.52,.66,slick)*(1.-uNight*.5));
  tone += uNight*.26;
  // shallows by the shore stay pale
  tone *= mix(.55,1., smoothstep(-214.,-262.,p.y));
  float gA = az - atan(uSunDir.x,-uSunDir.z), gM = az - atan(uMoonDir.x,-uMoonDir.z);
  float day = (1.-uNight)*step(.0,uSunDir.y);
  float gl = day*exp(-gA*gA/.0052) ; float gm = uMoonUp*uNight*exp(-gM*gM/(.0016+.0025*(1.-far)));
  float spark = n1(vec2(p.x*.05/(1.+far*3.)+t*.13, p.y*.16/(1.+far*4.)+t*.35));
  tone += cloudShade(p)*.14*(1.-far*.5);
  tone *= 1.-gl*.95;
  // water gathers round the hull the visitor has sailed to
  float foam = 0.;
  if (uHullD.z > .01) {
    vec2 q = p-uHull.xy; q = vec2(q.x*uHull.z-q.y*uHull.w, q.x*uHull.w+q.y*uHull.z)/uHullD.xy;
    float e = length(q) + (n1(p*.9+t*.4)-.5)*.10;
    foam = uHullD.z*smoothstep(1.42,1.02,e);
    float rip = uHullD.z*smoothstep(2.3,1.3,e)*smoothstep(.0,.9,sin(e*24.-t*1.6));
    tone = mix(tone, .50, foam*.7); tone *= 1.-rip*.75;
  }
  float along = p.x*.12;
  float ink = rule(z, fz, along, clamp(tone,0.,.62), 3.3);
  float hi = rule(z, fz, along, gm*smoothstep(.36,.72,spark)*.95, 3.3) + uNight*.35*rule(z,fz,along,max(0.,swell-.17)*.8*uMoonUp,3.3);
  vec3 wash = mix(vec3(.80,.90,.91), vec3(.93,.96,.94), max(smoothstep(.5,.66,slick), far*.6));
  wash = mix(wash, vec3(1.,.985,.93), gl*.8);
  wash = mix(wash, vec3(.96,.80,.70), uDusk*.6); wash = mix(wash, vec3(1.,.72,.42), uDusk*gl);
  wash = mix(wash, vec3(.80,.90,1.05), uNight);
  put(print(ink, wash, hi));
}`;

// solids: ships, buildings, land, islands
export const solidVert = /* glsl */ `
attribute vec3 aWash; attribute float aTone; attribute float aPart;
varying vec3 vP, vN, vW, vWash; varying float vTone, vPart, vHot; 
#ifdef SHIP
attribute vec4 iA; // bob phase, scale, wreck, vessel number
uniform float uTime, uHot, uHotAmt, uHide;
#endif
#ifdef TOWN
attribute vec4 aWin; attribute vec3 aLocal; varying vec4 vWin;
#endif
uniform vec3 uKey; 
void main(){
  vec3 p = position; vec3 n = normal; vPart = aPart; vTone = aTone; vWash = aWash; vHot = 0.;
#ifdef SHIP
  float wreck = iA.z;
  if (wreck > .5 && aPart > .5 && aPart < 1.5) { p = vec3(0.,-60.,0.); }
  if (wreck > .5 && aPart > 1.5) { p.y *= .62; }
  if (abs(iA.w - uHide) < .5) { p = vec3(0.,-9999.,0.); }
  vHot = abs(iA.w - uHot) < .5 ? uHotAmt : 0.;
  float live = 1. - wreck*.85;
  float roll = sin(uTime*.62 + iA.x*6.28)*.035*live + .02*sin(uTime*.27+iA.x*20.)*live;
  float pit = sin(uTime*.5 + iA.x*11.)*.016*live;
  if (aPart > .5 && aPart < 1.5) { p.z += sin(uTime*1.1 + p.y*.25 + iA.x*30.)*.12; }
  mat3 rx = mat3(1.,0.,0., 0.,cos(roll),sin(roll), 0.,-sin(roll),cos(roll));
  mat3 rz = mat3(cos(pit),sin(pit),0., -sin(pit),cos(pit),0., 0.,0.,1.);
  vP = p; p = rx*(rz*p); n = rx*(rz*n);
  p.y += sin(uTime*.55 + iA.x*6.28)*.32*live;
  vec4 w = modelMatrix * instanceMatrix * vec4(p,1.);
  vN = normalize(mat3(modelMatrix)*mat3(instanceMatrix)*n);
#else
  vP = p;
  vec4 w = modelMatrix * vec4(p,1.);
  vN = normalize(mat3(modelMatrix)*n);
#endif
#ifdef TOWN
  vWin = aWin; vP = aLocal;
#ifdef SHADOW
  vec3 L = normalize(vec3(uKey.x*1.2, max(uKey.y,.42), uKey.z*.7));
  float hgt = max(w.y-2.05, 0.); w.xyz -= L/L.y*hgt; w.y = 2.06;
#endif
#endif
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const solidFrag = BURIN + /* glsl */ `
varying vec3 vP, vN, vW, vWash; varying float vTone, vPart, vHot;
uniform vec3 uEye, uLit[7]; uniform float uHatch, uFade;
#ifdef TOWN
varying vec4 vWin;
#endif
float wsum(vec3 v){ return length(v); }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uEye - vW); float dist = length(uEye-vW);
  if (dot(N,V) < 0.) { N = -N; }
  float ndl = dot(N, uKey);
  vec3 dx = dFdx(vP), dy = dFdy(vP); vec3 fw = sqrt(dx*dx+dy*dy);
  float lum; vec3 wash = vWash; float hi = 0.; float ink = 0.; float extra = 0.; float lamp = 0., pane = 0.;
#ifdef SHADOW
  float shd = .52; float a = vW.x*.7+vW.z*.7; float fa = length(vec2(dFdx(a),dFdy(a)));
  ink = rule(a, fa, vW.x-vW.z, shd, 2.9); put(print(ink, vec3(.88,.86,.74), 0.)); return;
#endif
  float amb = .46 + .16*N.y;
  lum = vTone*(amb + .72*max(ndl,0.));
#ifdef SHIP
  float back = max(-ndl,0.);
  if (vPart < .5) { lum -= .30*smoothstep(1.3,.1,vW.y); }
  if (vPart > .5 && vPart < 1.5) { lum = vTone*(.62 + .5*max(ndl,0.) + .22*back); }   // light through canvas
  float nv = dot(N,V);
  extra = smoothstep(.34,.05,nv)*.55;
  if (vPart < .5) { extra += smoothstep(1.6,-.4,vP.y)*.35; }
#endif
#ifdef LAND
  float blot = fbm(vW.xz*.08);
  lum = vTone*(.62+.5*max(ndl,0.)) + (blot-.5)*.5;
#endif
  float tone = clamp(1.-lum, 0., 1.) + extra;
#ifndef ISLE
  tone += cloudShade(vW.xz)*.20;
#endif
  float spill = 0.;
  float aer = exp(-dist/AER);
  tone *= mix(.42, 1., aer);
#ifdef TOWN
  if (vWin.w > .5) {
    vec2 g = vWin.xy; vec2 f = fract(g); vec2 id = floor(g);
    float n = id.x + id.y*floor(vWin.w);
    vec2 fg = vec2(length(vec2(dFdx(g.x),dFdy(g.x))), length(vec2(dFdx(g.y),dFdy(g.y))));
    vec2 q = smoothstep(vec2(.31,.25)-fg*.5, vec2(.31,.25)+fg*.5, f)*(1.-smoothstep(vec2(.69,.78)-fg*.5, vec2(.69,.78)+fg*.5, f));
    float isWin = q.x*q.y*step(n+.5, abs(vWin.z))*step(0.,g.y)*step(0.,g.x);
    float on = vWin.z < 0. ? 1. : step(.45, h2(id+floor(vP.zz*0.)+vWin.z*3.1+vPart));
    float bar = max(smoothstep(.030+fg.x*.5,.030-fg.x*.5,abs(f.x-.5))*step(fg.x*9.,1.), smoothstep(.022+fg.y*.5,.022-fg.y*.5,abs(f.y-.56))*step(fg.y*12.,1.));
    pane = isWin*(1.-bar*.75);
    lamp = isWin*on*(1.-bar*.8)*smoothstep(.25,.8,uNight)*(.80+.28*h2(id*1.7+vPart));
    tone = mix(tone, .86, isWin*.85);
    float has = step(n+.5, abs(vWin.z))*step(0.,g.y)*step(0.,g.x)*step(.5,vWin.w);
    float sh = has*step(fg.x*14.,1.)*smoothstep(.13,.115,abs(abs(f.x-.5)-.265)*1.9)*smoothstep(.275,.265,abs(f.y-.515));
    tone = mix(tone, .52, sh); wash = mix(wash, vec3(.60,.72,.60), sh);
    float sill = has*step(fg.y*16.,1.)*smoothstep(.30,.29,abs(f.x-.5))*smoothstep(.018+fg.y*.5,.018-fg.y*.5,abs(f.y-.215));
    tone = mix(tone, 1., sill); extra = sill;
    spill = has*on*(1.-isWin)*smoothstep(.62,.18,length((f-vec2(.5,.48))*vec2(1.05,.9)))*smoothstep(.25,.8,uNight);
  }
#endif
  tone += uNight*.30*(1.-max(ndl,0.)*.8);
  tone = clamp(tone, 0., 1.);

  // choose the direction of the cut from the shape, the way an engraver would
  vec3 A = abs(N); float u, fu, v, fv, al; vec3 q = vP; 
  #ifdef ISLE
  #define SLOPE 0.
#else
  #define SLOPE 1.
#endif
  float w1 = (n1(vP.xz*1.7+vP.y)-.5); float wl = (n1(vW.xz*.16)-.5);
#ifdef LAND
  float g0 = SLOPE > .5 ? vW.z*.7 + vW.y*1.6 : vW.x*.42 + vW.y; u = g0 + wl*1.6*SLOPE; fu = length(vec2(dFdx(g0),dFdy(g0))); v = vW.x*.5+vW.z*.6; fv = length(vec2(dFdx(v),dFdy(v))); al = vW.x*.4;
#else
  if (A.y > .8) { u = q.x*.6+q.z; v = q.x-q.z*.6; al = q.x-q.z; fu = length(vec2(fw.x*.6,fw.z)); fv = length(vec2(fw.x,fw.z*.6)); }
#ifdef TOWN
  else if (vWin.w < -.5) { u = vP.x; fu = fw.x; v = vP.y; fv = fw.y; al = vP.y; }
#endif
  else { u = q.y + .10*w1; fu = fw.y; v = (A.x > A.z ? q.z : q.x) + q.y*.55; fv = length(vec2(A.x > A.z ? fw.z : fw.x, fw.y*.55)); al = q.x+q.z; }
#endif
#ifdef POLE
  // a spar is ruled along its length
  if (abs(q.y-10.7) < .09 && abs(q.x) > .09) { u = q.y; fu = fw.y; v = q.z; fv = fw.z; al = q.x; } else { u = q.x; fu = fw.x; v = q.z; fv = fw.z; al = q.y*.3; }
#endif
  float gap = 2.9;
  float t1 = min(tone*.92, .56), t2 = clamp((tone-.46)*1.15, 0., .55), t3 = clamp((tone-.80)*1.6, 0., .5);
  float a1 = rule(u, max(fu,1e-5), al*2., t1, gap);
  float a2 = rule(v, max(fv,1e-5), u*2., t2, gap*1.05);
  float a3 = rule(u+v, max(length(vec2(fu,fv)),1e-5), v*2., t3, gap*1.1);
  ink = 1.-(1.-a1)*(1.-a2)*(1.-a3);
#ifdef SHIP
  // rope and spars too thin to rule are cut as one solid line
  if (vPart > 1.5) { ink = mix(ink, .88, smoothstep(50.,170.,dist)); }
#endif
  ink = mix(ink, .93, pane);
  float mlit = (1.-pane)*max(ndl,0.)*uMoonUp*uNight*vTone;
  float ink0 = ink;
#ifdef LAND
  mlit *= .38;
#endif
  float turn = smoothstep(.06,.34,mlit);
#ifdef TOWN
  ink = max(ink, extra*.9);
#endif
  hi = rule(u, max(fu,1e-5), al*2., mlit*.62*mix(.6,1.,aer), gap); ink = mix(ink, max(a2,a3)*.6, turn);
  wash = mix(vec3(1.), wash, mix(.35,1.,aer));
  wash = mix(wash, wash*vec3(1.08,.88,.74), uDusk*.6*max(ndl,.3));
#ifdef SHIP
  vec3 hotw = vPart < .5 ? vec3(.92,.62,.46) : vPart < 1.5 ? vec3(1.02,.80,.48) : vec3(.72,.5,.36);
  wash = mix(wash, hotw, vHot);
  hi *= 1.-vHot*.5;
  if (vHot > 0. && uNight > .3) { vec3 c = print(ink, wash, hi); vec3 warm = mix(uInk, (vPart>.5&&vPart<1.5?uGold*1.02:vec3(.80,.47,.27)), 1.-ink0); put(mix(c, warm, vHot*uNight*.85)); return; }
#endif
  vec3 c = print(ink, wash, 0.);
  c = mix(c, mix(uHi, uHi*vec3(.74,.86,1.10), uNight), hi*cutIn());
#ifdef LAND
#ifndef ISLE
  for (int i=0;i<7;i++) { vec3 s = uLit[i]; float dz = vW.z-s.y; spill = max(spill, smoothstep(s.z+2.5,s.z-2.5,abs(vW.x-s.x))*step(-1.,dz)*exp(-max(dz,0.)*.17)); }
  spill *= smoothstep(.25,.8,uNight)*.8;
#endif
#endif
#ifndef SHIP
  if (spill > .01) { c = mix(c, uGold*vec3(1.,.88,.74), rule(u, max(fu,1e-5), al*2., spill*.66, gap)*.95); }
#endif
  c = mix(c, uGold*1.12, lamp*.95);
  put(c);
}`;

// cut from the 1828 plate itself
export const plateVert = /* glsl */ `
varying vec2 vUv; varying vec3 vW; varying float vSeed;
#ifdef INST
attribute vec2 iUv; 
#endif
uniform float uTime;
void main(){ vUv = uv; vSeed = 0.;
#ifdef INST
  vec4 w = modelMatrix*instanceMatrix*vec4(position,1.); vSeed = iUv.x; if (iUv.y > .5) { vUv.x = 1.-vUv.x; }
#else
  vec4 w = modelMatrix*vec4(position,1.);
#endif
  float top = smoothstep(.35,1.,uv.y);
  w.x += top*top*SWAY*sin(uTime*.5+w.z*.3+uv.y*2.+uv.x*3.);
  vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
export const plateFrag = BURIN + /* glsl */ `
varying vec2 vUv; varying vec3 vW; varying float vSeed;
uniform sampler2D uMap; uniform float uFade; uniform vec4 uSub;
void main(){
  vec2 q = uSub.xy + vUv*uSub.zw;
  // a sharper mipmap than usual, which keeps the grain of the print crisp
  vec4 s = texture2D(uMap, q, -.7);
  float gone = uFade*1.2 - n1(gl_FragCoord.xy*.35)*.2;
  if (s.a < .45 || gone > .9) { discard; }
  float l = s.r;
#ifdef BROW
  // the shade of the leaves lies across the brow, so its repeats do not read as a pattern
  float leaf = fbm(vW.xy*vec2(.42,1.5)+vec2(uTime*.03,7.));
  l *= mix(1., .42, smoothstep(.44,.60,leaf)*(BROW > .5 ? smoothstep(0.,.7,vUv.x) : 1.));
#endif
  float ink = 1.-smoothstep(.13,.86,l);
  ink *= mix(.62,1.,exp(-length(cameraPosition-vW)/500.));
  ink = mix(ink, min(1.,ink*1.05+.34), uNight);
  vec3 wash = mix(vec3(.86,.90,.74), vec3(.95,.88,.74), smoothstep(.62,.95,l));
  vec3 c = print(ink, mix(wash, wash*vec3(1.04,.86,.72), uDusk*.6), 0.);
  put(mix(c, vec3(.34,.42,.70), uNight*uMoonUp*smoothstep(.55,.95,l)*.62*cutIn()));
}`;

// what a hull does to the water in front of it
export const mirrorVert = /* glsl */ `
attribute vec4 iB; // x, z, half length, height
attribute vec2 iC; // lantern, phase
varying vec2 vQ; varying vec4 vI; varying vec3 vW; varying float vPh;
uniform vec3 uEye;
void main(){
  float h = iB.w*uv.y; float s = uEye.y/(uEye.y+h);
  vec3 M = vec3(iB.x + position.x*iB.z*2., -h, iB.y+1.);
  vec3 p = uEye + (M-uEye)*s; p.y = .12;
  vQ = vec2(position.x*2., uv.y); vI = vec4(iB.zw, iC); vW = p; vPh = iC.y;
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}`;
export const mirrorFrag = BURIN + /* glsl */ `
varying vec2 vQ; varying vec4 vI; varying vec3 vW; varying float vPh;
void main(){
  float z = vW.z; float fz = length(vec2(dFdx(z),dFdy(z)));
  float wob = (n1(vec2(vW.x*.08, z*.5+uTime*.5))-.5);
  float swell = n1(vec2(vW.x*.010+uTime*.05, z*.045+uTime*.09))-.5;
  float x = abs(vQ.x + wob*.34*(.3+vQ.y));
  float hull = smoothstep(.95,.72,x)*smoothstep(.34,.10,vQ.y);
  float rig = smoothstep(.62,.3,x)*smoothstep(1.,.3,vQ.y)*.45;
  float tone = max(hull*.85, rig)*(.55+.9*(wob+.5)*.7);
  float ink = rule(z+swell*2.6+wob, fz, vW.x*.12, min(tone,.8), 3.3);
  float lx = vQ.x + .55;  lx += wob*.16;
  float lamp = vI.z*uNight*smoothstep(.10,.02,abs(lx))*smoothstep(1.05,.1,vQ.y);
  float g = rule(z+swell*2.+wob*2., fz, vW.x*.12, lamp*.85, 4.4);
  float a = max(ink*.85*cutIn(), g);
  if (a < .02) { discard; }
  gl_FragColor = vec4(mix(uInk, uGold*1.1, g), a);
}`;

// Rain over the whole picture, in long strokes like the ones an engraver cuts, under a grey wash.
export const rainVert = "void main(){ gl_Position = vec4(position.xy, 0., 1.); }";
export const rainFrag = `uniform float uTime, uDpr, uNight, uRain;
float h1(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float strokes(vec2 p, float size, float speed){
  p.x -= p.y*.16;
  float column = floor(p.x/size);
  vec2 q = vec2(p.x/size, p.y/(size*22.) + uTime*speed + h1(vec2(column,3.))*40.);
  vec2 f = fract(q);
  float on = step(.8 - .22*uRain, h1(floor(q)));
  return on*smoothstep(1.1/size, .35/size, abs(f.x-.5))*smoothstep(0., .25, f.y)*smoothstep(.8, .5, f.y);
}
void main(){
  vec2 p = gl_FragCoord.xy/uDpr;
  float s = strokes(p, 5., 2.6)*.5 + strokes(p+91., 9., 3.6)*.8;
  vec3 wash = mix(vec3(.60,.65,.67), vec3(.10,.12,.18), uNight);
  vec3 ink = mix(vec3(.15,.17,.19), vec3(.66,.73,.92), uNight);
  float line = min(1., s*.42)*uRain, grey = .30*uRain;
  float a = 1. - (1.-line)*(1.-grey);
  gl_FragColor = vec4(mix(wash, ink, line/max(a,.001)), a);
}`;
