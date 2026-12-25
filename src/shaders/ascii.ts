import { ATLAS_COLS, ATLAS_ROWS, CELL_ASPECT, GLYPHS, MAX_SEGMENTS } from '../glyphs';

/** One triangle that covers the screen, from gl_VertexID alone. */
export const SCREEN_VERT = /* glsl */ `precision highp float;
out vec2 vUv;
void main(){
  vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);
}`;

/** Bakes one glyph's stroke distance field. */
export const BAKE_FRAG = /* glsl */ `precision highp float;
in vec2 vUv;
layout(location=0) out vec4 outColor;
uniform vec4 uSeg[${MAX_SEGMENTS}];
uniform int uCount;
void main(){
  vec2 p=vUv*vec2(1.,${CELL_ASPECT});
  float d=.5;
  for(int i=0;i<uCount;i++){
    vec2 a=uSeg[i].xy,b=uSeg[i].zw-a,q=p-a;
    float l=dot(b,b);
    d=min(d,length(q-b*(l>0.?clamp(dot(q,b)/l,0.,1.):0.)));
  }
  outColor=vec4(d*2.,0.,0.,1.);
}`;

/** Runs once per character cell: matches the picture to the nearest glyph shape. */
export const CELL_FRAG = /* glsl */ `precision highp float;
precision highp int;
layout(location=0) out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uGrid;
uniform vec3 uShape[${GLYPHS.length * 2}];
float lum(vec3 c){ return max(dot(c,vec3(.35,.5,.15)),max(c.r,max(c.g,c.b))*.62); }
void main(){
  vec2 cell=floor(gl_FragCoord.xy);
  vec3 sum=vec3(0);float ws=1e-5,L[6];
  for(int i=0;i<6;i++){
    vec2 o=vec2(i<3?.25:.75,(float(i%3)+.5)/3.);
    vec3 c=texture(uScene,(cell+o)/uGrid).rgb;
    float l=1.-exp(-lum(c)*2.3);
    L[i]=l;sum+=c*(l+.02);ws+=l+.02;
  }
  vec3 col=sum/ws;
  float m=0.;
  for(int i=0;i<6;i++)m=max(m,L[i]);
  if(m<.035){outColor=vec4(0);return;}
  for(int i=0;i<6;i++)L[i]=pow(L[i]/m,1.7)*pow(m,.85);
  vec3 a=vec3(L[0],L[1],L[2]),b=vec3(L[3],L[4],L[5]);
  float best=1e9;int g=0;
  for(int i=0;i<${GLYPHS.length};i++){
    vec3 da=a-uShape[i*2],db=b-uShape[i*2+1];
    float d=dot(da,da)+dot(db,db);
    if(d<best){best=d;g=i;}
  }
  if(g==0)g=1;
  // Glyph coverage already carries some brightness, so lift the ink itself.
  float v=max(col.r,max(col.g,col.b));
  vec3 hue=col/max(v,1e-4);
  float ink=pow(1.-exp(-v*2.1),.72);
  outColor=vec4(hue*ink*(1.+.6*smoothstep(.9,2.4,v)),float(g));
}`;

export const DOWN_FRAG = /* glsl */ `precision highp float;
in vec2 vUv;
layout(location=0) out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uTexel;
void main(){
  vec3 c=texture(uSrc,vUv).rgb*4.;
  c+=texture(uSrc,vUv+uTexel*vec2(-1,-1)).rgb+texture(uSrc,vUv+uTexel*vec2(1,-1)).rgb;
  c+=texture(uSrc,vUv+uTexel*vec2(-1,1)).rgb+texture(uSrc,vUv+uTexel*vec2(1,1)).rgb;
  outColor=vec4(min(c/8.,vec3(6.)),1.);
}`;

export const UP_FRAG = /* glsl */ `precision highp float;
in vec2 vUv;
layout(location=0) out vec4 outColor;
uniform sampler2D uSrc;
uniform sampler2D uAdd;
uniform vec2 uTexel;
void main(){
  vec3 c=vec3(0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    float w=float((2-abs(x))*(2-abs(y)))/16.;
    c+=texture(uSrc,vUv+uTexel*vec2(x,y)).rgb*w;
  }
  outColor=vec4(c*.72+texture(uAdd,vUv).rgb*.5,1.);
}`;

/** Full resolution: draws strokes from the distance field and lights them. */
export const COMPOSE_FRAG = /* glsl */ `precision highp float;
precision highp int;
in vec2 vUv;
layout(location=0) out vec4 outColor;
uniform sampler2D uCells;
uniform sampler2D uAtlas;
uniform sampler2D uBloom;
uniform vec2 uCell;
uniform vec2 uRes;
uniform float uFade;
void main(){
  vec2 q=gl_FragCoord.xy/uCell,id=floor(q),l=fract(q);
  vec4 c=texelFetch(uCells,ivec2(id),0);
  float g=floor(c.a+.5);
  vec2 at=(vec2(mod(g,${ATLAS_COLS}.),floor(g/${ATLAS_COLS}.))+clamp(l,.012,.988))/vec2(${ATLAS_COLS}.,${ATLAS_ROWS}.);
  float d=texture(uAtlas,at).r*.5;
  float v=max(c.r,max(c.g,c.b));
  float w=mix(.042,.092,smoothstep(.1,1.1,v)),aa=.7/uCell.x;
  float ink=g<.5?0.:1.-smoothstep(w-aa,w+aa,d);
  float halo=g<.5?0.:exp(-max(d-w,0.)*13.)*.2;
  vec3 b=texture(uBloom,gl_FragCoord.xy/uRes).rgb;
  vec3 col=c.rgb*(ink*1.12+halo)+b*.34;
  vec2 p=(vUv-.5)*vec2(1.,.9);
  col*=(1.-smoothstep(.36,.8,length(p))*.7)*uFade;
  col=col/(1.+max(max(col.r,max(col.g,col.b))-.82,0.));
  col=pow(max(col,0.),vec3(1./1.55));
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  outColor=vec4(col+(n-.5)/255.*step(.001,v+b.r+b.g),1.);
}`;
