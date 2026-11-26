import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

function createPRNG(seed) {
  let s = (seed * 2654435761 + 17) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function safeMerge(parts) {
  const normalized = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  return mergeGeometries(normalized);
}

/**
 * Exposed twisting 3D tree root snaking across the forest dirt trail (matching Images 2 & 3).
 */
function buildExposedRootGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.45, 0.22, -0.35),
    new THREE.Vector3(-0.75, 0.05, 0.08),
    new THREE.Vector3(-0.05, 0.075, -0.12),
    new THREE.Vector3(0.68, 0.04, 0.16),
    new THREE.Vector3(1.4, 0.18, 0.02),
  ]);
  const main = new THREE.TubeGeometry(curve, 18, 0.055, 7, false);

  const fork = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.35, 0.05, 0.02),
    new THREE.Vector3(0.15, 0.035, 0.34),
    new THREE.Vector3(0.65, 0.01, 0.55),
  ]);
  const branch = new THREE.TubeGeometry(fork, 10, 0.032, 6, false);

  return safeMerge([main, branch]);
}

/**
 * Craggy alpine granite boulder.
 */
function buildCraggyBoulderGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.68, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1.0 + 0.18 * Math.sin(x * 5.2 + z * 3.7) + 0.12 * Math.cos(y * 6.4 - x * 4.1);
    pos.setXYZ(i, x * n, y * n * 0.72, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fallen mossy forest log.
 */
function buildFallenLogGeometry() {
  const log = new THREE.CylinderGeometry(0.16, 0.21, 3.8, 8);
  log.rotateZ(Math.PI / 2);
  log.translate(0, 0.12, 0);
  return log;
}

/**
 * Rustic natural timber footbridge section for Moss Creek.
 */
function buildBridgeSectionGeo() {
  const parts = [];
  const deck = new THREE.BoxGeometry(3.2, 0.14, 3.0);
  deck.translate(0, 0.02, 0);
  parts.push(deck);

  for (const sx of [-1.55, 1.55]) {
    const post = new THREE.CylinderGeometry(0.06, 0.07, 1.02, 6);
    post.translate(sx, 0.5, 0);
    parts.push(post);
    const rail = new THREE.CylinderGeometry(0.045, 0.045, 3.0, 6);
    rail.rotateX(Math.PI / 2);
    rail.translate(sx, 0.94, 0);
    parts.push(rail);
  }
  return safeMerge(parts);
}

const CAPS = {
  root: 26,
  boulder: 14,
  megaBoulder: 4,
  log: 6,
  bridge: 9,
};

/**
 * Pooled realistic trailside landmarks: exposed 3D tree roots across the dirt path,
 * craggy mossy boulders, fallen logs, and rustic timber footbridges.
 */
export class LandmarksManager {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;

    this.geos = {
      root: buildExposedRootGeometry(),
      boulder: buildCraggyBoulderGeometry(),
      log: buildFallenLogGeometry(),
      bridge: buildBridgeSectionGeo(),
    };

    this.pool = [];
    this.activeSlots = new Map();
    const poolSize = CONFIG.TRAIL.chunksAhead + CONFIG.TRAIL.chunksBehind + 3;
    for (let i = 0; i < poolSize; i++) {
      this.pool.push(this._createSlot());
    }
  }

  _makeInstanced(geo, mat, count, castShadow = true, receiveShadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.count = 0;
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  _createSlot() {
    return {
      root: this._makeInstanced(this.geos.root, this.materials.bark, CAPS.root, false, true),
      boulder: this._makeInstanced(this.geos.boulder, this.materials.rock, CAPS.boulder, true, true),
      megaBoulder: this._makeInstanced(this.geos.boulder, this.materials.rock, CAPS.megaBoulder, true, true),
      log: this._makeInstanced(this.geos.log, this.materials.bark, CAPS.log, true, true),
      bridge: this._makeInstanced(this.geos.bridge, this.materials.woodBridge, CAPS.bridge, true, true),
    };
  }

  spawnChunk({ chunkIndex, startS, endS }) {
    const slot = this.pool.pop();
    if (!slot) return;
    this.activeSlots.set(chunkIndex, slot);

    const rand = createPRNG(chunkIndex * 47 + 19);
    const dummy = new THREE.Object3D();

    let nRoot = 0;
    let nBoulder = 0;
    let nMegaBoulder = 0;
    let nLog = 0;
    let nBridge = 0;

    // 1. Timber footbridge for Moss Creek
    for (let s = startS; s < endS && nBridge < CAPS.bridge; s += 3.0) {
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) {
        const yaw = Math.atan2(-f.tangent.x, -f.tangent.z);
        dummy.position.copy(f.position);
        dummy.rotation.set(-f.pitch, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slot.bridge.setMatrixAt(nBridge++, dummy.matrix);
      }
    }

    // 2. Exposed twisting 3D tree roots crossing diagonally from the mossy banks
    for (let i = 0; i < 12 && nRoot < CAPS.root; i++) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const density = f.biomeWeights.x * 0.92 + f.biomeWeights.z * 0.6 + f.biomeWeights.y * 0.12;
      if (rand() > density) continue;

      const side = rand() < 0.5 ? -1 : 1;
      const lat = side * (0.45 + rand() * 1.15);
      const y = f.position.y + this.trailSpline.getTerrainHeightOffset(s, lat, f.biomeWeights);
      const yaw = Math.atan2(-f.tangent.x, -f.tangent.z) + side * (0.35 + rand() * 0.95);
      dummy.position.set(f.position.x + f.right.x * lat, y - 0.04, f.position.z + f.right.z * lat);
      dummy.rotation.set(-f.pitch * 0.5, yaw, (rand() - 0.5) * 0.14);
      dummy.scale.set(0.65 + rand() * 0.75, 0.65 + rand() * 0.45, 0.7 + rand() * 0.8);
      dummy.updateMatrix();
      slot.root.setMatrixAt(nRoot++, dummy.matrix);
    }

    // 3. Craggy mossy boulders along banks
    for (let i = 0; i < 8 && nBoulder < CAPS.boulder; i++) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (1.85 + rand() * 12.0);
      const y = f.position.y + this.trailSpline.getTerrainHeightOffset(s, u, f.biomeWeights);
      dummy.position.set(f.position.x + f.right.x * u, y - 0.14, f.position.z + f.right.z * u);
      dummy.rotation.set(rand() * 2, rand() * 6, rand() * 2);
      dummy.scale.set(0.55 + rand() * 1.0, 0.45 + rand() * 0.65, 0.55 + rand() * 1.0);
      dummy.updateMatrix();
      slot.boulder.setMatrixAt(nBoulder++, dummy.matrix);
    }

    // 4. Dramatic large rocky outcrops / mega boulders for geological variation
    for (let i = 0; i < 3 && nMegaBoulder < CAPS.megaBoulder; i++) {
      if (rand() > 0.65) continue;
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (4.8 + rand() * 16.0);
      const y = f.position.y + this.trailSpline.getTerrainHeightOffset(s, u, f.biomeWeights);
      dummy.position.set(f.position.x + f.right.x * u, y - 0.55, f.position.z + f.right.z * u);
      dummy.rotation.set((rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4);
      dummy.scale.set(2.4 + rand() * 2.8, 1.8 + rand() * 2.4, 2.2 + rand() * 2.6);
      dummy.updateMatrix();
      slot.megaBoulder.setMatrixAt(nMegaBoulder++, dummy.matrix);
    }

    // 5. Fallen mossy logs
    for (let i = 0; i < 3 && nLog < CAPS.log; i++) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge || f.biomeWeights.x < 0.3) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (3.2 + rand() * 7.5);
      const y = f.position.y + this.trailSpline.getTerrainHeightOffset(s, u, f.biomeWeights);
      dummy.position.set(f.position.x + f.right.x * u, y - 0.06, f.position.z + f.right.z * u);
      dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.12);
      dummy.scale.setScalar(0.8 + rand() * 0.5);
      dummy.updateMatrix();
      slot.log.setMatrixAt(nLog++, dummy.matrix);
    }

    slot.root.count = nRoot;
    slot.boulder.count = nBoulder;
    slot.megaBoulder.count = nMegaBoulder;
    slot.log.count = nLog;
    slot.bridge.count = nBridge;

    for (const key of Object.keys(slot)) {
      slot[key].instanceMatrix.needsUpdate = true;
      slot[key].visible = slot[key].count > 0;
    }
  }

  recycleChunk(chunkIndex) {
    const slot = this.activeSlots.get(chunkIndex);
    if (!slot) return;
    for (const key of Object.keys(slot)) {
      slot[key].count = 0;
      slot[key].visible = false;
    }
    this.activeSlots.delete(chunkIndex);
    this.pool.push(slot);
  }
}
