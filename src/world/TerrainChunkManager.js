import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * High-density pooled 24m PBR terrain ribbon chunks with repeating world-scaled UVs
 * for crisp normal-mapped dirt, pine needles, mossy embankments, arid gravel barrens,
 * exposed cliffside gorge rock walls, and coupled creek/gorge water strips.
 */
export class TerrainChunkManager {
  constructor(scene, trailSpline, materials, callbacks = {}) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;
    this.onChunkSpawn = callbacks.onChunkSpawn || null;
    this.onChunkRecycle = callbacks.onChunkRecycle || null;

    this.chunkLength = CONFIG.TRAIL.chunkLength;
    this.chunksAhead = CONFIG.TRAIL.chunksAhead;
    this.chunksBehind = CONFIG.TRAIL.chunksBehind;

    this.latSegs = 36;
    this.longSegs = 20;
    this.waterCrossSegs = 12; // depth-aware water silhouette across the rendered bed
    this.halfWidth = 62;

    // All LODs retain every lateral vertex on the chunk ends. Adjacent quality
    // levels therefore meet on exactly the same edge, without a T-junction.
    this.uOffsets = Float32Array.from({ length: this.latSegs + 1 }, (_, c) => {
      const t = 2 * c / this.latSegs - 1;
      return Math.sign(t) * (Math.abs(t) * 3 + Math.abs(t) ** 3 * (this.halfWidth - 3));
    });
    this.lodIndices = [1, 2, 4].map(stride => {
      const indices = [], cols = this.latSegs + 1;
      for (let r = 0; r < this.longSegs; r += stride) {
        for (let c = 0; c < this.latSegs; c++) {
          const a = r * cols + c, b = a + 1, d = a + stride * cols;
          indices.push(a, b, d, b, d + 1, d);
        }
      }
      return new THREE.Uint16BufferAttribute(indices, 1);
    });
    this.rank = 2;
    this.lastVisibilityS = -Infinity;
    this.pool = [];
    this.activeChunks = new Map();

    const poolSize = this.chunksAhead + this.chunksBehind + 3;
    for (let i = 0; i < poolSize; i++) {
      this.pool.push(this._createChunkSlot());
    }
  }

  _createChunkSlot() {
    const cols = this.latSegs + 1;
    const rows = this.longSegs + 1;
    const vertCount = cols * rows;

    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // Per-vertex ecological weight, not the viewer's biome: the approaching
    // forest retains its needle litter through the whole transition.
    geo.setAttribute('aPineDuff', new THREE.BufferAttribute(new Float32Array(vertCount), 1));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(this.lodIndices[0]);

    const mesh = new THREE.Mesh(geo, this.materials.terrain);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    mesh.frustumCulled = true;
    this.scene.add(mesh);

    // Reusable water strip per chunk (serves both Moss Creek and deep Cliffside Gorge river)
    const wCols=this.waterCrossSegs+1, waterVerts=(this.longSegs+1)*wCols;
    const waterGeo=new THREE.BufferGeometry();
    const wPos=new Float32Array(waterVerts*3), wNorm=new Float32Array(waterVerts*3),
      wUv=new Float32Array(waterVerts*2), wRiver=new Float32Array(waterVerts*3), wIdx=[];
    for(let r=0;r<this.longSegs;r++) for(let c=0;c<this.waterCrossSegs;c++){
      const a=r*wCols+c,b=a+1,d=a+wCols; wIdx.push(a,b,d,b,d+1,d);
    }
    for(let i=0;i<waterVerts;i++) wNorm[i*3+1]=1;
    waterGeo.setAttribute('position',new THREE.BufferAttribute(wPos,3));
    waterGeo.setAttribute('normal',new THREE.BufferAttribute(wNorm,3));
    waterGeo.setAttribute('uv',new THREE.BufferAttribute(wUv,2));
    waterGeo.setAttribute('aRiver',new THREE.BufferAttribute(wRiver,3));
    waterGeo.setIndex(wIdx);

    const waterMesh = new THREE.Mesh(waterGeo, this.materials.water);
    waterMesh.receiveShadow = true;
    waterMesh.visible = false;
    waterMesh.frustumCulled = true;
    this.scene.add(waterMesh);

    return {
      chunkIndex: -1,
      lod: 0,
      center: new THREE.Vector3(),
      edgeNormals: [new Float32Array(cols * 3), new Float32Array(cols * 3)],
      mesh,
      geo,
      waterMesh,
      waterGeo,
    };
  }

  _buildChunkGeometry(slot, chunkIndex) {
    slot.chunkIndex = chunkIndex;
    const startS = chunkIndex * this.chunkLength;

    const cols = this.latSegs + 1;
    const rows = this.longSegs + 1;
    const posAttr = slot.geo.getAttribute('position');
    const colAttr = slot.geo.getAttribute('color');
    const pineDuffAttr = slot.geo.getAttribute('aPineDuff');
    const uvAttr = slot.geo.getAttribute('uv');

    const wPosAttr = slot.waterGeo.getAttribute('position');
    const wUvAttr = slot.waterGeo.getAttribute('uv');
    const wRiverAttr = slot.waterGeo.getAttribute('aRiver'), wCols=this.waterCrossSegs+1;
    let hasWater = false;

    const uOffsets = this.uOffsets;
    slot.geo.setIndex(this.lodIndices[0]);
    slot.lod = 0;
    slot.center.copy(this.trailSpline.getFrameAt(startS + this.chunkLength / 2).position);

    for (let r = 0; r < rows; r++) {
      const s = startS + (r / this.longSegs) * this.chunkLength;
      const frame = this.trailSpline.getFrameAt(s);
      const w = frame.biomeWeights;
      const wCreek = w.z || 0;
      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;

      const isGorgeWater = wGorge > wCreek && wGorge > 0.22;


      let wLeftU = 3.6;
      let wRightU = 15.8;
      let wY = frame.position.y - 0.48;

      if (isGorgeWater) {
        // Deep canyon river gleaming at the bottom of the narrow Cliffside Gorge
        wLeftU = -20.5;
        wRightU = frame.isBridge ? 8.5 : -3.5;
        wY = frame.position.y - 11.4;
      } else if (frame.isBridge) {
        wLeftU = -9.5;
        wRightU = 16.5;
      }


      for (let c = 0; c < cols; c++) {
        const u = uOffsets[c];
        const absU = Math.abs(u);
        const yOff = this.trailSpline.getTerrainHeightOffset(s, u, w);

        // Drop outermost ribbon edge columns downward as a clean terrain skirt so valley edges never float in mid-air
        const skirtDrop = (c === 0 || c === cols - 1) ? -22.0 : (c === 1 || c === cols - 2) ? -6.5 : 0.0;
        const vx = frame.position.x + frame.right.x * u;
        const vy = frame.position.y + yOff + skirtDrop;
        const vz = frame.position.z + frame.right.z * u;

        const idx = r * cols + c;
        posAttr.setXYZ(idx, vx, vy, vz);
        uvAttr.setXY(idx, u / 1.6, s / 1.6);
        pineDuffAttr.setX(idx, w.x || 0);

        // Crisp separation: R = worn single-track dirt/gravel, G = mossy/grassy banks, B = exposed rock/cliff crease
        let rMask = 0;
        let gMask = 1;
        let bMask = 0;

        if (!frame.isBridge && absU <= 1.12) {
          const edge = THREE.MathUtils.clamp((absU - 0.76) / 0.36, 0, 1);
          rMask = 1 - edge;
          gMask = edge;
        }

        if (!frame.isBridge && absU >= 0.85 && absU <= 1.28) {
          bMask = 0.28 * Math.sin(((absU - 0.85) / 0.43) * Math.PI);
        }

        // Moss Creek banks
        if (wCreek > 0.15 && u > 2.8 && u < 17.5) {
          bMask = Math.max(bMask, wCreek * 0.9);
          gMask *= 1 - wCreek * 0.7;
        }
        // Sunset Ridge valley drop-off
        if (w.y > 0.25 && u < -3.0) {
          bMask = Math.max(bMask, w.y * 0.45);
        }
        // Continuous transition from packed dirt to dry gravel / canyon walls.
        // Suppress turf before the path's normal green verge begins; otherwise
        // it leaves a band of bright grass between the road and barren rock.
        const dryEdge = THREE.MathUtils.smoothstep(absU, .60, 1.02);
        const arid = THREE.MathUtils.clamp(wBarrens * dryEdge, 0, 1);
        const cliff = THREE.MathUtils.clamp(wGorge * dryEdge, 0, 1);
        gMask *= Math.max(0, 1 - arid * .99 - cliff * .99);
        rMask = Math.max(rMask, arid * .85, cliff * .45);
        bMask = Math.max(bMask, arid * .52, cliff * .95);

        colAttr.setXYZ(idx, rMask, gMask, bMask);
      }
      // Signed thickness against the actual piecewise-linear terrain row.
      // The bank need not coincide with either edge of the rectangular ribbon.
      let wet=false;
      const presence=THREE.MathUtils.smoothstep(Math.max(wCreek,wGorge),.12,.55);
      for(let c=0;c<wCols;c++){
        const f=c/this.waterCrossSegs, u=THREE.MathUtils.lerp(wLeftU,wRightU,f);
        let lo=0,hi=cols-1;
        while(hi-lo>1){
          const m=(lo+hi)>>>1;
          if(u<uOffsets[m]) hi=m; else lo=m;
        }
        const t=THREE.MathUtils.clamp((u-uOffsets[lo])/(uOffsets[hi]-uOffsets[lo]),0,1);
        const bedY=THREE.MathUtils.lerp(posAttr.getY(r*cols+lo),posAttr.getY(r*cols+hi),t);
        const k=r*wCols+c, depth=wY-bedY;
        wPosAttr.setXYZ(k,frame.position.x+frame.right.x*u,wY,frame.position.z+frame.right.z*u);
        // Metre-scaled world flow coordinates; uv.x still traces the river section.
        wUvAttr.setXY(k,f,s/4);
        wRiverAttr.setXYZ(k,depth,isGorgeWater?1:0,presence);
        if(depth>.025&&presence>.01) wet=true;
      }
      if(wet) hasWater=true;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    pineDuffAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    slot.geo.computeVertexNormals();
    slot.geo.computeBoundingSphere(); // positions are world-space and the slot is recycled
    const normals = slot.geo.attributes.normal.array;
    slot.edgeNormals[0].set(normals.subarray(0, cols * 3));
    slot.edgeNormals[1].set(normals.subarray(normals.length - cols * 3));
    this._joinEdges(this.activeChunks.get(chunkIndex - 1), slot);
    this._joinEdges(slot, this.activeChunks.get(chunkIndex + 1));
    slot.mesh.visible = true;

    if (hasWater) {
      wPosAttr.needsUpdate = true;
      wUvAttr.needsUpdate = true;
      wRiverAttr.needsUpdate = true;
      slot.waterGeo.computeBoundingSphere();
      slot.waterGeo.boundingSphere.radius += 1; // shader waves are not in the CPU positions
      slot.waterMesh.visible = true;
    } else {
      slot.waterMesh.visible = false;
    }
  }

  _joinEdges(left, right) {
    if (!left || !right) return;
    const a = left.edgeNormals[1], b = right.edgeNormals[0];
    const off = left.geo.attributes.normal.array.length - a.length;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i] + b[i], y = a[i + 1] + b[i + 1], z = a[i + 2] + b[i + 2];
      const inv = 1 / (Math.hypot(x, y, z) || 1);
      left.geo.attributes.normal.setXYZ((off + i) / 3, x * inv, y * inv, z * inv);
      right.geo.attributes.normal.setXYZ(i / 3, x * inv, y * inv, z * inv);
    }
    left.geo.attributes.normal.needsUpdate = right.geo.attributes.normal.needsUpdate = true;
  }

  // Sample the rendered ribbon, not the much higher-frequency analytic terrain.
  // Using the same diagonal as the near index buffer seats props on the actual
  // triangle, even on steep gorge walls and tightly turning trail sections.
  _seat(slot, out, s, u, sink = 0) {
    const us = this.uOffsets, cols = us.length;
    const v = THREE.MathUtils.clamp((s / this.chunkLength - slot.chunkIndex) * this.longSegs, 0, this.longSegs);
    const r = Math.min(this.longSegs - 1, Math.floor(v)), fv = v - r;
    let lo = 0, hi = cols - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >>> 1;
      if (u < us[m]) hi = m; else lo = m;
    }
    const fu = THREE.MathUtils.clamp((u - us[lo]) / (us[hi] - us[lo]), 0, 1);
    const a = r * cols + lo, b = a + 1, d = a + cols, e = d + 1;
    const p = slot.geo.attributes.position.array;
    let i0, i1, i2, w0, w1, w2;
    if (fu + fv <= 1) {
      i0 = a; i1 = b; i2 = d; w0 = 1 - fu - fv; w1 = fu; w2 = fv;
    } else {
      i0 = e; i1 = d; i2 = b; w0 = fu + fv - 1; w1 = 1 - fu; w2 = 1 - fv;
    }
    i0 *= 3; i1 *= 3; i2 *= 3;
    return out.set(
      p[i0] * w0 + p[i1] * w1 + p[i2] * w2,
      p[i0+1] * w0 + p[i1+1] * w1 + p[i2+1] * w2 - sink,
      p[i0+2] * w0 + p[i1+2] * w1 + p[i2+2] * w2
    );
  }

  setQuality(profile) {
    this.rank = THREE.MathUtils.clamp(Math.round(profile?.rank ?? 2), 0, 3);
    this.lastVisibilityS = -Infinity;
  }

  updateVisibility(playerS) {
    if (Math.abs(playerS - this.lastVisibilityS) < 1) return;
    this.lastVisibilityS = playerS;
    const pos = this.trailSpline.getFrameAt(playerS).position;
    const near = [80, 105, 140, 180][this.rank], far = near + 75;
    for (const slot of this.activeChunks.values()) {
      // Keep full rows for the whole near field, including adjacent bends.
      const d = Math.hypot(pos.x - slot.center.x, pos.z - slot.center.z);
      const lod = d > far ? 2 : d > near ? 1 : 0;
      if (lod !== slot.lod) { slot.geo.setIndex(this.lodIndices[lod]); slot.lod = lod; }
    }
  }

  update(playerS) {
    const centerIdx = Math.max(0, Math.floor(playerS / this.chunkLength));
    const minIdx = Math.max(0, centerIdx - this.chunksBehind);
    const maxIdx = centerIdx + this.chunksAhead;

    for (const [idx, slot] of this.activeChunks.entries()) {
      if (idx < minIdx || idx > maxIdx) {
        slot.mesh.visible = false;
        slot.waterMesh.visible = false;
        slot.chunkIndex = -1;
        this.activeChunks.delete(idx);
        this.pool.push(slot);
        if (this.onChunkRecycle) this.onChunkRecycle(idx);
      }
    }

    for (let idx = minIdx; idx <= maxIdx; idx++) {
      if (!this.activeChunks.has(idx)) {
        const slot = this.pool.pop();
        if (!slot) continue;
        this._buildChunkGeometry(slot, idx);
        this.lastVisibilityS = -Infinity;
        this.activeChunks.set(idx, slot);
        if (this.onChunkSpawn) {
          this.onChunkSpawn({
            chunkIndex: idx,
            seat: (out, frame, u, sink = 0) => this._seat(slot, out, frame.s, u, sink),
            startS: idx * this.chunkLength,
            endS: (idx + 1) * this.chunkLength,
          });
        }
      }
    }
  }
}
