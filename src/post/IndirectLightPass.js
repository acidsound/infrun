import * as THREE from 'three';

// One low-resolution lighting buffer: rgb = local one-bounce color estimate, a = accessibility.
// No world-space cache or rays outside the current view. Reject sky, background edges and
// surfaces beyond a metric radius; the composite separately tests depth at upsample taps.
const vertexShader = `
varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
`;
export class IndirectLightPass {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(1,1, {
      type:THREE.HalfFloatType, minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, depthBuffer:false
    });
    this.scene=new THREE.Scene(); this.camera=new THREE.Camera();
    const u=this.uniforms={
      colorTex:{value:null}, depthTex:{value:null}, invProjection:{value:new THREE.Matrix4()},
      texel:{value:new THREE.Vector2()}, projY:{value:1},
      projection:{value:new THREE.Matrix4()}, lightVS:{value:new THREE.Vector3()}, taps:{value:6}, bounce:{value:false},
    };
    this.material=new THREE.ShaderMaterial({
      toneMapped:false,depthTest:false,depthWrite:false,uniforms:u,vertexShader,
      fragmentShader:`
      uniform sampler2D colorTex,depthTex;
      uniform mat4 invProjection, projection;
      uniform vec3 lightVS;
      uniform vec2 texel;
      uniform float projY;
      uniform int taps;
      uniform bool bounce;
      varying vec2 vUv;
      vec3 posAt(vec2 uv){
        vec4 p=invProjection*vec4(uv*2.-1.,texture2D(depthTex,uv).r*2.-1.,1.);
        return p.xyz/p.w;
      }
      void main(){
        vec3 p=posAt(vUv);
        if(-p.z>85.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
        vec3 dxR=posAt(vUv+vec2(texel.x,0.))-p, dxL=p-posAt(vUv-vec2(texel.x,0.));
        vec3 dyU=posAt(vUv+vec2(0.,texel.y))-p, dyD=p-posAt(vUv-vec2(0.,texel.y));
        vec3 n=cross(abs(dxR.z)<abs(dxL.z)?dxR:dxL,abs(dyU.z)<abs(dyD.z)?dyU:dyD);
        n*=inversesqrt(max(1.e-9,dot(n,n))); if(dot(n,-p)<0.)n=-n;
        const float radius=0.95;
        vec2 uvRad=clamp(projY*radius/max(0.5,-p.z)*0.5,texel.y*2.,0.12)*vec2(texel.x/texel.y,1.);
        // Fixed pattern in view coordinates; no random frame-to-frame jitter in a moving camera.
        float occ=0.; vec3 irradiance=vec3(0.);
        for(int i=0;i<12;i++){
          if(i>=taps) break;
          float f=float(i)+0.5, a=f*2.39996323;
          vec2 uv=vUv+vec2(cos(a),sin(a))*uvRad*sqrt(f/float(taps));
          if(any(lessThanEqual(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))continue;
          vec3 delta=posAt(uv)-p;
          float dist=length(delta);
          float contribution=max(0.,dot(n,delta)/max(dist,0.001)-0.10)*
              smoothstep(0.01,0.09,dist)*(1.-smoothstep(radius*0.24,radius,dist));
          occ+=contribution;
          if(bounce)irradiance+=min(texture2D(colorTex,uv).rgb,vec3(1.6))*contribution;
        }
        // Short view-space ray toward the actual sun. A depth match must fall within
        // a thin slab; misses/backfaces/off-screen samples never darken the surface.
        float contact=0.;
        if(bounce && dot(n,lightVS)>0.04 && -p.z<22.){
          for(int j=1;j<=5;j++){
            float t=0.046*float(j*j);
            vec3 ray=p+n*0.022+lightVS*t;
            vec4 clip=projection*vec4(ray,1.);
            vec2 uv=(clip.xy/clip.w)*0.5+0.5;
            if(clip.w<=0. || any(lessThanEqual(uv,vec2(0.))) || any(greaterThanEqual(uv,vec2(1.))))break;
            float gap=posAt(uv).z-ray.z;
            if(gap>0.022 && gap<0.055+0.075*t){
              contact=0.15*(1.-smoothstep(8.,22.,-p.z))*(1.-t*0.35); break;
            }
          }
        }
        float fade=1.-smoothstep(42.,85.,-p.z);
        gl_FragColor=vec4(irradiance*(0.38*fade/float(taps)),(1.-contact)*(1.-min(0.38,occ*(1.55*fade/float(taps)))));
      }`
    });
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);mesh.frustumCulled=false;this.scene.add(mesh);
  }
  render(renderer,source,camera,rank,sun){
    const factor=rank===3?0.5:0.4;
    const w=Math.max(1,Math.ceil(source.width*factor)),h=Math.max(1,Math.ceil(source.height*factor));
    this.rt.setSize(w,h);
    const u=this.uniforms;
    u.colorTex.value=source.texture;u.depthTex.value=source.depthTexture;
    u.projection.value.copy(camera.projectionMatrix);
    u.lightVS.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    u.invProjection.value.copy(camera.projectionMatrixInverse);u.projY.value=camera.projectionMatrix.elements[5];
    u.texel.value.set(1/source.width,1/source.height);
    u.taps.value=rank===3?12:6;u.bounce.value=rank===3;
    renderer.setRenderTarget(this.rt);renderer.render(this.scene,this.camera);
  }
}

// GPU-only metering. A 4×4 stratified log-average over the centre of the HDR image updates
// one texel, exponentially smoothed in exposure space and limited to ±0.45 EV. Never readPixels.
export class ExposureMeter {
  constructor(){
    this.targets=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{
      type:THREE.HalfFloatType, minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, depthBuffer:false
    }));
    this.index=0;this.initial=true;this.previousTime=null;
    this.scene=new THREE.Scene();this.camera=new THREE.Camera();
    this.u={src:{value:null},prev:{value:null},alpha:{value:1.0}};
    this.material=new THREE.ShaderMaterial({
      depthTest:false,depthWrite:false,toneMapped:false,uniforms:this.u,vertexShader,
      fragmentShader:`uniform sampler2D src,prev;uniform float alpha;
      void main() {
        float l=0.;
        for(int y=0;y<4;y++)for(int x=0;x<4;x++){
          vec2 uv=vec2(0.12,0.18)+(vec2(float(x),float(y))+0.5)*vec2(0.76,0.64)/4.;
          l+=log2(max(0.006,dot(texture2D(src,uv).rgb,vec3(0.2126,0.7152,0.0722))));
        }
        float target=clamp(log2(0.23)-l/16.,-0.45,0.45);
        float old=texture2D(prev,vec2(0.5)).r;
        gl_FragColor=vec4(mix(old,target,alpha),0.,0.,1.);
      }`
    });
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);mesh.frustumCulled=false;this.scene.add(mesh);
  }
  update(renderer,source,time){
    const next=1-this.index;
    this.u.src.value=source.texture;this.u.prev.value=this.targets[this.index].texture;
    this.u.alpha.value=this.initial?1:1-Math.exp(-Math.min(0.20,Math.max(0,time-this.previousTime))*1.3);
    this.previousTime=time;this.initial=false;this.index=next;
    renderer.setRenderTarget(this.targets[next]);renderer.render(this.scene,this.camera);
    return this.targets[next].texture;
  }
}
