// Run from tests/world-geometry.html; no active XR session or audio output is needed.
export async function verifyWorldGeometry() {
 const T=await import('three'), {TrailSpline}=await import('../src/world/TrailSpline.js');
 const {FoliageManager}=await import('../src/world/FoliageManager.js'),{LandmarksManager}=await import('../src/world/LandmarksManager.js'),{TerrainChunkManager}=await import('../src/world/TerrainChunkManager.js');
 const {createPBRMaterials}=await import('../src/materials/PBRMaterials.js');
 const mat=createPBRMaterials(null), scene=new T.Scene(), tr=new TrailSpline(), t0=performance.now();
 const f=new FoliageManager(scene,tr,mat), l=new LandmarksManager(scene,tr,mat);
 const init=performance.now()-t0;
 const terrain=new TerrainChunkManager(scene,tr,mat,{onChunkSpawn:info=>{f.spawnChunk(info);l.spawnChunk(info);},onChunkRecycle:i=>{f.recycleChunk(i);l.recycleChunk(i);}});
 let checks=0; const ok=(v,k)=>{if(!v)throw Error(k);checks++};
 function digest(m) {let h=0x811c9dc5; const f32=m.instanceMatrix.array, b=new Uint8Array(f32.buffer,f32.byteOffset,(m.userData.fullCount??m.count)*64);for(const v of b) h=Math.imul(h^v,0x01000193);return h>>>0;}
 const atlas = f.treeViews?.map(({material,geo})=>{const data=material.map.image.data; let alpha=0; for(let j=3;j<data.length;j+=4) if(data[j])alpha++;
  ok(alpha>0&&alpha<data.length/4,'impostor transparency');return {tri:geo.index.count/3,coverage:(alpha*4/data.length).toFixed(3)};});
 let first, rowReports=[], maxSeam=0,maxNormalSeam=0;
 const isBase=!f.setQuality;
 const meadow=verifyMeadowTreeGeometry(T,f,ok);
 for(const s of [48,...[5,1,3,4,2].map(z=>tr.getSegmentStartS(z)+32),48,22000,48]) {
   const t=performance.now(); terrain.update(s); const ms=performance.now()-t;
   const maps=new Set([f.activeSlots.size,l.activeSlots.size,terrain.activeChunks.size]);ok(maps.size===1,'slot counts');
   if(!isBase) for(const [i,slot] of terrain.activeChunks) {
     const b=terrain.activeChunks.get(i+1);
     if(b){const n=terrain.latSegs+1,off=n*terrain.longSegs;
       for(let c=0;c<n;c++){for(const [name,stat] of [['position',0],['normal',1]]) {
          const a=slot.geo.attributes[name],z=b.geo.attributes[name],dv=Math.hypot(a.getX(c+off)-z.getX(c),a.getY(c+off)-z.getY(c),a.getZ(c+off)-z.getZ(c));
          if(stat)maxNormalSeam=Math.max(maxNormalSeam,dv);else maxSeam=Math.max(maxSeam,dv);
          ok(dv<1e-5,'chunk seam '+name);
       }}
     }
     const row=3,c=12,fu=.23,fv=.31,cols=terrain.latSegs+1;const ss=(i+(row+fv)/terrain.longSegs)*terrain.chunkLength;
     const uu=terrain.uOffsets[c]*(1-fu)+terrain.uOffsets[c+1]*fu;
     const gt=terrain._seat(slot,new T.Vector3(),ss,uu,0),a=slot.geo.attributes.position,bx=row*cols+c;
     const ex=new T.Vector3().fromBufferAttribute(a,bx).multiplyScalar(1-fu-fv).addScaledVector(new T.Vector3().fromBufferAttribute(a,bx+1),fu).addScaledVector(new T.Vector3().fromBufferAttribute(a,bx+cols),fv);
     ok(gt.distanceTo(ex)<1e-6,'triangle grounding');
     const bnd=slot.geo.boundingSphere;
     ok(isFinite(bnd.radius)&&bnd.radius>0,'terrain sphere');
   }
   let tier=[];
   for(const rank of isBase?[3]:[0,1,2,3]) {
    if(!isBase)for(const manager of [f,l,terrain]) {manager.setQuality({rank});manager.updateVisibility(s);}
    let draws=0,tris=0, fullTrees=0, proxyTrees=0;
    for(const obj of scene.children){if(!obj.visible || obj.count===0) continue;
      const prim=Math.min(obj.geometry.index?.count??obj.geometry.attributes.position.count,obj.geometry.drawRange.count)/3*(obj.isInstancedMesh?obj.count:1);
      draws++;tris+=prim;
      if(!isBase&&obj.isInstancedMesh){ok(obj.frustumCulled,'disabled culling');const bs=obj.boundingSphere;
       const local=obj.geometry.boundingSphere;const m=new T.Matrix4();
       for(const j of [0,obj.count-1]){obj.getMatrixAt(j,m);const s=local.clone().applyMatrix4(m);ok(bs.center.distanceTo(s.center)+s.radius <= bs.radius+.03,'pooled bounds');}
      }
    }
    if(!isBase) for(const sl of f.activeSlots.values()) for(let v=0;v<f.treeViews.length;v++){
      const [t,le]=f._treePair(sl,v),fa=sl['treeView'+v];
      ok(t.count===le.count&&t.count+fa.count===t.userData.fullCount,'missing/duplicate LOD');
      if(v>=3)ok(le.geometry.index===le.geometry.userData.lodIndexes[Math.min(2,rank)],'meadow tier geometry');
      if(t.userData.fullCount){
        const m1=new T.Matrix4(),m2=new T.Matrix4(),m3=new T.Matrix4();
        for(let j=0;j<t.userData.fullCount;j++){
          t.getMatrixAt(j,m1);le.getMatrixAt(j,m2);fa.getMatrixAt(t.userData.fullCount-j-1,m3);
          ok(m1.equals(m2)&&m1.equals(m3),'tree transform correspondence');
        }
      }
      fullTrees+=t.count;proxyTrees+=fa.count;
    }
    if(tier.length)ok(tris>=tier[tier.length-1].tris,'nonmonotonic tier triangles s='+s+' tier='+rank);
    tier.push({rank,tris,draws,fullTrees,proxyTrees});
   }
   const digest48=s===48?digest(f.activeSlots.get(2).spruceTrunk0):null;
   if(s===48){if(first!==undefined)ok(first===digest48,'nondeterministic respawn');first=digest48;}
   rowReports.push({s,buildMs:Math.round(ms),tiers:tier});
 }
 return {r:T.REVISION,checks,initMs:Math.round(init),atlas,meadow,maxSeam,maxNormalSeam,rows:rowReports};
}

// Validate the actual generated meshes, not only the procedural control points.
function verifyMeadowTreeGeometry(T,f,ok) {
 const signatures=[],stats=[];
 const crownInfo=(g,idx)=> {
  const p=g.attributes.position; const weld=[],map=new Map();
  for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(n=>Math.round(n*1e6)).join(',');if(!map.has(k))map.set(k,map.size);weld.push(map.get(k))}
  const vertices=new Set(),edges=new Map(),adj=new Map(),abc=[new T.Vector3(),new T.Vector3(),new T.Vector3()],c=new T.Vector3(),b=new T.Vector3();let vol=0;
  const link=(i,j)=>{if(!adj.has(i))adj.set(i,new Set());adj.get(i).add(j)};
  for(let i=0;i<idx.count;i+=3){
   const ids=[0,1,2].map(j=>idx.getX(i+j)),w=ids.map(j=>weld[j]);
   ids.forEach((id,j)=>abc[j].fromBufferAttribute(p,id));
   ok(new Set(w).size===3,'collapsed triangle','mesh');ok(b.subVectors(abc[1],abc[0]).cross(c.subVectors(abc[2],abc[0])).lengthSq()>1e-12,'zero area triangle','mesh');
   vol+=abc[0].dot(b.crossVectors(abc[1],abc[2]))/6;
   for(let j=0;j<3;j++){const x=w[j],y=w[(j+1)%3],k=x<y?x+','+y:y+','+x;edges.set(k,(edges.get(k)||0)+1);vertices.add(x);vertices.add(y);link(x,y);link(y,x)}
  }
  const start=vertices.values().next().value,seen=new Set([start]),stack=[start];
  while(stack.length){for(const j of adj.get(stack.pop())??[]) if(!seen.has(j)){seen.add(j);stack.push(j)}}
  ok(seen.size===vertices.size,'disconnected crown','mesh');ok([...edges.values()].every(e=>e===2),'open/nonmanifold crown edge','mesh');
  ok(vertices.size-edges.size+idx.count/3===2,'not genus zero','mesh');ok(vol>0,'inverted crown','mesh');
  return {triangles:idx.count/3,volume:+vol.toFixed(2)};
 };
 const ray=new T.Raycaster(),dir=new T.Vector3(.91,.22,.35).normalize(),mat=new T.MeshBasicMaterial({side:T.DoubleSide});
 for(let v=0;v<f.geos.broadleafCanopies.length;v++){
  const g=f.geos.broadleafCanopies[v],tr=f.geos.broadleafTrunks[v],p=tr.attributes.position;g.computeBoundingBox();
  signatures.push([g.boundingBox.min.toArray(),g.boundingBox.max.toArray()].flat().map(n=>n.toFixed(3)).join(','));
  const parts=[],segments=[{long:10,rad:8}];for(let i=0;i<[6,6,5,7][v];i++){segments.push({long:5,rad:5});if(i%2===0)segments.push({long:3,rad:4})}
  let offset=0;
  for(const seg of segments){
    const centers=[],radii=[];
    for(let r=0;r<=seg.long;r++){
      const points=[];
      for(let c=0;c<seg.rad;c++){const i=offset+(Math.min(r,seg.long-1)*seg.rad+c)*6+(r===seg.long?2:0);points.push(new T.Vector3().fromBufferAttribute(p,i))}
      const center=points.reduce((o,n)=>o.add(n),new T.Vector3()).divideScalar(points.length);
      centers.push(center);radii.push(Math.min(...points.map(x=>x.distanceTo(center))));
    }
    const start=centers[0],end=centers.at(-1);
    if(parts.length){
      // Verify root center is within actual previously emitted tube rings,
      // not merely coincident with the abstract parent spline.
      let margin=-1e9;
      for(const part of parts)for(let j=0;j<part.centers.length-1;j++){
        const a=part.centers[j],b=part.centers[j+1],d=b.clone().sub(a),t=T.MathUtils.clamp(start.clone().sub(a).dot(d)/d.lengthSq(),0,1);
        const radius=T.MathUtils.lerp(part.radii[j],part.radii[j+1],t);
        margin=Math.max(margin,radius-start.distanceTo(a.clone().addScaledVector(d,t)));
      }
      ok(margin>0,'unattached branch '+v+' '+parts.length+' '+margin,'bones');
    }
    parts.push({centers,radii,end});
    offset+=seg.long*seg.rad*6;
  }
  ok(offset===p.count,'wood vertex layout','bones');
  const levels=g.userData.lodIndexes.map(idx=>{
    g.setIndex(idx);const info=crownInfo(g,idx);
    const mesh=new T.Mesh(g,mat);mesh.updateMatrixWorld();
    for(const part of parts){ray.set(part.end,dir);const hits=ray.intersectObject(mesh,false);const count=new Set(hits.map(h=>Math.round(h.distance*1e5))).size;ok(count%2===1,'wood tip outside canopy '+v+' '+JSON.stringify(part.end.toArray()),'bones')}
    return info;
  });
  g.setIndex(g.userData.lodIndexes[2]);
  // Each directional atlas silhouette should be an unbroken component. 8-neighbor
  // connectivity tolerates the diagonal of a subpixel branch in the baked view.
  const tex=f.treeViews[v+3].material.map, {data,width,height}=tex.image;
  let silhouettes=[];
  for(let k=0;k<2;k++){
    const w=width/2, seen=new Uint8Array(w*height),comp=[];let n=0;
    const solid=i=>data[((Math.floor(i/w)*width)+(i%w)+k*w)*4+3]>0;
    for(let i=0;i<seen.length;i++){
      if(!solid(i)||seen[i])continue;seen[i]=1;const st=[i];let size=0;
      while(st.length){const j=st.pop();size++;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const x=j%w+dx,y=Math.floor(j/w)+dy,i2=y*w+x;if(x<0||x>=w||y<0||y>=height||i2===j||seen[i2]||!solid(i2))continue;seen[i2]=1;st.push(i2)}}
      n+=size;comp.push(size);
    }
    const ratio=Math.max(...comp)/n;ok(comp.length===1,'detached atlas mass '+v+' '+ratio,'atlas'); silhouettes.push({components:comp.length,mainRatio:+ratio.toFixed(5)});
  }
  stats.push({variant:v,levels,woodPieces:parts.length,silhouettes});
 }
 ok(new Set(signatures).size===f.geos.broadleafCanopies.length,'same archetype bounds','mesh');
 mat.dispose();
 return stats;
}
