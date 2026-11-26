import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

function createPRNG(seed) {
  let s = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function safeMerge(parts) {
  const normalized = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  return mergeGeometries(normalized);
}

function buildSpruceTrunkGeometry() {
  const parts = [];
  const main = new THREE.CylinderGeometry(0.08, 0.34, 16.5, 8);
  main.translate(0, 8.25, 0);
  parts.push(main);

  const flare = new THREE.CylinderGeometry(0.32, 0.54, 1.4, 8);
  flare.translate(0, 0.65, 0);
  parts.push(flare);

  return safeMerge(parts);
}

/**
 * Curved, drooping 3D spruce bough sprays across 10 staggered whorls.
 */
function buildSpruceCanopyGeometry() {
  const parts = [];
  const tiers = 10;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const y = 2.4 + frac * 13.5;
    const radius = THREE.MathUtils.lerp(3.15, 0.68, Math.pow(frac, 0.85));
    const branches = t === tiers - 1 ? 4 : 6;
    for (let b = 0; b < branches; b++) {
      const ang = (b / branches) * Math.PI * 2 + t * 0.72;
      const card = new THREE.PlaneGeometry(radius * 1.4, radius * 1.65, 2, 2);
      card.translate(0, radius * 0.72, 0);

      // Arched downward droop under gravity
      const pos = card.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const py = pos.getY(v);
        const u = THREE.MathUtils.clamp(py / (radius * 1.5), 0, 1);
        pos.setZ(v, -u * u * radius * 0.34);
      }
      card.computeVertexNormals();

      card.rotateX(Math.PI * 0.36 + (t % 2) * 0.06);
      card.rotateZ((b % 2 === 0 ? 1 : -1) * 0.14);
      card.rotateY(ang);
      card.translate(0, y, 0);
      parts.push(card);
    }
  }
  return safeMerge(parts);
}

function buildFernRosetteGeometry() {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + (i % 2) * 0.18;
    const frond = new THREE.PlaneGeometry(0.48, 0.95, 1, 3);
    frond.translate(0, 0.475, 0);
    const pos = frond.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const u = y / 0.95;
      pos.setZ(v, u * u * 0.34);
    }
    frond.computeVertexNormals();
    frond.rotateX(0.55 + (i % 2) * 0.18);
    frond.rotateY(ang);
    parts.push(frond);
  }
  return safeMerge(parts);
}

function buildWildGrassGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(0.85, 0.95, 1, 1);
    p.translate(0, 0.475, 0);
    p.rotateY((i * Math.PI) / 3);
    parts.push(p);
  }
  return safeMerge(parts);
}

/**
 * Rich multi-plane hillside woodland bush cluster (matching uploaded ridge photo).
 */
function buildWoodlandBushGeometry() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const card = new THREE.PlaneGeometry(0.95, 0.92, 1, 1);
    card.translate(0, 0.44, 0);
    card.rotateX(0.32 + (i % 2) * 0.22);
    card.rotateY(ang);
    parts.push(card);
  }
  return safeMerge(parts);
}

const CAPS = {
  spruce: 38,
  fern: 60,
  grass: 340,
  shrub: 54,
  flowers: 140,
};

const PASTEL_FLOWER_PALETTE = [
  new THREE.Color('#d94b3d'), // Poppy crimson-coral
  new THREE.Color('#a99ee0'), // Pastel lavender
  new THREE.Color('#8cbce0'), // Pastel sky forget-me-not
  new THREE.Color('#eee6cc'), // Soft butter-cream chamomile
  new THREE.Color('#e3a6ba'), // Delicate blush pink
  new THREE.Color('#a4cfb8'), // Soft mint-sage blossom
];

function smoothstep(e0, e1, x) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pooled instanced photorealistic forest trees, ferns, dense trail-edge backlit grass,
 * and woodland bushes. Only opaque spruce trunks cast shadows for maximum VR/Desktop FPS.
 */
export class FoliageManager {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;

    this.geos = {
      spruceTrunk: buildSpruceTrunkGeometry(),
      spruceCanopy: buildSpruceCanopyGeometry(),
      fern: buildFernRosetteGeometry(),
      grass: buildWildGrassGeometry(),
      shrub: buildWoodlandBushGeometry(),
    };

    this.pool = [];
    this.activeSlots = new Map();
    const poolSize = CONFIG.TRAIL.chunksAhead + CONFIG.TRAIL.chunksBehind + 3;
    for (let i = 0; i < poolSize; i++) {
      this.pool.push(this._createSlot());
    }
  }

  _makeInstanced(geo, mat, count, castShadow = false, receiveShadow = true) {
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
      spruceTrunk: this._makeInstanced(this.geos.spruceTrunk, this.materials.bark, CAPS.spruce, true, true),
      spruceCanopy: this._makeInstanced(this.geos.spruceCanopy, this.materials.spruceFoliage, CAPS.spruce, false, true),
      fern: this._makeInstanced(this.geos.fern, this.materials.fern, CAPS.fern, false, true),
      grass: this._makeInstanced(this.geos.grass, this.materials.wildGrass, CAPS.grass, false, true),
      shrub: this._makeInstanced(this.geos.shrub, this.materials.woodlandBush, CAPS.shrub, false, true),
      flowers: this._makeInstanced(this.geos.grass, this.materials.wildflowers, CAPS.flowers, false, true),
    };
  }

  spawnChunk({ chunkIndex, startS, endS }) {
    const slot = this.pool.pop();
    if (!slot) return;
    this.activeSlots.set(chunkIndex, slot);

    const rand = createPRNG(chunkIndex + 307);
    const dummy = new THREE.Object3D();
    const span = endS - startS;

    let nSpruce = 0;
    let nFern = 0;
    let nGrass = 0;
    let nShrub = 0;
    let nFlowers = 0;

    // 1. Dense trail-edge backlit grasses + pastel poppies & wildflowers
    for (let i = 0; i < CAPS.grass; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;

      const w = frame.biomeWeights;
      const clearing = smoothstep(0.42, 0.82, Math.sin(s * 0.022 + 1.1));
      const side = rand() < 0.5 ? -1 : 1;
      const isVerge = i < CAPS.grass * 0.6;
      const u = side * (isVerge ? 1.12 + rand() * 2.48 : 3.6 + Math.pow(rand(), 1.3) * 11.0);
      if (w.z > 0.25 && u > 2.8 && u < 16.5) continue;

      const y = frame.position.y + this.trailSpline.getTerrainHeightOffset(s, u, w);
      dummy.position.set(
        frame.position.x + frame.right.x * u,
        y - 0.04,
        frame.position.z + frame.right.z * u
      );
      const lean = isVerge ? -side * (0.08 + rand() * 0.14) : 0;
      dummy.rotation.set(0, rand() * Math.PI * 2, lean);
      const sc = 0.65 + rand() * 0.85;
      dummy.scale.set(sc, sc * (0.75 + rand() * 0.75), sc);
      dummy.updateMatrix();

      slot.grass.setMatrixAt(nGrass++, dummy.matrix);

      // Poppies & pastel wildflowers thrive along clearings, ridge slopes, and trail verges
      const flowerChance = 0.28 + clearing * 0.35 + w.y * 0.25;
      if (nFlowers < CAPS.flowers && rand() < flowerChance) {
        const fSc = 0.55 + rand() * 0.65;
        dummy.scale.set(fSc, fSc * (0.8 + rand() * 0.5), fSc);
        dummy.updateMatrix();
        slot.flowers.setMatrixAt(nFlowers, dummy.matrix);
        const col = PASTEL_FLOWER_PALETTE[Math.floor(rand() * PASTEL_FLOWER_PALETTE.length)];
        slot.flowers.setColorAt(nFlowers, col);
        nFlowers++;
      } else if (nFern < CAPS.fern && rand() < (w.x * 0.24 + w.z * 0.28 + 0.04)) {
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.75 + rand() * 0.55);
        dummy.updateMatrix();
        slot.fern.setMatrixAt(nFern++, dummy.matrix);
      } else if (nShrub < CAPS.shrub && rand() < (w.x * 0.22 + w.y * 0.26 + 0.06)) {
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.8 + rand() * 0.85);
        dummy.updateMatrix();
        slot.shrub.setMatrixAt(nShrub++, dummy.matrix);
      }
    }

    // 2. Cathedral Spruce / Pine Trees (opening periodically into sunlit clearings / glades!)
    const treeTries = 44;
    for (let i = 0; i < treeTries && nSpruce < CAPS.spruce; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;
      const w = frame.biomeWeights;
      const clearing = smoothstep(0.42, 0.82, Math.sin(s * 0.022 + 1.1));

      const side = rand() < 0.5 ? -1 : 1;
      if (w.y > 0.45 && side < 0 && rand() < 0.92) continue;

      // Open clearings push trees further back and thin canopy dramatically
      const baseDensity = w.x * 0.96 + w.y * 0.28 + w.z * 0.72;
      const density = baseDensity * (1.0 - clearing * 0.78);
      if (rand() > density) continue;

      const minLat = 2.35 + clearing * 9.5;
      const u = side * (minLat + Math.pow(rand(), 1.15) * 26.0);
      if (w.z > 0.25 && u > 2.6 && u < 17.0) continue;

      const y = frame.position.y + this.trailSpline.getTerrainHeightOffset(s, u, w);
      dummy.position.set(
        frame.position.x + frame.right.x * u,
        y - 0.25,
        frame.position.z + frame.right.z * u
      );
      dummy.rotation.set((rand() - 0.5) * 0.05, rand() * Math.PI * 2, (rand() - 0.5) * 0.05);
      const sc = 0.78 + rand() * 0.68;
      dummy.scale.set(sc * (0.9 + rand() * 0.2), sc, sc * (0.9 + rand() * 0.2));
      dummy.updateMatrix();

      slot.spruceTrunk.setMatrixAt(nSpruce, dummy.matrix);
      slot.spruceCanopy.setMatrixAt(nSpruce, dummy.matrix);
      nSpruce++;
    }

    slot.spruceTrunk.count = nSpruce;
    slot.spruceCanopy.count = nSpruce;
    slot.fern.count = nFern;
    slot.grass.count = nGrass;
    slot.shrub.count = nShrub;
    slot.flowers.count = nFlowers;

    for (const key of Object.keys(slot)) {
      slot[key].instanceMatrix.needsUpdate = true;
      if (slot[key].instanceColor) slot[key].instanceColor.needsUpdate = true;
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
