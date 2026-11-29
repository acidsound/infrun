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
    this.halfWidth = 62;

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
    const indices = [];

    for (let r = 0; r < this.longSegs; r++) {
      for (let c = 0; c < this.latSegs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        // Outward-upward CCW winding (+Y normal)
        indices.push(a, b, d, b, e, d);
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, this.materials.terrain);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    // Reusable water strip per chunk (serves both Moss Creek and deep Cliffside Gorge river)
    const waterVerts = (this.longSegs + 1) * 2;
    const waterGeo = new THREE.BufferGeometry();
    const wPos = new Float32Array(waterVerts * 3);
    const wNorm = new Float32Array(waterVerts * 3);
    const wUv = new Float32Array(waterVerts * 2);
    const wIdx = [];
    for (let r = 0; r < this.longSegs; r++) {
      const a = r * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      wIdx.push(a, b, c, b, d, c);
    }
    for (let i = 0; i < waterVerts; i++) {
      wNorm[i * 3 + 1] = 1;
    }
    waterGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    waterGeo.setAttribute('normal', new THREE.BufferAttribute(wNorm, 3));
    waterGeo.setAttribute('uv', new THREE.BufferAttribute(wUv, 2));
    waterGeo.setIndex(wIdx);

    const waterMesh = new THREE.Mesh(waterGeo, this.materials.water);
    waterMesh.receiveShadow = true;
    waterMesh.visible = false;
    waterMesh.frustumCulled = false;
    this.scene.add(waterMesh);

    return {
      chunkIndex: -1,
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
    const uvAttr = slot.geo.getAttribute('uv');

    const wPosAttr = slot.waterGeo.getAttribute('position');
    const wUvAttr = slot.waterGeo.getAttribute('uv');
    let hasWater = false;

    const uOffsets = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      const t = (c / this.latSegs) * 2 - 1;
      const sign = Math.sign(t);
      const mag = Math.abs(t);
      // Concentrate vertex columns tightly across u in [-2.5, +2.5] for crisp carved trail lip
      uOffsets[c] = sign * (mag * 3.0 + Math.pow(mag, 3.0) * (this.halfWidth - 3.0));
    }

    for (let r = 0; r < rows; r++) {
      const s = startS + (r / this.longSegs) * this.chunkLength;
      const frame = this.trailSpline.getFrameAt(s);
      const w = frame.biomeWeights;
      const wCreek = w.z || 0;
      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;

      const isGorgeWater = wGorge > wCreek && wGorge > 0.22;
      if (wCreek > 0.12 || isGorgeWater) hasWater = true;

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

      wPosAttr.setXYZ(r * 2 + 0, frame.position.x + frame.right.x * wLeftU, wY, frame.position.z + frame.right.z * wLeftU);
      wPosAttr.setXYZ(r * 2 + 1, frame.position.x + frame.right.x * wRightU, wY, frame.position.z + frame.right.z * wRightU);
      wUvAttr.setXY(r * 2 + 0, 0, s / 4.0);
      wUvAttr.setXY(r * 2 + 1, 1, s / 4.0);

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
        // Boulder Barrens: Staggered Ecotone — ground dries to arid rocky gravel first
        if (wBarrens > 0.08 && absU > 1.35) {
          const arid = THREE.MathUtils.clamp(wBarrens * 1.15, 0, 1);
          gMask *= 1 - arid * 0.88;
          rMask = Math.max(rMask, arid * 0.85);
          bMask = Math.max(bMask, arid * 0.52);
        }
        // Cliffside Gorge: Sheer exposed dark stratified cliff walls & rocky chasm
        if (wGorge > 0.10 && absU > 1.35) {
          const cliff = THREE.MathUtils.clamp(wGorge * 1.2, 0, 1);
          gMask *= 1 - cliff * 0.92;
          rMask = Math.max(rMask, cliff * 0.45);
          bMask = Math.max(bMask, cliff * 0.95);
        }

        colAttr.setXYZ(idx, rMask, gMask, bMask);
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    slot.geo.computeVertexNormals();
    slot.mesh.visible = true;

    if (hasWater) {
      wPosAttr.needsUpdate = true;
      wUvAttr.needsUpdate = true;
      slot.waterMesh.visible = true;
    } else {
      slot.waterMesh.visible = false;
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
        this.activeChunks.set(idx, slot);
        if (this.onChunkSpawn) {
          this.onChunkSpawn({
            chunkIndex: idx,
            startS: idx * this.chunkLength,
            endS: (idx + 1) * this.chunkLength,
          });
        }
      }
    }
  }
}
