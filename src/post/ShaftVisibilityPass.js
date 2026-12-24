import * as THREE from 'three';

const vertexShader = `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
function makePass(uniforms,fragmentShader,type=THREE.UnsignedByteType) {
  const target=new THREE.WebGLRenderTarget(1,1,{
    type,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false
  });
  const scene=new THREE.Scene(),camera=new THREE.Camera();
  const mat=new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);quad.frustumCulled=false;scene.add(quad);
  return {target,scene,camera,uniforms};
}

/**
 * Screen-space crepuscular visibility, not a per-pixel binary-depth ray march.
 * Rasterizing the mask at low resolution with fractional coverage before integrating it
 * prevents sparse sky decisions from turning distant stems into screen-aligned columns.
 * Both passes are linearly filtered; no coarse hash bins, time noise or temporal history.
 * This remains a camera-dependent lens/air approximation, not world-space volumetrics.
 */
export class ShaftVisibilityPass {
  constructor(){
    this.coverage=makePass({depth:{value:null},cell:{value:new THREE.Vector2()}},`
      uniform sampler2D depth;
      uniform vec2 cell;
      varying vec2 vUv;
      void main(){
        float open=0.;
        // Integrate a fixed 4x4 set across this low-resolution texel's actual footprint.
        for(int j=0;j<4;j++)for(int i=0;i<4;i++){
          vec2 p=clamp(vUv+((vec2(float(i),float(j))+.5)/4.-.5)*cell,vec2(0.),vec2(1.));
          open+=step(.999999,texture2D(depth,p).r);
        }
        gl_FragColor=vec4(vec3(open*(1./16.)),1.);
      }`);
    this.field=makePass({
      coverage:{value:this.coverage.target.texture},maskTexel:{value:new THREE.Vector2()},
      sun:{value:new THREE.Vector2()},samples:{value:24}
    },`
      uniform sampler2D coverage;
      uniform vec2 maskTexel,sun;
      uniform int samples;
      varying vec2 vUv;
      float openAt(vec2 p){
        // Never clamp light from outside the view into the image; the continuous
        // half-texel falloff also stops the viewport edge becoming a straight shaft.
        vec2 edge=smoothstep(vec2(0.),maskTexel*1.5,min(p,1.-p));
        return texture2D(coverage,clamp(p,vec2(0.),vec2(1.))).r*edge.x*edge.y;
      }
      void main(){
        vec2 ray=sun-vUv;
        vec2 rayPixels=ray/maskTexel;
        vec2 tangent=vec2(-rayPixels.y,rayPixels.x)/max(length(rayPixels),.001);
        float sum=0.;
        for(int i=0;i<32;i++){
          if(i>=samples)break;
          float t=(float(i)+.5)/float(samples);
          vec2 p=mix(vUv,sun,t);
          // Midpoint quadrature of a small cone, with a bounded cross-ray footprint.
          // Interpolation in a prefiltered coverage texture keeps light continuous
          // even when an entire sample falls on a far subpixel branch.
          vec2 extent=tangent*maskTexel*(1.1+2.2*t);
          float coverage=.5*openAt(p)+.25*(openAt(p-extent)+openAt(p+extent));
          sum+=coverage*exp(-1.64*t);
        }
        gl_FragColor=vec4(vec3(sum/float(samples)),1.);
      }`,THREE.HalfFloatType);
  }
  get texture(){return this.field.target.texture;}
  release(){this.coverage.target.setSize(1,1);this.field.target.setSize(1,1);}
  render(renderer,source,rank,sun){
    const cw=Math.max(8,Math.ceil(source.width/10)),ch=Math.max(8,Math.ceil(source.height/10));
    const fw=Math.max(1,Math.ceil(source.width/4)),fh=Math.max(1,Math.ceil(source.height/4));
    const a=this.coverage,b=this.field;
    a.target.setSize(cw,ch);a.uniforms.cell.value.set(1/cw,1/ch);a.uniforms.depth.value=source.depthTexture;
    renderer.setRenderTarget(a.target);renderer.render(a.scene,a.camera);
    b.target.setSize(fw,fh);b.uniforms.maskTexel.value.set(1/cw,1/ch);b.uniforms.sun.value.copy(sun);
    b.uniforms.samples.value=rank===1?16:rank===2?24:32;
    renderer.setRenderTarget(b.target);renderer.render(b.scene,b.camera);
  }
}
