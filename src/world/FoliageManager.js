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
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    return g;
  });
  return mergeGeometries(normalized, false);
}

/**
 * Builds a tapered organic spline tube with optional root-buttress fluting.
 * Replaces rigid CylinderGeometry trunks with asymmetrical, naturally tapering wood.
 */
function buildTaperedSplineTube(curve, tubularSegs, radialSegs, radiusFn, buttressCount = 0) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const rings = tubularSegs + 1;
  const cols = radialSegs + 1;
  const vertCount = rings * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  const pt = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const baseR = radiusFn(t);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      let r = baseR;

      // Root flare buttresses near base (t < 0.16)
      if (buttressCount > 0 && t < 0.18) {
        const rootWeight = Math.pow(1.0 - t / 0.18, 1.8);
        const lobe = Math.pow(Math.max(0, Math.cos(theta * buttressCount + 0.4)), 2.0);
        r += baseR * rootWeight * (0.24 + 0.55 * lobe);
      }

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      v.set(
        pt.x + r * (cosT * N.x + sinT * B.x),
        pt.y + r * (cosT * N.y + sinT * B.y),
        pt.z + r * (cosT * N.z + sinT * B.z)
      );

      const idx = i * cols + j;
      positions[idx * 3 + 0] = v.x;
      positions[idx * 3 + 1] = v.y;
      positions[idx * 3 + 2] = v.z;

      uvs[idx * 2 + 0] = u * 2.0;
      uvs[idx * 2 + 1] = t * 6.0;
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Spherical / Hemispherical Proxy Normal Transfer for alpha-card foliage.
 * Blends flat plane normals toward a smooth volumetric proxy normal so foliage
 * catches golden-hour directional light with soft depth instead of paper-card creases.
 */
function transferSphericalNormals(geo, centerY, scaleY = 1.0, blend = 0.78) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const tmpN = new THREE.Vector3();
  const proxyN = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = (pos.getY(i) - centerY) * scaleY;
    const pz = pos.getZ(i);
    proxyN.set(px, Math.max(py, -0.25), pz);
    if (proxyN.lengthSq() < 1e-5) {
      proxyN.set(0, 1, 0);
    } else {
      proxyN.normalize();
    }
    tmpN.set(norm.getX(i), norm.getY(i), norm.getZ(i));
    tmpN.lerp(proxyN, blend).normalize();
    norm.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);
  }
  norm.needsUpdate = true;
  return geo;
}

/**
 * Builds 3 distinct Spruce / Pine archetype variants (trunk + canopy pair):
 *  0: Tall cathedral spruce (slender spire, dense symmetrical-irregular whorls)
 *  1: Wind-swept alpine pine (leaning curved spline trunk, high asymmetric crown)
 *  2: Broad mature forest spruce (flared buttress base, wide drooping lower boughs, dead stubs)
 */
function buildSpruceArchetype(variant) {
  const rand = createPRNG(variant * 911 + 42);
  const heights = [17.2, 15.0, 15.8];
  const baseRadii = [0.32, 0.27, 0.40];
  const leans = [
    [0.24, -0.14],
    [0.95, 0.35],
    [-0.36, 0.28],
  ];

  const H = heights[variant];
  const baseR = baseRadii[variant];
  const [leanX, leanZ] = leans[variant];

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.2, 0),
    new THREE.Vector3(leanX * 0.14, H * 0.24, leanZ * 0.12),
    new THREE.Vector3(leanX * 0.45 + (rand() - 0.5) * 0.22, H * 0.54, leanZ * 0.48 + (rand() - 0.5) * 0.22),
    new THREE.Vector3(leanX * 0.82, H * 0.80, leanZ * 0.78),
    new THREE.Vector3(leanX, H, leanZ),
  ]);

  const trunkParts = [];
  const mainTrunk = buildTaperedSplineTube(
    trunkCurve,
    12,
    8,
    (t) => THREE.MathUtils.lerp(baseR, 0.055, Math.pow(t, 0.78)),
    variant === 2 ? 5 : 4
  );
  trunkParts.push(mainTrunk);

  // Dead lower branch stubs for silhouette breakup
  const stubCount = variant === 2 ? 5 : 3;
  for (let s = 0; s < stubCount; s++) {
    const t = 0.12 + (s / stubCount) * 0.26 + rand() * 0.04;
    const origin = trunkCurve.getPointAt(t);
    const ang = rand() * Math.PI * 2;
    const len = 0.65 + rand() * 0.75;
    const stubCurve = new THREE.CatmullRomCurve3([
      origin.clone(),
      origin.clone().add(new THREE.Vector3(Math.cos(ang) * len * 0.55, -0.08, Math.sin(ang) * len * 0.55)),
      origin.clone().add(new THREE.Vector3(Math.cos(ang) * len, -0.22 + rand() * 0.16, Math.sin(ang) * len)),
    ]);
    trunkParts.push(
      buildTaperedSplineTube(stubCurve, 4, 5, (u) => THREE.MathUtils.lerp(0.065, 0.018, u), 0)
    );
  }

  // Canopy: staggered drooping bough cards attached to the curved trunk centerline
  const canopyParts = [];
  const startFrac = variant === 1 ? 0.30 : variant === 2 ? 0.13 : 0.17;
  const tiers = variant === 0 ? 11 : variant === 1 ? 9 : 10;
  const maxWidth = variant === 0 ? 2.95 : variant === 1 ? 2.65 : 3.65;

  for (let ti = 0; ti < tiers; ti++) {
    const frac = ti / (tiers - 1);
    const trunkT = THREE.MathUtils.lerp(startFrac, 0.97, frac);
    const center = trunkCurve.getPointAt(trunkT);
    const tierRadius = THREE.MathUtils.lerp(maxWidth, 0.58, Math.pow(frac, variant === 2 ? 0.72 : 0.88));
    const branches = ti === tiers - 1 ? 4 : variant === 1 ? 5 : 6;

    for (let b = 0; b < branches; b++) {
      // Intentional occasional gap on windswept variant for organic silhouette breakup
      if (variant === 1 && ti < 4 && rand() < 0.22) continue;

      const ang = (b / branches) * Math.PI * 2 + ti * 0.85 + (rand() - 0.5) * 0.38;
      const bScale = 0.82 + rand() * 0.36;
      const r = tierRadius * bScale;
      const card = new THREE.PlaneGeometry(r * 1.38, r * 1.62, 2, 2);
      card.translate(0, r * 0.72, 0);

      // Gravity-arched droop + slight wind twist
      const pos = card.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const py = pos.getY(v);
        const u = THREE.MathUtils.clamp(py / (r * 1.5), 0, 1);
        pos.setZ(v, -u * u * r * (0.30 + (1 - frac) * 0.14));
      }
      card.computeVertexNormals();

      card.rotateX(Math.PI * (0.34 + (1 - frac) * 0.07) + (rand() - 0.5) * 0.12);
      card.rotateZ((b % 2 === 0 ? 1 : -1) * (0.12 + rand() * 0.10));
      card.rotateY(ang);
      card.translate(center.x, center.y, center.z);
      canopyParts.push(card);
    }
  }

  const canopyGeo = safeMerge(canopyParts);
  transferSphericalNormals(canopyGeo, H * 0.56, 0.42, 0.76);

  return {
    trunk: safeMerge(trunkParts),
    canopy: canopyGeo,
  };
}

function buildFernArchetype(variant) {
  const parts = [];
  const frondCount = variant === 0 ? 7 : 10;
  const maxLen = variant === 0 ? 0.96 : 1.18;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.22 + variant * 0.4;
    const len = maxLen * (0.82 + (i % 3) * 0.12);
    const frond = new THREE.PlaneGeometry(0.46, len, 1, 3);
    frond.translate(0, len * 0.5, 0);
    const pos = frond.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const u = y / len;
      pos.setZ(v, u * u * (variant === 0 ? 0.34 : 0.44));
    }
    frond.computeVertexNormals();
    frond.rotateX((variant === 0 ? 0.52 : 0.66) + (i % 2) * 0.18);
    frond.rotateY(ang);
    parts.push(frond);
  }
  const geo = safeMerge(parts);
  return transferSphericalNormals(geo, 0.22, 1.1, 0.68);
}

function buildWildGrassGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(0.86, 0.96, 1, 2);
    p.translate(0, 0.48, 0);
    const pos = p.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const u = pos.getY(v) / 0.96;
      pos.setZ(v, u * u * 0.12 * (i === 1 ? -1 : 1));
    }
    p.computeVertexNormals();
    p.rotateY((i * Math.PI) / 3 + 0.15);
    parts.push(p);
  }
  const geo = safeMerge(parts);
  return transferSphericalNormals(geo, 0.15, 1.0, 0.55);
}

function buildWoodlandBushArchetype(variant) {
  const parts = [];
  const count = variant === 0 ? 6 : 8;
  const w = variant === 0 ? 0.96 : 1.24;
  const h = variant === 0 ? 0.94 : 0.78;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + variant * 0.5;
    const card = new THREE.PlaneGeometry(w, h, 1, 1);
    card.translate(0, h * 0.46, 0);
    card.rotateX(0.30 + (i % 3) * 0.16);
    card.rotateY(ang);
    if (variant === 1 && i >= 5) {
      card.translate(Math.cos(ang) * 0.25, -0.05, Math.sin(ang) * 0.25);
    }
    parts.push(card);
  }
  const geo = safeMerge(parts);
  return transferSphericalNormals(geo, 0.35, 1.0, 0.80);
}

const CAPS = {
  sprucePerVariant: 16, // 3 variants x 16 = 48 trees/chunk (including saplings)
  fernPerVariant: 34,   // 2 variants x 34 = 68 ferns/chunk
  shrubPerVariant: 30,  // 2 variants x 30 = 60 shrubs/chunk
  grass: 340,
  flowers: 260,
};

const PASTEL_FLOWER_PALETTE = [
  new THREE.Color('#d94b3d'), // Poppy crimson-coral
  new THREE.Color('#a99ee0'), // Pastel lavender
  new THREE.Color('#8cbce0'), // Pastel sky forget-me-not
  new THREE.Color('#eee6cc'), // Soft butter-cream chamomile
  new THREE.Color('#e3a6ba'), // Delicate blush pink
  new THREE.Color('#a4cfb8'), // Soft mint-sage blossom
];

// Gritty, desaturated natural foliage tint palettes (breaks copy-paste uniformity)
const SPRUCE_TINTS = [
  new THREE.Color('#9ea68f'), // Deep olive pine
  new THREE.Color('#8f9b86'), // Cool alpine spruce
  new THREE.Color('#adb092'), // Sun-warmed mossy pine
  new THREE.Color('#969d7e'), // Earthy conifer
  new THREE.Color('#b4aa88'), // Autumn-kissed amber-olive
];

const TRUNK_TINTS = [
  new THREE.Color('#b8b0a6'),
  new THREE.Color('#9e958a'),
  new THREE.Color('#c4b7a8'),
  new THREE.Color('#a8a293'),
];

const UNDERSTORY_TINTS = [
  new THREE.Color('#a8b090'),
  new THREE.Color('#94a282'),
  new THREE.Color('#b8b28c'),
  new THREE.Color('#9aa68c'),
  new THREE.Color('#b2a47e'),
];

const GRASS_TINTS = [
  new THREE.Color('#b6b28d'),
  new THREE.Color('#a4aa86'),
  new THREE.Color('#c4b488'),
  new THREE.Color('#9ba47e'),
  new THREE.Color('#c2a97e'),
];

// Bright sunlit meadow palettes: fresh green grass + white, buttercup yellow & soft blush pink flowers
const MEADOW_GRASS_TINTS = [
  new THREE.Color('#96bf6c'), // Fresh sunlit meadow green
  new THREE.Color('#86b45e'), // Lush clover green
  new THREE.Color('#a8c976'), // Warm sunlit lime-olive
  new THREE.Color('#92ba66'), // Vibrant spring grass
];

const MEADOW_FLOWER_PALETTE = [
  new THREE.Color('#f7f4ea'), // Pure warm white daisy
  new THREE.Color('#fbf7e0'), // Soft cream chamomile
  new THREE.Color('#f4d262'), // Sunlit buttercup yellow
  new THREE.Color('#ecc04c'), // Warm dandelion yellow
  new THREE.Color('#f3b8ca'), // Soft blush pink blossom
  new THREE.Color('#f8cdd9'), // Delicate pale rose pink
];

function smoothstep(e0, e1, x) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pooled instanced photorealistic forest trees (3 tapered-spline archetypes with
 * spherical proxy normals), ecologically clustered understory (2 fern & 2 shrub
 * archetypes), dense trail-edge backlit grass, and per-instance albedo tinting.
 */
export class FoliageManager {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;

    const spruceA = buildSpruceArchetype(0);
    const spruceB = buildSpruceArchetype(1);
    const spruceC = buildSpruceArchetype(2);

    this.geos = {
      spruceTrunks: [spruceA.trunk, spruceB.trunk, spruceC.trunk],
      spruceCanopies: [spruceA.canopy, spruceB.canopy, spruceC.canopy],
      ferns: [buildFernArchetype(0), buildFernArchetype(1)],
      shrubs: [buildWoodlandBushArchetype(0), buildWoodlandBushArchetype(1)],
      grass: buildWildGrassGeometry(),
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
      spruceTrunk0: this._makeInstanced(this.geos.spruceTrunks[0], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy0: this._makeInstanced(this.geos.spruceCanopies[0], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      spruceTrunk1: this._makeInstanced(this.geos.spruceTrunks[1], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy1: this._makeInstanced(this.geos.spruceCanopies[1], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      spruceTrunk2: this._makeInstanced(this.geos.spruceTrunks[2], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy2: this._makeInstanced(this.geos.spruceCanopies[2], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      fern0: this._makeInstanced(this.geos.ferns[0], this.materials.fern, CAPS.fernPerVariant, false, true),
      fern1: this._makeInstanced(this.geos.ferns[1], this.materials.fern, CAPS.fernPerVariant, false, true),
      shrub0: this._makeInstanced(this.geos.shrubs[0], this.materials.woodlandBush, CAPS.shrubPerVariant, false, true),
      shrub1: this._makeInstanced(this.geos.shrubs[1], this.materials.woodlandBush, CAPS.shrubPerVariant, false, true),
      grass: this._makeInstanced(this.geos.grass, this.materials.wildGrass, CAPS.grass, false, true),
      flowers: this._makeInstanced(this.geos.grass, this.materials.wildflowers, CAPS.flowers, false, true),
    };
  }

  spawnChunk({ chunkIndex, startS, endS }) {
    const slot = this.pool.pop();
    if (!slot) return;
    this.activeSlots.set(chunkIndex, slot);

    const rand = createPRNG(chunkIndex + 307);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const span = endS - startS;

    const nSpruce = [0, 0, 0];
    const nFern = [0, 0];
    const nShrub = [0, 0];
    let nGrass = 0;
    let nFlowers = 0;

    const trunks = [slot.spruceTrunk0, slot.spruceTrunk1, slot.spruceTrunk2];
    const canopies = [slot.spruceCanopy0, slot.spruceCanopy1, slot.spruceCanopy2];
    const ferns = [slot.fern0, slot.fern1];
    const shrubs = [slot.shrub0, slot.shrub1];

    // Track placed tree positions in (s, u) for blue-noise spacing & ecological clustering
    const placedTrees = [];

    const addTree = (s, u, w, sc, forceVariant = -1) => {
      // Biome-weighted archetype selection (Sunset Ridge favors wind-swept variant 1)
      let vIdx = forceVariant;
      if (vIdx < 0) {
        const r = rand();
        const wBarrens = w.barrens || 0;
        const wGorge = w.gorge || 0;
        if (wBarrens + wGorge > 0.35 || w.y > 0.45) {
          vIdx = r < 0.68 ? 1 : r < 0.88 ? 0 : 2;
        } else if (w.z > 0.45) {
          vIdx = r < 0.45 ? 2 : r < 0.80 ? 0 : 1;
        } else {
          vIdx = r < 0.44 ? 0 : r < 0.78 ? 2 : 1;
        }
      }
      if (nSpruce[vIdx] >= CAPS.sprucePerVariant) {
        vIdx = nSpruce.findIndex((c) => c < CAPS.sprucePerVariant);
        if (vIdx < 0) return false;
      }

      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) return false;
      if (w.z > 0.25 && u > 2.6 && u < 17.0) return false;

      const y = frame.position.y + this.trailSpline.getTerrainHeightOffset(s, u, w);
      dummy.position.set(
        frame.position.x + frame.right.x * u,
        y - 0.26,
        frame.position.z + frame.right.z * u
      );
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(sc * (0.88 + rand() * 0.24), sc, sc * (0.88 + rand() * 0.24));
      dummy.updateMatrix();

      const idx = nSpruce[vIdx]++;
      trunks[vIdx].setMatrixAt(idx, dummy.matrix);
      canopies[vIdx].setMatrixAt(idx, dummy.matrix);

      // World-space macro variation + per-instance tinting
      const macroShift = 0.90 + 0.18 * (Math.sin(s * 0.045 + u * 0.08) * 0.5 + 0.5);
      tmpColor.copy(SPRUCE_TINTS[Math.floor(rand() * SPRUCE_TINTS.length)]).multiplyScalar(macroShift);
      canopies[vIdx].setColorAt(idx, tmpColor);

      tmpColor.copy(TRUNK_TINTS[Math.floor(rand() * TRUNK_TINTS.length)]).multiplyScalar(0.92 + rand() * 0.16);
      trunks[vIdx].setColorAt(idx, tmpColor);
      return true;
    };

    const addFern = (s, u, frame, w, scaleBoost = 1.0) => {
      const fIdx = rand() < 0.55 ? 0 : 1;
      if (nFern[fIdx] >= CAPS.fernPerVariant) return;
      if (w.z > 0.25 && u > 2.8 && u < 16.5) return;
      const y = frame.position.y + this.trailSpline.getTerrainHeightOffset(s, u, w);
      dummy.position.set(frame.position.x + frame.right.x * u, y - 0.04, frame.position.z + frame.right.z * u);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar((0.72 + rand() * 0.58) * scaleBoost);
      dummy.updateMatrix();

      const idx = nFern[fIdx]++;
      ferns[fIdx].setMatrixAt(idx, dummy.matrix);
      tmpColor.copy(UNDERSTORY_TINTS[Math.floor(rand() * UNDERSTORY_TINTS.length)]).multiplyScalar(0.90 + rand() * 0.20);
      ferns[fIdx].setColorAt(idx, tmpColor);
    };

    const addShrub = (s, u, frame, w, scaleBoost = 1.0) => {
      const sIdx = rand() < 0.52 ? 0 : 1;
      if (nShrub[sIdx] >= CAPS.shrubPerVariant) return;
      if (w.z > 0.25 && u > 2.8 && u < 16.5) return;
      const y = frame.position.y + this.trailSpline.getTerrainHeightOffset(s, u, w);
      dummy.position.set(frame.position.x + frame.right.x * u, y - 0.05, frame.position.z + frame.right.z * u);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar((0.78 + rand() * 0.85) * scaleBoost);
      dummy.updateMatrix();

      const idx = nShrub[sIdx]++;
      shrubs[sIdx].setMatrixAt(idx, dummy.matrix);
      tmpColor.copy(UNDERSTORY_TINTS[Math.floor(rand() * UNDERSTORY_TINTS.length)]).multiplyScalar(0.88 + rand() * 0.22);
      shrubs[sIdx].setColorAt(idx, tmpColor);
    };

    // 1. Mature Trees with Blue-Noise Minimum-Spacing Rejection + Ecological Clustering
    const treeTries = 64;
    for (let i = 0; i < treeTries; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;
      const w = frame.biomeWeights;
      const clearing = smoothstep(0.42, 0.82, Math.sin(s * 0.022 + 1.1));

      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;
      const wMeadow = w.meadow || 0;
      const side = rand() < 0.5 ? -1 : 1;
      if (w.y > 0.45 && side < 0 && rand() < 0.92) continue;

      const baseDensity =
        w.x * 0.96 + w.y * 0.30 + w.z * 0.74 + wBarrens * 0.08 + wGorge * 0.24 + wMeadow * 0.14;
      const density = baseDensity * (1.0 - clearing * 0.72);
      if (rand() > density) continue;

      const minLat = 2.45 + clearing * 9.5 + wBarrens * 5.5 + wMeadow * 20.5;
      let u = side * (minLat + Math.pow(rand(), 1.12) * 28.0);
      if (w.z > 0.25 && u > 2.6 && u < 17.0) continue;
      // Cliffside Gorge: keep trees off the sheer chasm drop (-18..0) and lower vertical cliff face (0..9)
      if (wGorge > 0.30) {
        if (u < 0 && u > -21.0) continue;
        if (u > 0 && u < 9.5) u = 10.0 + rand() * 18.0;
      }

      // Minimum-distance Poisson/blue-noise rejection so trunks never overlap
      let tooClose = false;
      for (let j = 0; j < placedTrees.length; j++) {
        const ds = s - placedTrees[j].s;
        const du = u - placedTrees[j].u;
        if (ds * ds + du * du < 11.5) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      // Staggered Ecotone: trees shrink naturally as they approach arid Barrens / exposed Gorge rims
      const ecotoneScale = 1.0 - (wBarrens * 0.48 + wGorge * 0.28);
      const sc = (0.76 + rand() * 0.70) * Math.max(0.42, ecotoneScale);
      if (!addTree(s, u, w, sc)) break;
      placedTrees.push({ s, u, side, sc });

      // Ecological clustering: spawn 1-2 ferns, a shrub, or a young sapling around mature tree bases
      const clusterRadius = 1.4 + rand() * 2.2;
      for (let c = 0; c < 2; c++) {
        const cAng = rand() * Math.PI * 2;
        const cs = THREE.MathUtils.clamp(s + Math.cos(cAng) * clusterRadius, startS, endS);
        const cu = u + Math.sin(cAng) * clusterRadius;
        if (Math.abs(cu) < 1.65) continue;
        const cf = this.trailSpline.getFrameAt(cs);
        if (cf.isBridge) continue;
        if (rand() < 0.58) {
          addFern(cs, cu, cf, cf.biomeWeights, 1.05);
        } else {
          addShrub(cs, cu, cf, cf.biomeWeights, 0.95);
        }
      }

      // Occasional young sapling near a mature parent tree
      if (rand() < 0.26 && Math.abs(u) > 4.2) {
        const sapAng = rand() * Math.PI * 2;
        const sapS = THREE.MathUtils.clamp(s + Math.cos(sapAng) * 2.6, startS, endS);
        const sapU = u + Math.sin(sapAng) * 2.6;
        if (Math.abs(sapU) > 2.6) {
          addTree(sapS, sapU, w, 0.36 + rand() * 0.22);
        }
      }
    }

    // 2. Dense trail-edge backlit grasses, wildflowers, and secondary understory
    for (let i = 0; i < CAPS.grass; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;

      const w = frame.biomeWeights;
      const clearing = smoothstep(0.42, 0.82, Math.sin(s * 0.022 + 1.1));
      const side = rand() < 0.5 ? -1 : 1;
      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;
      const wMeadow = w.meadow || 0;
      // Sparse arid tussocks in Barrens & narrow verge tufts in Cliffside Gorge
      if (wBarrens > 0.35 && rand() < wBarrens * 0.58) continue;
      if (wGorge > 0.35 && rand() < wGorge * 0.62) continue;

      const isVerge = i < CAPS.grass * (wMeadow > 0.35 ? 0.32 : 0.6);
      const plainSpread = 11.5 + wMeadow * 16.0;
      const u = side * (isVerge ? 1.12 + rand() * 2.48 : 3.4 + Math.pow(rand(), wMeadow > 0.35 ? 1.05 : 1.3) * plainSpread);
      if (w.z > 0.25 && u > 2.8 && u < 16.5) continue;
      if (wGorge > 0.30 && (u < -2.3 || u > 2.8)) continue;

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

      slot.grass.setMatrixAt(nGrass, dummy.matrix);
      const gMacro = 0.90 + 0.18 * (Math.cos(s * 0.055 - u * 0.09) * 0.5 + 0.5);
      const grassPalette = wMeadow > 0.30 ? MEADOW_GRASS_TINTS : GRASS_TINTS;
      tmpColor.copy(grassPalette[Math.floor(rand() * grassPalette.length)]).multiplyScalar(gMacro);
      slot.grass.setColorAt(nGrass, tmpColor);
      nGrass++;

      // Poppies & pastel wildflowers in forest/ridge; dense white, yellow & soft pink carpet in Sunlit Meadow
      const flowerChance = Math.min(
        0.92,
        (0.28 + clearing * 0.35 + w.y * 0.25 + wMeadow * 0.68) * (1.0 - (wBarrens * 0.85 + wGorge * 0.78))
      );
      if (nFlowers < CAPS.flowers && rand() < flowerChance) {
        const fSc = (0.58 + rand() * 0.68) * (1.0 + wMeadow * 0.22);
        dummy.scale.set(fSc, fSc * (0.82 + rand() * 0.48), fSc);
        dummy.updateMatrix();
        slot.flowers.setMatrixAt(nFlowers, dummy.matrix);
        const fPalette = wMeadow > 0.25 ? MEADOW_FLOWER_PALETTE : PASTEL_FLOWER_PALETTE;
        const col = fPalette[Math.floor(rand() * fPalette.length)];
        slot.flowers.setColorAt(nFlowers, col);
        nFlowers++;
      } else if (rand() < (w.x * 0.14 + w.z * 0.18 + 0.02)) {
        addFern(s, u, frame, w, 0.92);
      } else if (rand() < (w.x * 0.14 + w.y * 0.18 + 0.03)) {
        addShrub(s, u, frame, w, 0.95);
      }
    }

    for (let v = 0; v < 3; v++) {
      trunks[v].count = nSpruce[v];
      canopies[v].count = nSpruce[v];
    }
    for (let v = 0; v < 2; v++) {
      ferns[v].count = nFern[v];
      shrubs[v].count = nShrub[v];
    }
    slot.grass.count = nGrass;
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
