import * as THREE from 'three';
import { CLOUD_FIELD } from '../materials/CloudField.js';
import { sharedUniforms } from './SharedUniforms.js';

// Clear air and one bounded moving cloud deck; no external HDRI and no
// per-frame cubemap update. Both the scene and its radiance capture use this dome.
export class PhysicalSunsetSky {
  constructor() {
    const material = new THREE.ShaderMaterial({
      name:'Sunset atmosphere',side:THREE.BackSide,depthWrite:false,fog:false,
      uniforms:{
        uWindTime:sharedUniforms.uWindTime,uSunDir:sharedUniforms.uSunDir,
        uSunColor:sharedUniforms.uSunColor,uHazeColor:sharedUniforms.uHazeColor,
        uMeadowWeight:sharedUniforms.uMeadowWeight,uIsXR:sharedUniforms.uIsXR,
        uSkyRank:{value:1}
      },
      vertexShader:`
        varying vec3 vDir;
        void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader:`
        uniform float uWindTime,uMeadowWeight,uIsXR,uSkyRank;
        uniform vec3 uSunDir,uSunColor,uHazeColor;
        varying vec3 vDir;
        ${CLOUD_FIELD}
        // Optical depth in scale heights, with horizon air mass bounded for a finite atmosphere.
        float airMass(float y){return inversesqrt(max(y,0.)*max(y,0.)+.0036);}
        vec3 daylight(vec3 d,vec3 s){
          float mu=clamp(dot(d,s),-1.,1.), h=max(d.y,0.);
          vec3 rayleigh=vec3(.063,.134,.246);
          float aerosol=mix(.059,.038,uMeadowWeight);
          vec3 extinction=rayleigh+vec3(aerosol);
          vec3 T=exp(-extinction*airMass(h));
          vec3 sunT=exp(-extinction*airMass(s.y)*.60);
          float phaseR=.75*(1.+mu*mu);
          float g=.77;
          float phaseM=(1.-g*g)/pow(max(.04,1.+g*g-2.*g*mu),1.5);
          vec3 source=(rayleigh*phaseR + vec3(aerosol*phaseM)) / extinction;
          vec3 scatter=(1.-T)*source*sunT;
          // Sky and lower haze supply the hemispherical base outside the single scatter term.
          vec3 horizon=mix(vec3(.64,.41,.245),vec3(.69,.62,.49),uMeadowWeight);
          vec3 high=mix(vec3(.05,.205,.32),vec3(.085,.29,.47),uMeadowWeight);
          vec3 sky=mix(horizon,high,smoothstep(-.018,.40,d.y));
          sky+=scatter*mix(.23,.42,smoothstep(.01,.38,h));
          // Real angular solar radius (~0.27 deg), with an analytic pixel footprint for VR.
          float theta=acos(mu);
          float pixel=clamp(fwidth(theta),.0005,.008);
          float disc=1.-smoothstep(.00465-pixel,.00465+pixel,theta);
          return sky+sunT*disc*3.8;
        }
        void main(){
          vec3 dir=normalize(vDir),sun=normalize(uSunDir); float y=dir.y;
          vec3 sky=daylight(dir,sun);
          if(y>.025 && uSkyRank>=1.){
            // Infinite angular layer, metres cancel in this normalized representation.
            float iy=1./max(.09,y);
            vec2 base=cloudPoint(cameraPosition,dir,.5,uWindTime).xz;
            float band=smoothstep(.025,.14,y)*(1.-smoothstep(.72,.98,y));
            float forward=max(dot(dir,sun),0.);
            vec3 belly=mix(vec3(.23,.265,.30),vec3(.39,.44,.48),uMeadowWeight);
            vec3 rim=mix(vec3(.78,.76,.69),vec3(1.,.79,.56),pow(forward,3.));
            if(uSkyRank>=3. && band>0.){
              // Six samples through a finite thickness, with a sample toward the
              // sun for local self-shadowing; not a full weather/froxel simulation.
              float T=1.; vec3 ins=vec3(0.);
              for(int i=0;i<6;++i){
                float z=(float(i)+.5)/6.;
                vec3 p=cloudPoint(cameraPosition,dir,z,uWindTime);
                float rho=densityAt(p);
                if(rho>.005){
                  float shadow=densityAt(p+sun*vec3(.18,.38,.18));
                  float a=1.-exp(-rho*min(iy,4.)*.58);
                  ins+=T*a*mix(rim,belly,clamp(shadow*1.35+.18,0.,1.)); T*=1.-a;
                }
              }
              sky=mix(sky,sky*T+ins,band*.85);
            }else{
              float shape=cloudShape(base);
              float density=smoothstep(.52,.76,shape);
              float lit=.65-.40*density;
              if(uSkyRank>=2.) lit=clamp(.54+(shape-cloudShape(base+sun.xz*.19)) * 3.,.12,.93);
              sky=mix(sky,mix(belly,rim,lit),density*band*.73);
            }
          }
          if (y<0.) sky=mix(sky,uHazeColor*.40,(1.-smoothstep(-.19,.01,y))*.76);
          if(uIsXR>.5){
            vec3 x=sky*.94;
            sky=pow(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2));
          }
          gl_FragColor=vec4(sky,1.);
        }`
    });
    this.mesh=new THREE.Mesh(new THREE.SphereGeometry(720,48,24),material);
    this.mesh.frustumCulled=false;
    // Render after opaque terrain and trees: hidden sky pixels do not run the cloud shader.
    this.mesh.renderOrder=1000;
    this._probe=null;
  }
  setQuality(profile){this.mesh.material.uniforms.uSkyRank.value=THREE.MathUtils.clamp(profile?.rank??1,0,3);}
  bakeEnvironment(renderer){
    const pmrem=new THREE.PMREMGenerator(renderer), scene=new THREE.Scene();
    const capture=new THREE.Mesh(this.mesh.geometry,this.mesh.material);
    capture.scale.setScalar(.01); // radius 7.2 m, safely inside the cube camera's far plane
    scene.add(capture);
    const old=this._probe;
    try{this._probe=pmrem.fromScene(scene,.015,.1,20);}
    finally{pmrem.dispose();}
    old?.dispose();
    return this._probe.texture;
  }
  update(cameraWorldPos){if(cameraWorldPos)this.mesh.position.copy(cameraWorldPos);}
}
