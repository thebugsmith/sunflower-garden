import { COMMON_FRAG, COMMON_VERT } from './common';

/* ---------- meadow: blades on a golden-angle lattice ---------- */
export const GRASS_VERT = /* glsl */ `${COMMON_VERT}
uniform float uBlades;
out vec3 vP; out vec3 vN; out vec3 vC; out float vH;
void main(){
  int i=gl_InstanceID;
  vec2 uv=grid(1,3);
  vec2 root=bladeRoot(i,uBlades);
  float r=length(root);
  float cue=meadowCue(root)+H(i,6)*.7;
  float grow=smoothstep(cue,cue+1.3,uTime);
  float patchy=.5+.5*sin(root.x*1.3+1.)*sin(root.y*1.1-.4);
  float h=(.16+.34*H(i,3)*(.5+.8*patchy))*grow;
  bool tall=H(i,9)>.978;
  if(tall)h*=1.5;
  float a=H(i,4)*TAU,v=uv.y;
  vec2 d=vec2(cos(a),sin(a));
  vec2 w=wind(root);
  vec3 P=vec3(root.x,h*v,root.y);
  P.xz+=(d*.35+w*.62)*h*v*v;
  P.y-=dot(w,w)*.1*h*v*v;
  float wd=mix(.021,.003,v)*(tall?.7:1.);
  if(tall&&v>.6)wd=.016;
  P.xz+=vec2(-d.y,d.x)*(uv.x-.5)*2.*wd*step(.001,grow);
  vN=normalize(vec3(d.x,.6,d.y));
  vP=P;vH=v;
  vec3 lo=vec3(.006,.022,.006),hi=mix(vec3(.064,.147,.031),vec3(.331,.456,.207),H(i,5));
  vC=mix(lo,hi,v*v);
  if(tall&&v>.6)vC=vec3(.952,.578,.064);
  float hot=(1.-smoothstep(0.,1.6,uTime-cue-.5))*step(cue,uTime);
  vC+=vec3(1.,.7,.25)*hot*v*.9;
  vC*=1.-smoothstep(MEADOW_R*.45,MEADOW_R,r);
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`;
export const GRASS_FRAG = /* glsl */ `${COMMON_FRAG}
in vec3 vP; in vec3 vN; in vec3 vC; in float vH;
void main(){
  float near=smoothstep(.8,2.6,distance(uEye,vP));
  outColor=vec4(shade(vC,vN,vP,.6)*near,1.);
}`;

/* ---------- stems ---------- */
export const STEM_VERT = /* glsl */ `${COMMON_VERT}
out vec3 vP; out vec3 vN; out vec3 vC;
void main(){
  int f=gl_InstanceID;
  vec2 uv=grid(7,22);
  float reveal=uF2[f].y;
  float t=min(uv.y,reveal);
  vec3 p=stemP(f,t),q=stemP(f,t+.01)-stemP(f,t-.01);
  vec3 T=normalize(q+vec3(0,1e-5,0)),X=normalize(cross(T,vec3(.31,.02,.95))),Y=cross(T,X);
  float a=uv.x*TAU;
  vec3 N=X*cos(a)+Y*sin(a);
  float on=step(.001,reveal)*step(.001,uF2[f].x);
  p+=N*stemR(f,t)*on*(1.+.1*sin(a*5.));
  vP=p;vN=N;
  vC=mix(vec3(.052,.115,.022),vec3(.319,.466,.132),t);
  float edge=reveal<.999?exp(-abs(uv.y-reveal)*16.):0.;
  vC+=vec3(1.6,1.,.35)*edge;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

/* ---------- leaves ---------- */
export const LEAF_VERT = /* glsl */ `${COMMON_VERT}
out vec3 vP; out vec3 vN; out vec3 vC; out vec2 vUv;
void main(){
  int f=gl_InstanceID/6,j=gl_InstanceID%6;
  vec2 uv=grid(6,10);
  float open=smoothstep(leafT(f,j)+.02,leafT(f,j)+.34,uF2[f].y*1.25)*smoothstep(leafT(f,j)*.8,leafT(f,j)*.8+.4,uF2[f].x);
  vec3 p=leafP(f,j,uv,open);
  vec3 du=leafP(f,j,uv+vec2(.03,0),open)-p,dv=leafP(f,j,uv+vec2(0,.03),open)-p;
  vP=p;vN=normalize(cross(du,dv)+vec3(0,1e-6,0));vUv=uv;
  vC=mix(vec3(.018,.082,.026),vec3(.210,.466,.096),H(gl_InstanceID,3));
  vC+=vec3(1.,.75,.25)*(1.-open)*.8*step(.01,open);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
export const LEAF_FRAG = /* glsl */ `${COMMON_FRAG}
in vec3 vP; in vec3 vN; in vec3 vC; in vec2 vUv;
void main(){
  float x=abs(vUv.x*2.-1.);
  float mid=(1.-smoothstep(0.,.13,x));
  float rib=smoothstep(.75,1.,sin((vUv.y-x*.22)*44.))*step(.15,vUv.y);
  outColor=vec4(shade(vC*(1.-.4*rib)+vec3(.12,.2,.05)*mid,vN,vP,.9),1.);
}`;

/* ---------- petals and sepals ---------- */
export const PETAL_VERT = /* glsl */ `${COMMON_VERT}
uniform ivec2 uPetal;
out vec3 vP; out vec3 vN; out vec2 vUv; out vec4 vI;
void main(){
  int per=68,f=gl_InstanceID/per,k=gl_InstanceID%per,kind=0;
  float cnt=34.;
  if(k>=55){k-=55;kind=2;cnt=13.;}else if(k>=34){k-=34;kind=1;cnt=21.;}
  vec2 uv=grid(uPetal.x,uPetal.y);
  Head h=headOf(f);
  float b=uF2[f].w;
  float on=kind==2?smoothstep(.02,.3,uF2[f].z):smoothstep(.15,.72,uF2[f].z);
  h.R*=1.;
  vec3 p=petalP(h,f,kind,k,cnt,uv);
  vec3 du=petalP(h,f,kind,k,cnt,uv+vec2(.04,0))-p,dv=petalP(h,f,kind,k,cnt,uv+vec2(0,.04))-p;
  vN=normalize(cross(du,dv)+h.n*1e-6);
  p=mix(h.c-h.n*.05*h.R,p,on);
  vP=p;vUv=uv;
  vI=vec4(float(kind),uF1[f].w,H(f*71+k+kind*40,9),uF3[f].x);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
export const PETAL_FRAG = /* glsl */ `${COMMON_FRAG}
in vec3 vP; in vec3 vN; in vec2 vUv; in vec4 vI;
void main(){
  float x=vUv.x*2.-1.,v=vUv.y;
  vec3 c;
  float tr=1.;
  if(vI.x>1.5){ c=mix(vec3(.014,.061,.019),vec3(.154,.319,.066),v);tr=.6; }
  else{
    // sunflower-scene palette (#d45d0e -> #ffba18 -> #fff18c), gamma-matched for pow(1/1.55)
    vec3 root=mix(vec3(.751,.210,.011),vec3(.62,.14,.008),vI.y);
    vec3 mid=mix(vec3(1.,.613,.026),vec3(.96,.42,.015),vI.y);
    vec3 tip=mix(vec3(1.,.916,.395),vec3(1.,.78,.18),vI.y);
    c=mix(root,mid,smoothstep(0.,.48,v));
    c=mix(c,tip,smoothstep(.42,.98,v));
    float groove=.90+.10*cos(x*9.4);
    c*=groove;
    c*=.84+.22*vI.z;
    c*=1.-.22*smoothstep(.74,1.,abs(x));
    c*=mix(.68,1.,smoothstep(0.,.24,v));
    if(vI.x<.5)c*=.88;
    c+=vec3(1.,.916,.395)*pow(v,3.)*.1;
  }
  c=shade(c,vN,vP,tr);
  c+=c*vI.w*.7;
  outColor=vec4(c,1.);
}`;

/* ---------- head body: dome, rim and calyx as one lathe ---------- */
export const DISC_VERT = /* glsl */ `${COMMON_VERT}
out vec3 vP; out vec3 vN; out vec3 vC;
vec3 prof(Head h,vec2 uv){
  float v=uv.y,rho,z;
  if(v<.5){rho=v*2.;z=domeH(rho)-.02;}
  else{float s=(v-.5)*2.;rho=mix(1.,.12,s*s);z=-.02-.46*pow(s,.8);}
  float a=uv.x*TAU;
  return h.c+(h.r*cos(a)+h.u*sin(a))*rho*h.R+h.n*z*h.R;
}
void main(){
  int f=gl_InstanceID;
  vec2 uv=grid(20,14);
  Head h=headOf(f);
  h.R*=smoothstep(0.,.18,uF2[f].z);
  vec3 p=prof(h,uv);
  vec3 du=prof(h,uv+vec2(.02,0))-p,dv=prof(h,uv+vec2(0,.02))-p;
  vP=p;vN=normalize(cross(du,dv)+h.n*1e-6);
  vC=uv.y<.52?vec3(.052,.019,.006):vec3(.014,.061,.019);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
export const PLAIN_FRAG = /* glsl */ `${COMMON_FRAG}
in vec3 vP; in vec3 vN; in vec3 vC;
void main(){ outColor=vec4(shade(vC,vN,vP,.2),1.); }`;

/* ---------- Fibonacci seeds: r = sqrt(n), theta = n * golden angle ---------- */
export const SEED_VERT = /* glsl */ `${COMMON_VERT}
out vec3 vP; out vec3 vN; out vec3 vC;
void main(){
  int S=int(uSeeds),f=gl_InstanceID/S,n=gl_InstanceID%S;
  Head h=headOf(f);
  float rho;vec3 N;
  vec3 c=seedP(h,f,float(n),rho,N);
  float d=uF2[f].z;
  float pop=smoothstep(0.,.07,d*1.08-rho*rho);
  int tri=gl_VertexID/3,cor=gl_VertexID%3;
  float a=float(tri+(cor==1?1:0))/5.*TAU+float(n);
  vec3 X=normalize(cross(N,h.u)),Y=cross(N,X);
  vec3 e=X*cos(a)+Y*sin(a);
  float sz=h.R/sqrt(uSeeds);
  float florets=smoothstep(.62,.76,rho);
  float tall=mix(1.5,2.5+H(n,2),florets)*(1.-.35*(1.-smoothstep(0.,.32,rho)));
  float swell=smoothstep(.78,.96,rho)*uF2[f].w;
  vec3 outDir=c-h.c;
  outDir-=h.n*dot(outDir,h.n);
  vec3 p=c+outDir*.085*swell+h.n*h.R*.04*swell+(cor==2?N*sz*tall:e*sz*.92)*pop;
  p+=N*sz*2.*(1.-pop)*pop;
  vP=p;vN=cor==2?N:normalize(e+N*.35);
  // Two interleaved spiral families, 21 and 34, tint alternating arms.
  // sunflower-scene disc palette (#261409 -> #7c3d15 -> #f7b32b), gamma-matched
  float arm=.5+.5*cos(float(n%21)/21.*TAU*7.),arm2=.5+.5*cos(float(n%34)/34.*TAU*17.);
  vec3 core=mix(vec3(.052,.019,.006),vec3(.24,.082,.016),arm*.42);
  vec3 ring=mix(vec3(.11,.036,.009),vec3(.327,.109,.021),arm*.65+arm2*.35);
  vec3 poll=mix(vec3(.952,.578,.064),vec3(1.,.82,.22),arm2);
  vec3 col=mix(mix(core,ring,smoothstep(.08,.52,rho)),poll,florets);
  col*=cor==2?1.25:.26;
  float front=pop*(1.-smoothstep(.07,.3,d*1.08-rho*rho));
  col+=vec3(1.8,1.15,.4)*front*.8*(cor==2?1.:.3);
  // A note ripples outward through the spiral.
  float ring2=exp(-sq((rho-uF3[f].z)*6.));
  col+=vec3(1.7,.95,.25)*uF3[f].x*ring2*(cor==2?1.:.35);
  vC=col;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
