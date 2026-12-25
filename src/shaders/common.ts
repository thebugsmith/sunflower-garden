import { GLSL_DEFINES } from '../config';

/**
 * Vertex-side botany. There are no vertex buffers anywhere in the project:
 * every position comes from gl_VertexID / gl_InstanceID through these functions,
 * which is why stardust can land exactly on a petal that does not exist yet.
 */
export const COMMON_VERT = /* glsl */ `
precision highp float;
precision highp int;
${GLSL_DEFINES}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec4 uF0[NF];   // x, z, height, random
uniform vec4 uF1[NF];   // scale, facing azimuth, tilt, hue
uniform vec4 uF2[NF];   // height growth, stem reveal, disc, petals
uniform vec4 uF3[NF];   // glow, head growth, pulse radius, -
uniform float uPhi;     // loop phase in radians, 0..TAU
uniform float uTime;    // seconds since the page opened, intro only
uniform float uSeeds;
uniform vec4 uBrush;    // pointer breeze: x, z, vx, vz
uniform float uGust;

uint uh(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float H(int i,int s){ return float(uh(uint(i)*31u+uint(s)*7919u+17u))/4294967295.0; }
float sat(float x){ return clamp(x,0.,1.); }
float sq(float x){ return x*x; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }

// Whole-number harmonics of the loop, so the breeze closes on itself.
vec2 wind(vec2 p){
  float g=.6+.3*sin(uPhi*3.+p.x*.35)+.15*sin(uPhi*7.-p.y*.5);
  float a=sin(uPhi*11.-p.x*.9-p.y*.45);
  float b=sin(uPhi*17.-p.x*.5+p.y*1.1+1.3);
  vec2 w=vec2(.62,.36)*g*(.45+.55*a)+vec2(-.2,.3)*.4*b;
  vec2 d=p-uBrush.xy;
  w+=uBrush.zw*exp(-dot(d,d)*.55);
  return w*(1.+uGust);
}

vec2 grid(int su,int sv){
  int w=su+1;
  return vec2(float(gl_VertexID%w)/float(su),float(gl_VertexID/w)/float(sv));
}

vec3 stemP(int f,float t){
  vec4 a=uF0[f],b=uF1[f];
  float g=uF2[f].x,h=a.z*g,q=a.w*TAU,k=pow(t,7.);
  vec2 face=vec2(sin(b.y),cos(b.y));
  vec3 p=vec3(a.x,h*t,a.y);
  p.xz+=vec2(cos(q),sin(q))*.09*h*sin(t*PI);
  p.xz+=wind(a.xy)*.13*h*t*t;
  p.xz+=face*.22*b.x*k*g;
  p.y-=.06*b.x*k*g;
  return p;
}
float stemR(int f,float t){ return uF1[f].x*mix(.052,.036,t)*(.35+.65*uF2[f].x)*(1.+.7*smoothstep(.93,1.,t)); }

struct Head { vec3 c,n,r,u; float R; };
Head headOf(int f){
  vec4 b=uF1[f];
  vec2 w=wind(uF0[f].xy);
  Head h;
  h.n=normalize(vec3(sin(b.y)*cos(b.z),sin(b.z),cos(b.y)*cos(b.z))+vec3(w.x,-.3*abs(w.x),w.y)*.17);
  h.r=normalize(cross(vec3(0,1,0),h.n));
  h.u=cross(h.n,h.r);
  h.R=.35*b.x*uF3[f].y;
  h.c=stemP(f,1.)+h.n*.16*b.x*uF3[f].y;
  return h;
}

// Arc with tangent angle psi0 + k*v : returns (along, lift).
vec2 arc(float psi0,float k,float v){
  if(abs(k)<.02)k=.02;
  return vec2(sin(psi0+k*v)-sin(psi0),cos(psi0)-cos(psi0+k*v))/k;
}

// kind 0 outer ray, 1 inner ray, 2 sepal. uv.x across, uv.y root to tip.
vec3 petalP(Head h,int f,int kind,int k,float cnt,vec2 uv){
  int id=f*211+kind*97+k;
  float r1=H(id,1)-.5,r2=H(id,2)-.5,r3=H(id,3)-.5;
  float b=uF2[f].w;
  float sweep=float(k)/cnt;
  float open;
  float ang=(float(k)+(kind==1?.5:0.)+r1*.42)/cnt*TAU+float(kind)*.13;
  float L,W,p0,kv;
  if(kind==2){
    open=smoothstep(0.,.55,b);
    L=h.R*(.78+.18*r2);W=h.R*.21;
    p0=mix(1.22,-.11,open);
    kv=mix(.45,-.65,open)+r3*.32;
  }else{
    float inner=float(kind);
    float delay=inner>.5?(.20+sweep*.09):(sweep*.06);
    open=smoothstep(delay,min(delay+.55,.98),b);
    float theta=(1.-open)*1.16;
    L=h.R*mix(1.36,1.08,inner)*(1.+r2*.18)*mix(.86,1.,open);
    W=h.R*mix(.195,.17,inner)*mix(.82,1.,open);
    p0=mix(.12,.38,inner)+r3*.18+theta;
    kv=mix(mix(.62,.38,inner),mix(-.42,-.54,inner)+r1*.38,open);
  }
  float v=uv.y,x=uv.x*2.-1.;
  float flutter=(
    sin(uPhi*12.+float(k)*1.7+float(f)+v*2.7)*.055+
    sin(uPhi*28.+float(k)*2.3+float(f)*1.3+v*4.)*.022
  )*v*v*(.3+.7*open);
  kv+=flutter;
  vec2 c=arc(p0,kv,v)*L;
  float w=W*pow(max(sin(PI*pow(v*.94+.055,.72)),0.),.78);
  float psi=p0+kv*v;
  float cup=(.30*x*x-.08*cos(x*9.4))*w*mix(1.35,.75,open);
  float tw=r2*.65*v;
  vec2 er=vec2(cos(ang),sin(ang)),et=vec2(-er.y,er.x);
  float base=h.R*(kind==2?.9:.92);
  float rad=base+c.x-sin(psi)*cup;
  float lift=(kind==2?-.07:mix(.0,.04,float(kind)))*h.R/.35*.35+c.y+cos(psi)*cup+x*w*sin(tw);
  vec2 q=er*rad+et*x*w*cos(tw);
  return h.c+h.r*q.x+h.u*q.y+h.n*lift;
}

float domeH(float rho){ return .2*(1.-rho*rho)-.09*exp(-rho*rho*9.); }
vec3 seedP(Head h,int f,float n,out float rho,out vec3 nor){
  rho=sqrt((n+.5)/uSeeds);
  float a=n*GA+uF0[f].w*TAU;
  vec2 e=vec2(cos(a),sin(a));
  nor=normalize(h.n+(h.r*e.x+h.u*e.y)*rho*.55);
  return h.c+(h.r*e.x+h.u*e.y)*rho*h.R+h.n*domeH(rho)*h.R;
}

float leafT(int f,int j){ return .15+.1*float(j)+.05*H(f*13+j,5); }
vec3 leafP(int f,int j,vec2 uv,float open){
  float tl=leafT(f,j);
  int id=f*37+j;
  float az=float(j)*GA+uF0[f].w*17.;
  vec3 b=stemP(f,tl);
  float L=uF1[f].x*(.74-.06*float(j))*(.85+.3*H(id,7))*open*uF2[f].x;
  vec2 w=wind(uF0[f].xy+vec2(cos(az),sin(az)));
  float v=uv.y,x=uv.x*2.-1.;
  vec2 c=arc(.75+w.x*.18,-1.75-.3*H(id,8)+w.y*.2,v)*L;
  float s=max(v-.13,0.)/.87;
  float W=L*(.012+.34*pow(max(sin(PI*pow(s,.56)),0.),.8)*(1.+.05*sin(s*46.)));
  vec3 d=vec3(cos(az),0,sin(az)),sd=vec3(-d.z,0,d.x);
  return b+d*c.x+vec3(0,1,0)*(c.y+(abs(x)*.3-.25*x*x)*W)+sd*x*W;
}

vec2 bladeRoot(int i,float n){
  float r=sqrt((float(i)+.5)/n)*MEADOW_R,a=float(i)*GA;
  return vec2(cos(a),sin(a))*r+(vec2(H(i,1),H(i,2))-.5)*.16;
}
float meadowCue(vec2 p){ return C_MEADOW+(1.-min(length(p)/MEADOW_R,1.))*C_MEADOW_D; }

// The butterfly's entrance: down out of the dark, then up around the stems.
vec3 introPath(float t){
  float a=-TAU/3.+2.7+t*1.28;
  float r=mix(mix(7.6,2.7,smoothstep(0.,5.,t)),1.45,smoothstep(6.,11.5,t));
  float y=mix(5.6,.6,smoothstep(0.,5.,t))+2.75*smoothstep(5.5,11.5,t);
  y+=.12*sin(t*5.1)+.07*sin(t*8.7);
  return vec3(sin(a)*r,y,cos(a)*r);
}
`;

/** Fragment-side light: one key that stays with the camera, a gold rim, and the butterfly. */
export const COMMON_FRAG = /* glsl */ `
precision highp float;
#define PI 3.14159265359
uniform vec3 uEye;
uniform vec3 uKey;
uniform vec4 uBf;      // butterfly position, glow
layout(location=0) out vec4 outColor;
float sat(float x){ return clamp(x,0.,1.); }
float sq(float x){ return x*x; }
vec3 shade(vec3 alb,vec3 N,vec3 P,float trans){
  vec3 V=normalize(uEye-P);
  N=normalize(N);
  if(dot(N,V)<0.)N=-N;
  float d=dot(N,uKey);
  float dif=sat(d*.8+.2);
  float backKey=sat(dot(N,normalize(vec3(-uKey.x,uKey.y*.7,-uKey.z))));
  float back=sat(-d)*trans;
  float rim=pow(1.-sat(dot(N,V)),3.);
  vec3 c=alb*(vec3(1.,.93,.8)*(dif*1.08+backKey*.26+back*.58)+vec3(.05,.06,.05));
  c+=alb*vec3(1.,.86,.45)*rim*.46;
  vec3 b=uBf.xyz-P;
  float bd=dot(b,b);
  c+=(alb*.8+.05)*vec3(.12,1.,.5)*uBf.w*1.5*exp(-bd*2.2)*(.35+.65*sat(dot(N,normalize(b))));
  return c;
}
`;
