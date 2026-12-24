import * as THREE from 'three';

// A single local planar capture for the river's nearest reach. The river follows
// a sloped spline, so this is intentionally not a claim of a globally coplanar
// mirror. Far/height-mismatched fragments blend back to the sky approximation.
export class RiverReflection {
  constructor(material){
    this.u=material.uniforms;
    this.target=null;this.camera=new THREE.PerspectiveCamera();
    this.lastS=-Infinity;this.lastRank=-1;this.frame=0;
    this.position=new THREE.Vector3();this.forward=new THREE.Vector3();
    this.up=new THREE.Vector3();this.rotation=new THREE.Quaternion();
    this.plane=new THREE.Plane();this.clip=new THREE.Vector4();this.q=new THREE.Vector4();
    this.normal=new THREE.Vector3(0,1,0);
    this.bias = new THREE.Matrix4().set( .5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1 );
    this.nearPoint=new THREE.Vector3();this.lastPosition=new THREE.Vector3();this.candidate=new THREE.Vector3();
    this.look=new THREE.Quaternion();this.lastLook=new THREE.Quaternion();
    this.rendered=0;this.active=false;
    this.frustum=new THREE.Frustum();this.matrix=new THREE.Matrix4();
  }
  disable(){
    this.u.uReflectActive.value=0;this.active=false;this.lastRank=-1;
  }
  update(renderer,scene,camera,terrain,playerS,rank){
    // Never render a non-stereo reflection inside an immersive XR framebuffer.
    if(rank<2||renderer.xr.isPresenting||this.u.uIsXR.value>.5){this.disable();return;}
    camera.updateMatrixWorld();
    this.position.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldQuaternion(this.look);
    this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    let best=Infinity,planeY=0;
    const wet=[];
    for(const slot of terrain.activeChunks.values()){
      if(!slot.waterMesh.visible)continue;
      wet.push(slot.waterMesh);
      if(!this.frustum.intersectsObject(slot.waterMesh))continue;
      if(Math.abs((slot.chunkIndex+.5)*terrain.chunkLength-playerS)>68)continue;
      const a=slot.waterGeo.attributes.position, d=slot.waterGeo.attributes.aRiver;
      // Inspect wet geometry, not the player's biome or the centre of a dry ribbon.
      for(let i=0;i<a.count;i+=2){
        if(d.getX(i)<.24||d.getZ(i)<.5)continue;
        const dy=this.position.y-a.getY(i);
        if(dy<=.16)continue;
        const dx=this.position.x-a.getX(i),dz=this.position.z-a.getZ(i);
        const dist=dx*dx+dz*dz+dy*dy*.42;
        if(dist<best){
          this.candidate.set(a.getX(i),a.getY(i),a.getZ(i));
          if(!this.frustum.containsPoint(this.candidate))continue;
          best=dist;planeY=this.candidate.y;this.nearPoint.copy(this.candidate);
        }
      }
    }
    // Select the relevant visible reach BEFORE the height cutoff. Otherwise a
    // high gorge lookout could capture a much farther uphill reach, although
    // almost all the visible river is well below the useful mirror range.
    if(best>47*47||this.position.y-planeY>8.){this.disable();return;}
    const interval=rank===3?3:6;
    const mustCapture=!this.active||this.lastRank!==rank||Math.abs(this.lastS-playerS)>6||
      Math.abs(this.u.uReflectPlane.value-planeY)>.30||this.position.distanceToSquared(this.lastPosition)>4||
      this.lastLook.angleTo(this.look)>.11;
    if(!mustCapture&&++this.frame%interval)return;
    const w=rank===3?512:320,h=Math.max(96,Math.round(w/camera.aspect));
    if(!this.target)this.target=new THREE.WebGLRenderTarget(w,h,{
      type:THREE.HalfFloatType, minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
      depthBuffer:true, stencilBuffer:false
    });
    else if(this.target.width!==w||this.target.height!==h)this.target.setSize(w,h);
    const v=this.camera;v.position.copy(this.position);v.position.y=2*planeY-this.position.y;
    camera.getWorldDirection(this.forward);camera.getWorldQuaternion(this.rotation);
    this.forward.reflect(this.normal).add(v.position);
    v.up.set(0,1,0).applyQuaternion(this.rotation).reflect(this.normal);
    v.lookAt(this.forward);v.near=camera.near;v.far=camera.far;
    v.fov=camera.fov;v.aspect=camera.aspect;v.updateProjectionMatrix();v.updateMatrixWorld();
    // Eric Lengyel's oblique clip plane: the reflected view sees only terrain
    // above the local water plane. A depth bias prevents shoreline leaks.
    this.plane.setFromNormalAndCoplanarPoint(this.normal,this.nearPoint).applyMatrix4(v.matrixWorldInverse);
    const clip=this.clip.set(this.plane.normal.x,this.plane.normal.y,this.plane.normal.z,this.plane.constant);
    const m=v.projectionMatrix.elements;
    this.q.set((Math.sign(clip.x)+m[8])/m[0],(Math.sign(clip.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    const den=clip.dot(this.q);
    if(Math.abs(den)<1e-6){this.disable();return;}
    clip.multiplyScalar(2/den);
    m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+1-.0008;m[14]=clip.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    this.u.uReflectMatrix.value.copy(this.bias).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // Restore every altered render flag. Main's shadow pass must remain the
    // authority; do not regenerate sun cascades for this low-res view.
    const old=renderer.getRenderTarget(),shadowAuto=renderer.shadowMap.autoUpdate;
    const shadowNeeds=renderer.shadowMap.needsUpdate,autoClear=renderer.autoClear;
    const oldXr=renderer.xr.enabled;
    wet.forEach(o=>o.visible=false);
    renderer.xr.enabled=false; renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
    renderer.autoClear=true;
    try{
      renderer.setRenderTarget(this.target);
      renderer.render(scene,v);
    }finally{
      renderer.setRenderTarget(old);
      renderer.autoClear=autoClear;renderer.xr.enabled=oldXr;
      renderer.shadowMap.autoUpdate=shadowAuto; renderer.shadowMap.needsUpdate=shadowNeeds;
      wet.forEach(o=>o.visible=true);
    }
    this.u.uReflection.value=this.target.texture;
    this.u.uReflectActive.value=1;this.u.uReflectPlane.value=planeY;
    this.u.uReflectOrigin.value.copy(this.nearPoint);
    this.lastS=playerS;this.lastRank=rank;this.lastPosition.copy(this.position);this.lastLook.copy(this.look);
    this.active=true;this.rendered++;
  }
}
