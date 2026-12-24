import * as THREE from 'three';
import { sharedUniforms as shared } from '../shaders/SharedUniforms.js';

// Seamless two-channel slope field. The texture has true mipmaps so the distant
// canyon still has broad ripple structure while subpixel shimmer is filtered.
function makeRipples(){
  const n=128, value=new Float32Array(n*n), b=new Uint8Array(n*n*4);
  let state=0x918e15; const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const layer=(k)=>{
    const a=Float32Array.from({length:k*k},random);
    return (x,y)=>{
      const u=x*k/n,v=y*k/n,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j,
        t=fx*fx*(3-2*fx),z=fy*fy*(3-2*fy),l=j*k,r=((j+1)%k)*k,w=(i+1)%k;
      return (a[l+i]*(1-t)+a[l+w]*t)*(1-z)+(a[r+i]*(1-t)+a[r+w]*t)*z;
    };
  };
  const a=layer(9),c=layer(19),d=layer(37);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)value[y*n+x]=.58*a(x,y)+.28*c(x,y)+.14*d(x,y);
  const at=(x,y)=>value[((y+n)%n)*n+(x+n)%n];
  const enc=v=>Math.round(127.5+127.5*THREE.MathUtils.clamp(v,-1,1));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4;
    b[i]=enc((at(x+1,y)-at(x-1,y))*5.4);
    b[i+1]=enc((at(x,y+1)-at(x,y-1))*5.4);
    b[i+2]=Math.round(value[y*n+x]*255);b[i+3]=255;
  }
  const t=new THREE.DataTexture(b,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}
function makeFlowMap(){
  const n=64,b=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n,v=(y+.5)/n,a=2*Math.PI,i=(y*n+x)*4;
    const bend=Math.sin(a*u)*Math.cos(a*v)+.35*Math.sin(2*a*u+.7)*Math.sin(2*a*v);
    const speed=.28+.62*Math.sin(Math.PI*u)**2+.07*Math.sin(a*v);
    b[i]=Math.round(127.5+54*bend);b[i+1]=Math.round(255*speed);b[i+2]=0;b[i+3]=255;
  }
  const t=new THREE.DataTexture(b,n,n);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;return t;
}
export function createRiverSurface(probe, quality){
  const h=probe?.image?.height,w=probe?.image?.width;
  const defines=(w&&h&&probe.mapping===THREE.CubeUVReflectionMapping)?{
    ENVMAP_TYPE_CUBE_UV:1,CUBEUV_TEXEL_WIDTH:(1/w).toPrecision(10),
    CUBEUV_TEXEL_HEIGHT:(1/h).toPrecision(10),CUBEUV_MAX_MIP:(Math.log2(h)-2).toFixed(1)
  }:{};
  return new THREE.ShaderMaterial({
    name:'River surface',transparent:true,depthWrite:false,forceSinglePass:true,side:THREE.DoubleSide,defines,
    uniforms:{
      uTime:shared.uTime,uSunDir:shared.uSunDir,uSunColor:shared.uSunColor,uHazeColor:shared.uHazeColor,
      uMeadowWeight:shared.uMeadowWeight,uIsXR:shared.uIsXR,uSurfaceRank:quality,
      uProbe:{value:probe},uFlow:{value:makeFlowMap()},uRipples:{value:makeRipples()},
      uReflection:{value:null},uReflectMatrix:{value:new THREE.Matrix4()},
      uReflectActive:{value:0},uReflectPlane:{value:0},uReflectOrigin:{value:new THREE.Vector3()}
    },
    vertexShader:`
      attribute vec3 aRiver;
      varying vec2 vUv;varying vec3 vPos,vRiver;
      uniform float uTime,uSurfaceRank;
      void gerstner(inout vec3 p,vec2 x,vec2 d,float k,float a,float q){
        float f=k*dot(d,x)-sqrt(9.81*k)*uTime;
        p+=vec3(q*a*d.x*cos(f),a*sin(f),q*a*d.y*cos(f));
      }
      void main(){
        vUv=uv;vRiver=aRiver;vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        vec2 anchor=p.xz;float a=smoothstep(.04,.45,aRiver.x);
        if(uSurfaceRank>=1.){
          gerstner(p,anchor,normalize(vec2(.25,.97)),.84,.026*a,.45);
          if(uSurfaceRank>=2.) gerstner(p,anchor,normalize(vec2(-.63,.77)),.58,.015*a,.38);
        }
        vPos=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      #include <common>
      #include <cube_uv_reflection_fragment>
      varying vec2 vUv;varying vec3 vPos,vRiver;
      uniform float uTime,uIsXR,uSurfaceRank,uMeadowWeight;
      uniform vec3 uSunDir,uSunColor,uHazeColor,uReflectOrigin;
      uniform float uReflectActive,uReflectPlane;
      uniform mat4 uReflectMatrix;
      uniform sampler2D uProbe,uFlow,uRipples,uReflection;
      float hashW(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+34.45);return fract(p.x*p.y);}
      float noiseW(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hashW(i),hashW(i+vec2(1,0)),f.x),mix(hashW(i+vec2(0,1)),hashW(i+1.),f.x),f.y);
      }
      vec2 riverSlope(vec2 p,vec2 flow,float phase){
        vec2 uv=p-flow*phase;
        vec2 a=texture2D(uRipples,uv).rg*2.-1.;
        return a;
      }
      // Two advected phases preserve detail without an abrupt reset.
      vec2 flowing(vec2 p,vec2 v,float phase){
        float a=fract(phase),b=fract(phase+.5),w=abs(2.*a-1.);
        return mix(riverSlope(p,v,a),riverSlope(p,v,b),w);
      }
      vec3 cobbleAt(vec2 p){
        vec2 n=floor(p),f=fract(p);float best=4.,second=4.,id=.5;
        for(int j=-1;j<=1;++j)for(int i=-1;i<=1;++i){
          vec2 g=vec2(i,j),o=vec2(hashW(n+g),hashW(n+g+37.2))*.8+.1;
          vec2 d=g+o-f;float ds=dot(d,d);
          if(ds<best){second=best;best=ds;id=o.x;}else if(ds<second)second=ds;
        }
        return vec3(sqrt(best),id,sqrt(second)-sqrt(best));
      }
      void main(){
        float depth=vRiver.x;
        vec3 V=normalize(cameraPosition-vPos),L=normalize(uSunDir);
        float dist=length(cameraPosition-vPos), riverType=vRiver.y;
        vec2 p=vPos.xz;
        // Different cascades retain medium-scale waves in a distant canyon.
        float time=uTime*mix(.78,1.27,riverType);
        vec2 flow=texture2D(uFlow,vec2(vUv.x,vUv.y*.063)).rg;
        flow=vec2((flow.x-.5)*.24,.20+flow.y*.34);
        float phase=time*.38;
        mat2 rot=mat2(.84,-.54,.54,.84);
        vec2 p1=p*.27,p2=rot*p*.77;
        vec2 coarse=texture2D(uRipples,p1+vec2(-time*.032,time*.074)).rg*2.-1.;
        vec2 medium=flowing(p2,flow,phase);
        vec2 slope=coarse*.34+transpose(rot)*medium*.21;
        if(uSurfaceRank>=1.){
          mat2 r2=mat2(.70,.714,-.714,.70);
          slope+=transpose(r2)*(texture2D(uRipples,r2*p*1.63+vec2(time*.14,-time*.23)).rg*2.-1.)*.13;
        }
        if(uSurfaceRank>=3.) slope+=(texture2D(uRipples,p*2.8+vec2(-time*.41,time*.35)).rg*2.-1.)*.065;
        vec3 geo=normalize(cross(dFdx(vPos),dFdy(vPos)));if(geo.y<0.)geo=-geo;
        vec3 N=normalize(geo+vec3(slope.x,0.,slope.y)*mix(.9,1.14,riverType));
        float ndv=max(.025,dot(N,V));vec3 R=reflect(-V,N);
        // Preserve cool water at grazing angles and compress reflected solar radiance
        // separately from the small, high-contrast specular highlights. Avoid white plaster.
        vec3 horiz=mix(vec3(.24,.31,.31),vec3(.30,.39,.41),uMeadowWeight);
        vec3 top=mix(vec3(.049,.195,.29),vec3(.084,.255,.34),uMeadowWeight);
        vec3 reflected=mix(horiz,top,smoothstep(-.03,.42,R.y));
        #ifdef ENVMAP_TYPE_CUBE_UV
          if(uSurfaceRank>=2.){
            vec3 sampled=max(textureCubeUV(uProbe,R,.15).rgb,vec3(0.));
            sampled=sampled/(1.+max(max(sampled.r,sampled.g),sampled.b)*.90);
            vec3 coolSky=sampled*vec3(.55,.82,1.);
            reflected=mix(reflected,coolSky,.32);
          }
        #endif
        if(uReflectActive>.5){
          vec4 clip=uReflectMatrix*vec4(vPos,1.);
          vec2 tex=clip.xy/max(clip.w,.001);
          tex+=vec2(slope.x,-slope.y)*mix(.044,.018,clamp(dist/40.,0.,1.));
          float border=min(min(tex.x,tex.y),min(1.-tex.x,1.-tex.y));
          float valid=smoothstep(.012,.075,border)*(1.-smoothstep(.28,.86,abs(vPos.y-uReflectPlane)))*
                      (1.-smoothstep(21.,52.,length(vPos.xz-uReflectOrigin.xz)))*
                      (1.-smoothstep(6.,8.,abs(cameraPosition.y-vPos.y)))*step(.001,clip.w);
          if(valid>.001){
            vec3 mirror=max(texture2D(uReflection,clamp(tex,vec2(.004),vec2(.996))).rgb,vec3(0.));
            mirror=mirror/(1.+max(max(mirror.r,mirror.g),mirror.b)*.52);
            reflected=mix(reflected,mirror*vec3(.78,.94,1.),valid*.86);
          }
        }
        vec3 refraction=refract(-V,N,1./1.333);
        vec2 bed=p+refraction.xz*(min(depth,3.)/max(.28,-refraction.y));
        vec3 sediment=mix(vec3(.105,.108,.067),vec3(.31,.26,.16),noiseW(bed*2.15));
        // Pebbles and bright caustic web are visible on real shallows, never
        // stretched uniformly across the deep channel.
        float shallow=1.-smoothstep(.24,1.6,depth);
        if(uSurfaceRank>=1.&&shallow>.001&&dist<54.){
          vec3 cobble=cobbleAt(bed*3.1);
          sediment*=mix(.49,1.22,1.-smoothstep(.13,.48,cobble.x))*mix(.81,1.12,cobble.y);
          if(uSurfaceRank>=2.){
            vec2 q=bed*2.7+vec2(time*.11,-time*.18)+slope*.21;
            float a=abs(sin(dot(q,vec2(2.3,1.3)))+sin(dot(q,vec2(-1.4,2.7))));
            float b=abs(sin(dot(q,vec2(2.0,-2.9))+.8)+cos(dot(q,vec2(.7,2.1))+time*.31));
            float c=(1.-smoothstep(.025,.21,a))*(.50+.5*(1.-smoothstep(.08,.53,b)));
            sediment+=uSunColor*c*.23*shallow*(1.-smoothstep(22.,54.,dist));
          }
        }
        vec3 attenuation=exp(-vec3(.99,.48,.37)*max(depth,0.)/max(.52,-refraction.y));
        vec3 deep=mix(vec3(.015,.102,.095),vec3(.022,.103,.123),riverType);
        vec3 body=mix(deep,sediment,attenuation);
        float fresnel=.0204+.9796*pow(1.-ndv,5.);
        // Rough water reflects a distribution of microfacets, not a coherent plane.
        float reflectWeight=clamp(fresnel*.94+.045,.06,.89);
        vec3 col=mix(body,reflected,reflectWeight);
        vec3 H=normalize(L+V);
        float nD=max(dot(N,H),0.0);
        float inv=mix(48.,91.,1.-smoothstep(45.,105.,dist));
        float spark=pow(nD,inv)*1.28+pow(nD,22.)*.09;
        // Limit sun glints on far, strongly compressed screen footprints, but retain
        // spatial contrast in the medium-frequency filtered ripple field above.
        float glintVisibility=mix(.47,1.,smoothstep(.25,.58,max(N.y,.1)))*(.55+.45*noiseW(p*.68+vec2(time*.16,-time*.25)));
        col+=uSunColor*spark*glintVisibility;
        float wetEdge=smoothstep(.018,.10,depth)*(1.-smoothstep(.13,.35,depth));
        float foamNoise=texture2D(uRipples,p*.36+vec2(time*.14,-time*.22)).b;
        float edgeFoam=wetEdge*smoothstep(.50,.68,foamNoise);
        float riffle=smoothstep(.71,.86,noiseW(p*.37+vec2(time*.04,-time*.09)));
        float foam=clamp(edgeFoam*.53+riffle*smoothstep(.52,.67,foamNoise)*mix(.27,.43,riverType),0.,.77);
        col=mix(col,vec3(.67,.76,.73)+uSunColor*.11,foam);
        col=mix(col,uHazeColor*.62,(1.-exp(-dist*.004))*.58);
        float opacity=smoothstep(.003,.075,depth)*vRiver.z;
        if(opacity<.006)discard;
        if(uIsXR>.5){vec3 x=col;col=pow(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2));}
        gl_FragColor=vec4(col,opacity*mix(.72,.99,smoothstep(.015,.32,depth)));
      }`
  });
}
