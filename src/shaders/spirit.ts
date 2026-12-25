import { COMMON_FRAG, COMMON_VERT } from './common';

/* ---------- butterfly wings: polar curves, two per side ---------- */
export const WING_VERT = /* glsl */ `${COMMON_VERT}
uniform mat4 uBfM;
uniform vec2 uFlap;   // angle, angle a moment earlier
out vec3 vP; out vec3 vN; out vec2 vUv; out float vHind;
vec3 wing(vec2 uv,bool hind,float side){
  float s=uv.x,v=uv.y,a,r;
  if(!hind){
    a=mix(-.14,1.02,s);
    r=pow(max(sin(PI*mix(.06,.95,s)),0.),.42)*(.72+.4*smoothstep(.2,.86,s));
  }else{
    a=mix(-1.36,.1,s);
    r=.7*pow(max(sin(PI*mix(.07,.96,s)),0.),.38)*(1.+.035*sin(s*30.))+.36*exp(-sq((s-.2)/.055));
  }
  r*=v;
  vec2 q=vec2(cos(a),sin(a))*r;
  q.x+=.05;q.y+=hind?-.04:.05;
  float d=mix(uFlap.x,uFlap.y,sat(r*.8)+(hind?.25:0.));
  return vec3(side*q.x*cos(d),q.x*sin(d)+.05*sin(PI*v)*(1.-v),q.y);
}
void main(){
  bool hind=gl_InstanceID>1;
  float side=gl_InstanceID%2==0?1.:-1.;
  vec2 uv=grid(30,8);
  vec3 p=wing(uv,hind,side);
  vec2 e=vec2(uv.x>.95?-.02:.02,uv.y>.95?-.04:.04);
  vec3 n=cross(wing(uv+vec2(e.x,0),hind,side)-p,wing(uv+vec2(0,e.y),hind,side)-p);
  vec4 w=uBfM*vec4(p,1.);
  vP=w.xyz;vN=mat3(uBfM)*(n+vec3(0,1e-7,0));vUv=uv;vHind=hind?1.:0.;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const WING_FRAG = /* glsl */ `${COMMON_FRAG}
in vec3 vP; in vec3 vN; in vec2 vUv; in float vHind;
void main(){
  float s=vUv.x,v=vUv.y;
  vec3 N=normalize(vN),V=normalize(uEye-vP);
  float nv=abs(dot(N,V));
  // Structural colour: hue slides from gold-green to teal with viewing angle.
  vec3 em=mix(vec3(.02,.62,.5),vec3(.1,1.,.38),smoothstep(.15,.9,nv));
  vec3 c=em*mix(.16,.5,v);
  float band=exp(-sq((v-.6+.1*sin(s*5.))/.13));
  c+=mix(vec3(.25,1.25,.55),vec3(.75,1.3,.35),s)*band*.8;
  float vein=smoothstep(.86,1.,abs(cos(s*PI*(vHind>.5?6.:7.))));
  c*=1.-.8*vein*smoothstep(.12,.4,v);
  float edge=smoothstep(.77,.86,v);
  c=mix(c,vec3(.004,.05,.035),edge);
  float dots=smoothstep(.55,.9,sin(s*PI*14.))*(1.-smoothstep(0.,.06,abs(v-.91)));
  c+=vec3(1.,.85,.4)*dots*.95;
  if(vHind>.5){float eye=length(vec2((s-.82)*2.2,(v-.72)*1.2));c=mix(c,vec3(1.25,.55,.08),1.-smoothstep(.07,.13,eye));}
  float spec=pow(sat(dot(reflect(-uKey,N),V)),18.);
  c+=vec3(.5,1.,.7)*spec*.6;
  outColor=vec4(c*uBf.w,1.);
}`;

/* instance 0 body, 1-2 antennae */
export const BODY_VERT = /* glsl */ `${COMMON_VERT}
uniform mat4 uBfM;
out vec3 vP; out vec3 vN; out vec3 vC;
void main(){
  vec2 uv=grid(6,12);
  float a=uv.x*TAU,v=uv.y;
  vec3 c,N=vec3(cos(a),sin(a),0);
  float r;
  if(gl_InstanceID==0){
    c=vec3(0,.0,mix(-.42,.3,v));
    r=.05*pow(max(sin(PI*mix(.02,.99,v)),0.),.5)*(.6+.5*smoothstep(.35,.7,v))*(1.-.35*exp(-sq((v-.83)/.04)));
    vC=mix(vec3(.1,.45,.25),vec3(.5,.9,.4),.5+.5*sin(v*60.));
  }else{
    float s=gl_InstanceID==1?1.:-1.;
    c=vec3(s*(.02+.2*v*v),.03+.12*v,.28+.36*v);
    r=.008+.02*smoothstep(.88,1.,v);
    vC=mix(vec3(.15,.5,.3),vec3(1.4,.95,.3),smoothstep(.8,1.,v));
  }
  vec4 w=uBfM*vec4(c+N*r,1.);
  vP=w.xyz;vN=mat3(uBfM)*N;vC*=1.2;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

/* ---------- stardust that assembles the garden ---------- */
export const DUST_VERT = /* glsl */ `${COMMON_VERT}
uniform float uPx;
uniform float uBlades;
out vec3 vC;
void main(){
  int i=gl_VertexID,kind=i%16;
  float h0=H(i,20),h1=H(i,21),h2=H(i,22),h3=H(i,23);
  int f=int(floor(pow(H(i,24),1.25)*float(NB)));
  float ff=float(f),land;
  vec3 E;
  if(kind<7){
    int b=int(h0*uBlades);
    vec2 r=bladeRoot(b,uBlades);
    E=vec3(r.x,.05+.32*h1*h1,r.y);
    land=meadowCue(r)+H(b,6)*.7+.35;
  }else if(kind<10){
    vec3 p=stemP(f,h0);
    float a=h1*TAU;
    E=p+vec3(cos(a),0,sin(a))*stemR(f,h0)*1.1;
    land=C_STEM+C_STEM_S*ff+C_STEM_D*h0;
  }else if(kind<12){
    int j=int(h0*5.99);
    E=leafP(f,j,vec2(mix(.1,.9,h1),h2),1.);
    land=C_STEM+C_STEM_S*ff+C_STEM_D*(leafT(f,j)*.8+.2);
  }else if(kind<15){
    float n=floor(h0*uSeeds),rho;vec3 N;
    Head h=headOf(f);
    E=seedP(h,f,n,rho,N)+N*.02;
    land=C_DISC+C_DISC_S*ff+C_DISC_D*(n+.5)/uSeeds;
  }else{
    // Thrown outward as each flower opens.
    Head h=headOf(f);
    float a=h0*TAU;
    vec3 d=h.r*cos(a)+h.u*sin(a);
    float age=uTime-(C_PETAL+C_PETAL_S*ff+.5+h1*1.4),L=1.8+h2*1.6,u=sat(age/L);
    vec3 P=h.c+d*h.R*(.9+3.4*(1.-pow(1.-u,2.2))*(.4+.6*h3))+h.n*(.15+.7*h2)*u-vec3(0,.7,0)*u*u;
    float br=step(0.,age)*(1.-u)*(1.-u);
    vC=vec3(1.5,.95,.3)*br*1.6;
    vec4 mv=viewMatrix*vec4(P,1.);
    gl_Position=br>0.?projectionMatrix*mv:vec4(2,2,2,1);
    gl_PointSize=clamp(uPx*.028/-mv.z,1.,9.);
    return;
  }
  float D=1.3+1.5*h2;
  float t0=max(land-D,.05*h3);
  D=land-t0;
  float u=(uTime-t0)/D;
  if(u<0.||u>1.9){gl_Position=vec4(2,2,2,1);gl_PointSize=1.;vC=vec3(0);return;}
  vec3 S=introPath(t0);
  float s=sat(u),e=s*s*(3.-2.*s);
  vec3 o=(S-E)*(1.-e);
  o.xz=rot((1.-e)*e*(2.4+2.*h1)*(h3>.2?1.:-1.))*o.xz;
  vec3 P=E+o;
  vec3 sw=vec3(sin(s*9.+h1*40.),cos(s*7.+h2*40.),sin(s*8.+h3*40.));
  P+=sw*sin(PI*s)*(.1+.42*h3*h3);
  P.y+=sin(PI*s)*.35*(h1-.35);
  P.y=max(P.y,.02);
  float after=max(u-1.,0.)/.9;
  float tw=.65+.35*sin(uTime*(9.+h2*9.)+h1*50.);
  float br=smoothstep(0.,.08,u)*(1.-after)*(1.-after)*tw;
  vec3 col=mix(vec3(.3,1.5,.75),vec3(1.5,.95,.36),smoothstep(.0,.45,s));
  col=mix(col,vec3(1.7,1.4,.9),smoothstep(.85,1.,s)*(1.-after)*.6);
  vC=col*br*(.5+1.1*h3*h3);
  vec4 mv=viewMatrix*vec4(P,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(uPx*(.016+.02*h3)/-mv.z,1.,9.);
}`;

/* ---------- motes, wing trail and pollen bursts ---------- */
export const MOTE_VERT = /* glsl */ `${COMMON_VERT}
uniform float uPx;
uniform int uMotes;
uniform vec4 uTrail[TRAIL];    // position, age
uniform vec4 uBurst[BURSTS];   // position, age
uniform float uAmbient;
out vec3 vC;
void main(){
  int i=gl_VertexID;
  float h0=H(i,31),h1=H(i,32),h2=H(i,33),h3=H(i,34);
  vec3 P;float br,size;vec3 col;
  if(i<uMotes){
    float a=h0*TAU,r=sqrt(h1)*6.2,cyc=1.+floor(h2*2.99);
    float y=fract(h3+uPhi/TAU*cyc);
    P=vec3(cos(a)*r,.1+y*4.3,sin(a)*r);
    P+=vec3(sin(uPhi*(2.+floor(h1*4.))+h2*TAU),.35*sin(uPhi*9.+h1*TAU),cos(uPhi*(3.+floor(h0*3.))+h3*TAU))*.5;
    P.xz+=wind(P.xz)*.3;
    br=smoothstep(0.,.12,y)*(1.-smoothstep(.7,1.,y))*uAmbient;
    br*=.35+.65*pow(.5+.5*sin(uPhi*(14.+floor(h0*26.))+h2*TAU),2.);
    col=mix(vec3(1.4,.82,.2),vec3(1.5,1.2,.6),h2);
    size=.018+.03*h3*h3;
  }else if(i<uMotes+TRAIL*12){
    int k=i-uMotes;
    vec4 s=uTrail[k/12];
    float life=1.4+3.*h0*h0,u=s.w/life;
    vec3 dir=vec3(h1,h2,h3)*2.-1.;
    P=s.xyz+dir*(.05+.4*u*(.3+h0))+vec3(sin(s.w*2.+h1*9.)*.08,-.26*s.w*(.3+h2*.7),cos(s.w*1.7+h3*9.)*.08);
    P.xz+=wind(P.xz)*.1*s.w;
    br=(s.w<0.||u>1.)?0.:(1.-u)*(1.-u)*(.45+.55*sin(s.w*14.+h1*40.))*1.2;
    col=mix(vec3(.35,1.5,.7),vec3(1.5,1.,.35),smoothstep(.05,.4,u));
    size=.02+.022*h3;
  }else{
    int k=i-uMotes-TRAIL*12;
    vec4 s=uBurst[k%BURSTS];
    float life=1.3+1.9*h0,u=s.w/life;
    float a=h1*TAU,z=h2*2.-1.;
    vec3 dir=vec3(cos(a)*sqrt(1.-z*z),z*.75+.45,sin(a)*sqrt(1.-z*z));
    float o=1.-pow(1.-sat(u),2.6);
    P=s.xyz+dir*o*(.5+1.35*h3)-vec3(0,.85,0)*u*u*(.4+h0);
    float an=u*1.5;P.xz=s.xz+rot(an)*(P.xz-s.xz);
    P.y=max(P.y,.02);
    br=(s.w<0.||u>1.)?0.:(1.-u)*(.6+.4*sin(s.w*17.+h1*60.))*1.7;
    col=mix(vec3(1.7,1.3,.6),vec3(1.4,.62,.1),u);
    size=.022+.026*h2;
  }
  vC=col*br;
  vec4 mv=viewMatrix*vec4(P,1.);
  gl_Position=br>.002?projectionMatrix*mv:vec4(2,2,2,1);
  gl_PointSize=clamp(uPx*size/max(-mv.z,.1),1.,10.);
}`;
export const POINT_FRAG = /* glsl */ `precision highp float;
in vec3 vC;
layout(location=0) out vec4 outColor;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  float d=dot(q,q);
  if(d>1.) discard;
  float core=exp(-d*6.5);
  float halo=pow(max(0.,1.-d),2.3)*.6;
  vec3 c=vC*(.55+1.6*core)+vec3(1.)*core*.5;
  outColor=vec4(c*(1.+halo*1.4),1.);
}`;

/* ---------- finger sparkles: short-lived bright motes at the touch point ---------- */
export const SPARKLE_VERT = /* glsl */ `${COMMON_VERT}
uniform vec4 uSparkle[NSPARK];
uniform float uPx;
out vec3 vC;
void main(){
  int i=gl_VertexID;
  vec4 s=uSparkle[i];
  float life=.5+.35*H(i,41);
  float u=s.w/life;
  if(s.w<0.||u>1.){gl_Position=vec4(2,2,2,1);gl_PointSize=0.;vC=vec3(0.);return;}
  float h0=H(i,42),h1=H(i,43),h2=H(i,44);
  vec3 dir=normalize(vec3(cos(h1*TAU),.5+.9*h2,sin(h1*TAU)));
  vec3 P=s.xyz+dir*(.04+.5*u*u)*(.3+h0)+vec3(0.,.3*u*u,0);
  float tw=.55+.45*sin(uTime*(16.+h0*18.)+h1*70.);
  float br=(1.-u)*(1.-u)*tw;
  vC=mix(vec3(1.7,1.5,1.0),vec3(1.0,1.8,1.4),h2)*br*2.6;
  vec4 mv=viewMatrix*vec4(P,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(uPx*(.010+.020*h0)/max(-mv.z,.1),1.,7.);
}`;
