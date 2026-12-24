import * as THREE from 'three';

const directionalHook='getDirectionalLightInfo( directionalLight, directLight );';
const blendChunk=THREE.ShaderChunk.lights_fragment_begin.replace(directionalHook,directionalHook+`
  // Only the two sun cascades light this landscape. Weights sum to one even off-shadow.
  #if ( UNROLLED_LOOP_INDEX == 0 )
    directLight.color *= 1.0 - smoothstep(15.0, 24.0, vViewPosition.z);
  #elif ( UNROLLED_LOOP_INDEX == 1 )
    directLight.color *= smoothstep(15.0, 24.0, vViewPosition.z);
  #endif
`);

// The two directional lights have equal colour/intensity; they must remain the only suns,
// in near/far traversal order. No global ShaderChunk modification. Material wind/terrain
// and custom-program-cache hooks are composed and restored rather than replaced by CSM.
export class TrailShadows {
  constructor(scene,sun) {
    this.scene=scene;this.sun=sun;this.hooks=new Map();
    this.far=new THREE.DirectionalLight();this.far.castShadow=true;this.far.visible=false;
    this.far.shadow.mapSize.set(1536,1536);this.far.shadow.bias=-0.00034;this.far.shadow.normalBias=0.045;
    scene.add(this.far,this.far.target);this.enabled=false;this.pacerModel=null;
    this.right=new THREE.Vector3();this.up=new THREE.Vector3();this.target=new THREE.Vector3();
    this.eye=new THREE.Vector3();this.fwd=new THREE.Vector3();
  }
  prepare(root) {
    root?.traverse(obj=>{
      if(!obj.isMesh)return;
      for(const mat of Array.isArray(obj.material)?obj.material:[obj.material]){
        if(!mat || !(mat.isMeshStandardMaterial||mat.isMeshPhongMaterial||mat.isMeshLambertMaterial||mat.isMeshToonMaterial)||this.hooks.has(mat))continue;
        const before=mat.onBeforeCompile,keyFn=mat.customProgramCacheKey;
        const key=keyFn.call(mat);
        this.hooks.set(mat,{before,keyFn});
        mat.onBeforeCompile=function(shader,renderer){
          before.call(this,shader,renderer);
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',blendChunk);
        };
        mat.customProgramCacheKey=()=>key+':trail-cascade-v1';
        mat.needsUpdate=true;
      }
    });
  }
  setEnabled(on) {
    if(on===this.enabled)return;
    this.enabled=on;this.far.visible=on;
    if(on)this.prepare(this.scene);
    else {
      for(const [mat,{before,keyFn}] of this.hooks){mat.onBeforeCompile=before;mat.customProgramCacheKey=keyFn;mat.needsUpdate=true;}
      this.hooks.clear();this.pacerModel=null;
      this.far.shadow.map?.dispose();this.far.shadow.map=null;
    }
  }
  update(camera,dir,player,extent,pacerModel){
    // Camera matrices are current *before* placing cascades, even on a just-warped XR/desktop rig.
    camera.getWorldPosition(this.eye);camera.getWorldDirection(this.fwd);
    this.right.set(dir.z,0,-dir.x).normalize();this.up.crossVectors(dir,this.right).normalize();
    const place=(light,radius,reach)=>{
      const step=2*radius/light.shadow.mapSize.x;
      const x=this.target.dot(this.right),y=this.target.dot(this.up);
      this.target.addScaledVector(this.right,Math.round(x/step)*step-x);
      this.target.addScaledVector(this.up,Math.round(y/step)*step-y);
      const cam=light.shadow.camera;
      if(cam.right!==radius||cam.far!==reach*2){
        Object.assign(cam,{left:-radius,right:radius,bottom:-radius,top:radius,near:0.5,far:reach*2});
        cam.updateProjectionMatrix();
      }
      light.target.position.copy(this.target);light.position.copy(this.target).addScaledVector(dir,reach);
    };
    if(!this.enabled){
      this.target.copy(player).addScaledVector(this.fwd,7);
      place(this.sun,extent,66);return;
    }
    if(pacerModel!==this.pacerModel){this.prepare(pacerModel);this.pacerModel=pacerModel;}
    this.far.color.copy(this.sun.color);this.far.intensity=this.sun.intensity;
    const tangent=Math.tan(THREE.MathUtils.degToRad(camera.fov*0.5))/camera.zoom;
    // Each bounding sphere encloses all corners of its slice at any camera heading.
    for(let i=0;i<2;i++){
      const lo=i?15:camera.near,hi=i?95:24,mid=(lo+hi)*0.5;
      const radius=Math.ceil(Math.hypot((hi-lo)*0.5,tangent*hi*Math.hypot(1,camera.aspect)))+1;
      this.target.copy(this.eye).addScaledVector(this.fwd,mid);
      place(i?this.far:this.sun,radius,radius+42);
    }
  }
}
