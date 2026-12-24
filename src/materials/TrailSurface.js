import * as THREE from 'three';
import { GROUND_TILE_METRES } from './GroundTexture.js';
import { CLOUD_FIELD } from './CloudField.js';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

// The RGB vertex attribute is authored as three *masks*, never an albedo.
// Keep metre-scale trail coordinates separate from the parallax-shifted UV.
export function installTrailSurface(material, tex, quality) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uPineDuff: {value:tex.pineDuff}, uMossMap: {value: tex.mossFloor.map}, uRockMap: {value: tex.cliffRock},
      uTrailData: {value: tex.dirtTrail.surfaceMap}, uSurfaceRank: quality,
      uMeadowWeight: sharedUniforms.uMeadowWeight, uSunDir:sharedUniforms.uSunDir, uWindTime:sharedUniforms.uWindTime,
    });
    shader.vertexShader = `
      attribute float aPineDuff;
      uniform float uSurfaceRank,uWindTime;
      uniform vec3 uSunDir;
      ${CLOUD_FIELD}
      varying float vCloudSun,vPineDuff;
      varying vec3 vGroundPos;
      varying vec3 vGroundNormal;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGroundPos = (modelMatrix * vec4(transformed, 1.)).xyz;
      vGroundNormal = normalize(mat3(modelMatrix) * objectNormal);
      vPineDuff=clamp(aPineDuff,0.,1.);
      vCloudSun=1.;
      if(uSurfaceRank>=3.){
        // The deck varies on a much coarser scale than the ground mesh. Evaluate
        // its optical depth at the vertices, then interpolate cheap visibility.
        vec3 L=normalize(uSunDir);
        float rho=densityAt(cloudPoint(vGroundPos,L,.32,uWindTime))
                 +densityAt(cloudPoint(vGroundPos,L,.67,uWindTime));
        vCloudSun=exp(-min(rho*.20/max(.30,L.y),.56));
      }
    `);
    shader.fragmentShader = `
      varying float vCloudSun,vPineDuff;
      varying vec3 vGroundPos;
      varying vec3 vGroundNormal;
      uniform sampler2D uMossMap,uRockMap,uTrailData,uPineDuff;
      uniform float uSurfaceRank, uMeadowWeight;
      float trailHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float trailNoise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(trailHash(i),trailHash(i+vec2(1,0)),f.x),
                   mix(trailHash(i+vec2(0,1)),trailHash(i+1.),f.x),f.y);
      }
      // Continuous domain warp breaks the period even on the cheapest tier.
      vec2 soilWarp(vec2 p){
        vec2 a=vec2(trailNoise(p*.68+vec2(19.2,3.7)),trailNoise(p*.68+vec2(-13.4,27.5)))-.5;
        vec2 b=vec2(trailNoise(p*2.7+vec2(5.3,11.1)),trailNoise(p*2.7+vec2(17.2,-4.5)))-.5;
        return p+.57*a+.065*b;
      }
      vec2 offsetFor(vec2 corner){
        return vec2(trailHash(corner+vec2(19.1,43.7)),trailHash(corner+vec2(-7.3,71.2)));
      }
      struct SoilSamples {vec2 a,b,c;vec3 w;};
      SoilSamples soilSamples(vec2 p){
        // A skewed triangular lattice. The three contributing vertices agree
        // on each triangle edge; the opposite vertex weight and its slope vanish.
        // Unlike a random offset per floor-cell, this has no discontinuity.
        vec2 q=mat2(1.,0.,-.57735027,1.15470054)*p*1.72;
        vec2 i=floor(q),f=fract(q),a,b,c;
        vec3 w;
        if(f.x+f.y<=1.){
          a=i;b=i+vec2(1.,0.);c=i+vec2(0.,1.);
          w=vec3(1.-f.x-f.y,f.x,f.y);
        }else{
          a=i+vec2(1.,1.);b=i+vec2(0.,1.);c=i+vec2(1.,0.);
          w=vec3(f.x+f.y-1.,1.-f.x,1.-f.y);
        }
        w=max(w,vec3(0.));w*=w;w*=w;w/=max(dot(w,vec3(1.)),1.e-5);
        return SoilSamples(p+offsetFor(a),p+offsetFor(b),p+offsetFor(c),w);
      }
      vec4 soilSample(sampler2D tex,vec2 p,vec2 dx,vec2 dy){
        if(uSurfaceRank<1.)return textureGrad(tex,p,dx,dy);
        SoilSamples s=soilSamples(p);
        return s.w.x*textureGrad(tex,s.a,dx,dy)
             +s.w.y*textureGrad(tex,s.b,dx,dy)
             +s.w.z*textureGrad(tex,s.c,dx,dy);
      }
      // Independent phases reduce variance at blend centres. Restore most
      // of that attenuation about the measured material mean rather than
      // drawing a second, unrelated gravel decal or selecting a hard winner.
      vec4 soilContrast(sampler2D tex,vec2 p,vec2 dx,vec2 dy,vec4 mean){
        if(uSurfaceRank<1.)return textureGrad(tex,p,dx,dy);
        SoilSamples s=soilSamples(p);
        vec4 value=s.w.x*textureGrad(tex,s.a,dx,dy)
                  +s.w.y*textureGrad(tex,s.b,dx,dy)
                  +s.w.z*textureGrad(tex,s.c,dx,dy);
        float gain=mix(1.,inversesqrt(max(dot(s.w,s.w),.333333)),.87);
        return clamp(mean+(value-mean)*gain,0.,1.);
      }
      vec4 packedSoil(vec2 p,vec2 dx,vec2 dy){
        return soilContrast(uTrailData,p,dx,dy,vec4(.5,.5,.90,.446));
      }
      float reliefDepth(vec2 uv,vec2 dx,vec2 dy){
        return 1.-packedSoil(uv,dx,dy).a;
      }
      // All trial points use the same continuous lattice and height field as
      // the final colour, roughness and normal. No per-quadrant POM phase.
      vec2 intersectTrail(vec2 uv,vec2 extent,vec2 dx,vec2 dy,float layers){
        float z=0.,dz=1./layers,gap=reliefDepth(uv,dx,dy),last=gap;
        for(int i=0;i<9;++i){
          if(gap<=0.||float(i)>=layers)break;
          last=gap;z+=dz;gap=reliefDepth(uv-extent*z,dx,dy)-z;
        }
        float t=gap<0.?clamp(last/max(last-gap,1.e-5),0.,1.):1.;
        return uv-extent*max(0.,z-(1.-t)*dz);
      }
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 baseUv=vMapUv;
        vec2 groundUv=soilWarp(baseUv*(1.6/${GROUND_TILE_METRES.toFixed(2)})),trailUv=groundUv;
        vec2 gradX=dFdx(groundUv),gradY=dFdy(groundUv);
        vec3 dpX=dFdx(vGroundPos),dpY=dFdy(vGroundPos);
        vec3 groundN=normalize(vGroundNormal);
        vec3 toEye=cameraPosition-vGroundPos;
        float distToEye=length(toEye),detailWeight=1.-smoothstep(4.,12.,distToEye);
        vec3 eye=toEye/max(distToEye,.01);
        // At normal incidence relief produces no motion; only the oblique
        // nearby path needs an intersection search, reducing high-tier cost.
        float parallax=detailWeight*(1.-smoothstep(.72,.96,abs(dot(eye,groundN))));
        if(uSurfaceRank>=2.&&parallax>.001&&vColor.g<.72){
          vec3 n=normalize(cross(dpX,dpY));
          vec3 rX=cross(dpY,n),rY=cross(n,dpX);
          float invArea=1./max(dot(dpX,rX),1.e-9);
          vec2 dv=(dot(eye,rX)*gradX+dot(eye,rY)*gradY)*invArea;
          vec2 extent=dv*(.022*parallax*(1.-smoothstep(.2,.72,vColor.g)))/max(abs(dot(eye,n)),.30);
          trailUv=intersectTrail(groundUv,extent,gradX,gradY,uSurfaceRank>=3.?9.:5.);
        }
        vec4 soilFields=packedSoil(trailUv,gradX,gradY);
        diffuseColor*=soilContrast(map,trailUv,gradX,gradY,vec4(.093,.054,.030,1.));
      `)
      .replace('#include <color_fragment>', `
        // Both canvas albedos are sRGB textures; WebGL2 already decodes them to linear.
        vec2 mossUv=soilWarp(baseUv*.83);
        vec3 moss=soilSample(uMossMap,mossUv,dFdx(mossUv),dFdy(mossUv)).rgb;
        float macro = trailNoise(vGroundPos.xz*.10);
        float irregular = (trailNoise(vGroundPos.xz*.78)-.5)*.15;
        float coverage = clamp(vColor.g+irregular,0.,1.);
        if (uSurfaceRank >= 1. && coverage>.02 && coverage<.98) {
          // High points in the gravel break through an otherwise smooth turf transition.
          float relief = soilFields.a;
          coverage = clamp(coverage + (.48 - relief) * .31, 0., 1.);
        }
        float turf = smoothstep(.22,.78,coverage);
        float side = baseUv.x + .07*(trailNoise(vGroundPos.xz*.59)-.5);
        float tracks = 1.-smoothstep(.035,.20,abs(abs(side)-.23));
        float center = (1.-smoothstep(.0,.15,abs(side))) *
                       (.14+.20*trailNoise(vGroundPos.xz*.85));
        vec3 grass = moss * mix(vec3(.63,.78,.51), vec3(.99,1.36,.78), uMeadowWeight);
        if(vPineDuff>.005) {
          // Moss grows in pockets among warm fallen needles. Forest mask belongs
          // to the local terrain sample; a distant creek stays green while viewed from forest.
          mat2 r=mat2(.88,-.475,.475,.88);
          vec2 duv=r*(vGroundPos.xz*.93)+vec2(macro*.23);
          vec3 duff=soilSample(uPineDuff,duv,r*(dpX.xz*.93),r*(dpY.xz*.93)).rgb;
          float mossIsland=smoothstep(.50,.76,.67*macro+.33*trailNoise(vGroundPos.xz*.63));
          vec3 olive=mix(duff*vec3(.90,.97,.83), moss*vec3(.76,.49,.44), .78);
          grass=mix(grass,mix(duff*.87,olive,mossIsland*.83),vPineDuff);
        }
        // Sparse broad wear rather than stamped regular bootprints. Warm path / cool banks.
        float dry = smoothstep(.33,.82,macro);
        vec3 soil = diffuseColor.rgb * mix(vec3(1.40,1.23,.95),vec3(1.77,1.44,.98),dry)
                    + vec3(.030,.018,.008);
        soil *= mix(1., 1.08, tracks);
        soil = mix(soil, grass*.92, center*mix(.26,1.,smoothstep(.08,.6,coverage)));
        diffuseColor.rgb = mix(soil,grass,turf) * mix(.87,1.08,macro);
        float cliff = 1.-smoothstep(.47,.85,abs(groundN.y));
        if (cliff>.01) {
          vec3 stone = vec3(.17,.144,.117) * (.85+.31*macro);
          if (uSurfaceRank >= 2.) {
            // Blend all three projections; derivatives remain stable at triangle and branch edges.
            vec3 w = pow(abs(groundN),vec3(4.)); w /= max(dot(w,vec3(1.)),.001);
            vec3 p = vGroundPos*.29, x=dpX*.29, y=dpY*.29;
            vec3 rock = textureGrad(uRockMap,p.zy,x.zy,y.zy).rgb*w.x
                      + textureGrad(uRockMap,p.xz,x.xz,y.xz).rgb*w.y
                      + textureGrad(uRockMap,p.xy,x.xy,y.xy).rgb*w.z;
            float bedding = sin(vGroundPos.y*3.1 + macro*5.)*.5+.5;
            stone = rock * mix(vec3(1.18,1.10,1.03),vec3(1.53,1.28,1.05),bedding);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb,stone,cliff*.92);
        }
        diffuseColor.rgb *= 1.-vColor.b*mix(.24,.12,uMeadowWeight);
      `)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        reflectedLight.directDiffuse *= vCloudSun;
        reflectedLight.directSpecular *= vCloudSun;
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=roughness*soilFields.b;
        roughnessFactor=mix(roughnessFactor,.96,turf);
      `)
      .replace('#include <normal_fragment_maps>',`
        // Decode both slope components from the same stochastic packed field.
        // Derive the tangent frame from the smoothly warped coordinates; no
        // unrelated rotated normal decal can introduce a different tile phase.
        vec2 slope=(soilFields.rg*2.-1.)*normalScale*(1.-turf*.74)*(1.-cliff*.82);
        vec3 mapN=normalize(vec3(slope,sqrt(max(.045,1.-dot(slope,slope)))));
        mat3 groundFrame=getTangentFrame(-vViewPosition,normal,groundUv);
        normal=normalize(groundFrame*mapN);
      `);
  };
  material.customProgramCacheKey = () => 'trail-stochastic-pbr-2';
}
