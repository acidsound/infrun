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
 * Custom tapered tube along a Catmull-Rom curve for roots and fallen logs.
 */
function buildTaperedCurveTube(curve, tubularSegs, radialSegs, rStart, rEnd, wobble = 0.0) {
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
    const baseR = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const r = baseR * (1.0 + wobble * Math.sin(theta * 3.0 + t * 9.0));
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
      uvs[idx * 2 + 0] = u;
      uvs[idx * 2 + 1] = t * 4.0;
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
 * 2 Archetype variants of tapered twisting 3D tree roots snaking across the dirt trail.
 */
function buildTaperedRootGeometry(variant) {
  if (variant === 0) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.48, 0.24, -0.35),
      new THREE.Vector3(-0.78, 0.06, 0.08),
      new THREE.Vector3(-0.05, 0.078, -0.12),
      new THREE.Vector3(0.68, 0.04, 0.16),
      new THREE.Vector3(1.42, 0.15, 0.02),
    ]);
    const main = buildTaperedCurveTube(curve, 16, 7, 0.095, 0.022, 0.14);

    const fork = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 0.06, 0.02),
      new THREE.Vector3(0.15, 0.038, 0.34),
      new THREE.Vector3(0.72, 0.008, 0.56),
    ]);
    const branch = buildTaperedCurveTube(fork, 9, 6, 0.048, 0.012, 0.1);
    return safeMerge([main, branch]);
  }

  // Variant 1: Gnarled double-forked root system
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.35, 0.20, 0.22),
    new THREE.Vector3(-0.55, 0.075, -0.14),
    new THREE.Vector3(0.22, 0.055, 0.18),
    new THREE.Vector3(1.18, 0.02, -0.08),
  ]);
  const main = buildTaperedCurveTube(curve, 14, 7, 0.088, 0.018, 0.16);

  const forkA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.07, -0.10),
    new THREE.Vector3(-0.10, 0.04, -0.45),
    new THREE.Vector3(0.42, 0.005, -0.58),
  ]);
  const forkB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.05, 0.16),
    new THREE.Vector3(0.60, 0.03, 0.44),
    new THREE.Vector3(0.95, 0.004, 0.62),
  ]);
  return safeMerge([
    main,
    buildTaperedCurveTube(forkA, 8, 6, 0.045, 0.012, 0.1),
    buildTaperedCurveTube(forkB, 7, 5, 0.036, 0.010, 0.1),
  ]);
}

/**
 * 3 Archetype variants of Planar-Faceted Stratified Alpine Granite Rocks.
 * Clips vertices against randomized cleavage planes + adds horizontal strata ledges
 * so rocks read as angular fractured stone instead of smooth noise potatoes.
 */
function buildStratifiedRockGeometry(variant) {
  const rand = createPRNG(variant * 733 + 109);
  const geo = new THREE.IcosahedronGeometry(0.76, 2).toNonIndexed();
  const pos = geo.attributes.position;

  // Generate 7–9 planar fracture cleavage planes
  const planes = [];
  const planeCount = variant === 1 ? 9 : 7;
  for (let p = 0; p < planeCount; p++) {
    const dir = new THREE.Vector3(rand() * 2 - 1, rand() * 1.6 - 0.5, rand() * 2 - 1).normalize();
    const dist = 0.44 + rand() * 0.24;
    planes.push({ dir, dist });
  }

  const scaleX = variant === 0 ? 1.15 : variant === 1 ? 0.92 : 1.38;
  const scaleY = variant === 0 ? 0.72 : variant === 1 ? 1.18 : 0.56;
  const scaleZ = variant === 0 ? 0.98 : variant === 1 ? 0.88 : 1.12;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));

    // Apply planar cleavage cuts for crisp angular rock facets
    for (let p = 0; p < planes.length; p++) {
      const { dir, dist } = planes[p];
      const proj = v.dot(dir);
      if (proj > dist) {
        v.addScaledVector(dir, -(proj - dist) * 0.82);
      }
    }

    // Horizontal geological strata stepping
    const strataStep = Math.sin(v.y * 11.0 + variant * 2.1) * 0.032;
    v.x = (v.x + strataStep) * scaleX;
    v.y = v.y * scaleY;
    v.z = (v.z - strataStep * 0.6) * scaleZ;

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  // Flat-faceted vertex normals for crisp planar light catching
  geo.computeVertexNormals();
  return geo;
}

/**
 * 2 Archetype variants of Splintered Fallen Mossy Logs with organic curve & broken branch stubs.
 */
function buildFallenLogGeometry(variant) {
  const curve =
    variant === 0
      ? new THREE.CatmullRomCurve3([
          new THREE.Vector3(-1.95, 0.16, -0.08),
          new THREE.Vector3(-0.65, 0.14, 0.12),
          new THREE.Vector3(0.75, 0.13, -0.06),
          new THREE.Vector3(1.90, 0.11, 0.09),
        ])
      : new THREE.CatmullRomCurve3([
          new THREE.Vector3(-1.60, 0.19, 0.10),
          new THREE.Vector3(-0.30, 0.15, -0.08),
          new THREE.Vector3(0.95, 0.12, 0.06),
          new THREE.Vector3(1.65, 0.10, -0.04),
        ]);

  const parts = [buildTaperedCurveTube(curve, 12, 8, 0.24, 0.14, 0.12)];

  // Broken branch stubs sticking out of the fallen log
  const stub1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.4, 0.18, 0.05),
    new THREE.Vector3(-0.15, 0.42, 0.24),
    new THREE.Vector3(0.08, 0.56, 0.34),
  ]);
  const stub2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.75, 0.15, -0.02),
    new THREE.Vector3(1.05, 0.32, -0.26),
  ]);
  parts.push(buildTaperedCurveTube(stub1, 5, 5, 0.075, 0.025, 0.12));
  parts.push(buildTaperedCurveTube(stub2, 4, 5, 0.06, 0.02, 0.12));

  return safeMerge(parts);
}

/**
 * Modular Plank-Built Rustic Timber Footbridge Section:
 * individual weathered wooden planks with gaps, twin stringer beams, cross-bracing,
 * and hand-hewn posts/rails (replaces single BoxGeometry deck).
 */
function buildBridgeSectionGeo() {
  const rand = createPRNG(808);
  const parts = [];

  // Twin longitudinal stringer support beams beneath the planks
  for (const sx of [-1.12, 1.12]) {
    const stringer = new THREE.BoxGeometry(0.18, 0.20, 3.02);
    stringer.translate(sx, -0.10, 0);
    parts.push(stringer);
  }

  // 11 individual weathered wooden deck planks with realistic gaps & subtle irregularity
  const plankCount = 11;
  const span = 3.0;
  for (let i = 0; i < plankCount; i++) {
    const z = -span * 0.5 + (i + 0.5) * (span / plankCount);
    const plankW = 3.16 + (rand() - 0.5) * 0.14;
    const plankD = 0.225;
    const plankH = 0.075 + (rand() - 0.5) * 0.012;
    const plank = new THREE.BoxGeometry(plankW, plankH, plankD);
    plank.rotateY((rand() - 0.5) * 0.018);
    plank.rotateZ((rand() - 0.5) * 0.012);
    plank.translate((rand() - 0.5) * 0.03, 0.038 + (rand() - 0.5) * 0.008, z);
    parts.push(plank);
  }

  // Hand-hewn timber side posts, top rails, and mid-rail cross-bars
  for (const sx of [-1.54, 1.54]) {
    for (const sz of [-1.32, 1.32]) {
      const post = new THREE.CylinderGeometry(0.055, 0.072, 1.08, 6);
      post.rotateZ((rand() - 0.5) * 0.03);
      post.translate(sx, 0.48, sz);
      parts.push(post);
    }
    const topRail = new THREE.CylinderGeometry(0.044, 0.048, 3.04, 6);
    topRail.rotateX(Math.PI / 2);
    topRail.translate(sx, 0.96, 0);
    parts.push(topRail);

    const midRail = new THREE.CylinderGeometry(0.030, 0.034, 3.02, 6);
    midRail.rotateX(Math.PI / 2);
    midRail.translate(sx, 0.52, 0);
    parts.push(midRail);
  }

  return safeMerge(parts);
}

/**
 * Environmental Storytelling / Hero Set-Dressing #1:
 * Trailside stacked alpine stone cairn (found on Sunset Ridge overlooks & biome transitions).
 */
function buildTrailCairnGeometry() {
  const parts = [];
  const tiers = [
    { r: 0.34, sy: 0.38, y: 0.11, ox: 0.0, oz: 0.0 },
    { r: 0.27, sy: 0.34, y: 0.29, ox: 0.02, oz: -0.01 },
    { r: 0.21, sy: 0.32, y: 0.44, ox: -0.015, oz: 0.018 },
    { r: 0.15, sy: 0.34, y: 0.56, ox: 0.01, oz: 0.008 },
    { r: 0.10, sy: 0.36, y: 0.66, ox: -0.008, oz: -0.01 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const stone = new THREE.DodecahedronGeometry(t.r, 0);
    stone.scale(1.12, t.sy, 0.94);
    stone.rotateY(i * 1.15);
    stone.rotateZ((i % 2 === 0 ? 1 : -1) * 0.05);
    stone.translate(t.ox, t.y, t.oz);
    parts.push(stone);
  }
  return safeMerge(parts);
}

/**
 * Environmental Storytelling / Hero Set-Dressing #2:
 * Jagged weathered dead conifer snag / broken stump with flared root base.
 */
function buildWeatheredSnagGeometry() {
  const parts = [];
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.15, 0),
    new THREE.Vector3(0.08, 0.85, -0.05),
    new THREE.Vector3(-0.04, 1.85, 0.09),
    new THREE.Vector3(0.06, 2.55, 0.04),
  ]);
  const main = buildTaperedCurveTube(curve, 8, 7, 0.34, 0.16, 0.22);
  parts.push(main);

  // Splintered jagged top shard + dead side limb
  const shard = new THREE.ConeGeometry(0.11, 0.62, 5);
  shard.rotateZ(-0.18);
  shard.translate(0.08, 2.75, 0.04);
  parts.push(shard);

  const limb = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 1.45, 0.04),
    new THREE.Vector3(0.45, 1.62, 0.22),
    new THREE.Vector3(0.76, 1.54, 0.34),
  ]);
  parts.push(buildTaperedCurveTube(limb, 5, 5, 0.08, 0.025, 0.14));

  return safeMerge(parts);
}

/**
 * Towering angular stratified granite monolith / cliff buttress for Boulder Barrens
 * Monolith Gates and Cliffside Gorge vertical wall overhangs.
 */
function buildMonolithGeometry() {
  const rand = createPRNG(991);
  const geo = new THREE.CylinderGeometry(0.55, 1.05, 3.8, 7, 5).toNonIndexed();
  geo.translate(0, 1.75, 0);
  const pos = geo.attributes.position;

  const planes = [];
  for (let p = 0; p < 7; p++) {
    const dir = new THREE.Vector3(rand() * 2 - 1, (rand() - 0.35) * 0.8, rand() * 2 - 1).normalize();
    const dist = 0.65 + rand() * 0.45;
    planes.push({ dir, dist });
  }

  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    for (let p = 0; p < planes.length; p++) {
      const { dir, dist } = planes[p];
      const proj = v.dot(dir);
      if (proj > dist) {
        v.addScaledVector(dir, -(proj - dist) * 0.72);
      }
    }
    const strata = Math.sin(v.y * 4.2) * 0.09;
    v.x += strata;
    v.z -= strata * 0.7;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Plumb vertical timber fence post (sunk 0.25m into terrain so it never floats on slopes).
 */
function buildFencePostGeo() {
  const post = new THREE.BoxGeometry(0.14, 1.26, 0.14);
  post.translate(0, 0.38, 0);
  return post;
}

/**
 * Unit-length (1.0m along +Z from z=0..1) twin wooden rail span connecting Post A -> Post B
 * via exact 3D lookAt() + Z-scaling so rails hug every uphill/downhill slope seamlessly.
 */
function buildFenceRailPairGeo() {
  const parts = [];
  for (const ry of [0.44, 0.82]) {
    const rail = new THREE.BoxGeometry(0.065, 0.11, 1.04);
    rail.translate(0, ry, 0.5);
    parts.push(rail);
  }
  return safeMerge(parts);
}

/**
 * Low embedded trailside gravel/pebble cluster for realistic dirt-path grounding
 * in Boulder Barrens, Cliffside Gorge, and forest trail verges.
 */
function buildTrailPebbleClusterGeo() {
  const rand = createPRNG(313);
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const r = 0.055 + rand() * 0.075;
    const pebble = new THREE.DodecahedronGeometry(r, 0);
    pebble.scale(1.25, 0.45 + rand() * 0.25, 0.95);
    pebble.rotateY(rand() * Math.PI);
    pebble.translate((rand() - 0.5) * 0.65, r * 0.22, (rand() - 0.5) * 0.65);
    parts.push(pebble);
  }
  return safeMerge(parts);
}

const CAPS = {
  rootPerVariant: 14,
  boulderPerVariant: 10,
  megaBoulderPerVariant: 5,
  monolith: 16,
  logPerVariant: 4,
  cairn: 4,
  snag: 5,
  fencePost: 32,
  fenceRail: 24,
  pebbles: 26,
  bridge: 10,
};

const ROCK_TINTS = [
  new THREE.Color('#a4a199'), // Warm alpine granite
  new THREE.Color('#8e9296'), // Cool weathered slate
  new THREE.Color('#9c9586'), // Lichen-warmed gneiss
  new THREE.Color('#7c807c'), // Damp dark creek basalt
];

/**
 * Pooled realistic trailside landmarks: tapered 3D tree roots, 3 stratified faceted
 * boulder/outcrop archetypes, splintered fallen logs, plank-built timber footbridges,
 * and biome-specific hero set-dressing (stone cairns & weathered snags).
 */
export class LandmarksManager {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;

    this.geos = {
      roots: [buildTaperedRootGeometry(0), buildTaperedRootGeometry(1)],
      rocks: [
        buildStratifiedRockGeometry(0),
        buildStratifiedRockGeometry(1),
        buildStratifiedRockGeometry(2),
      ],
      logs: [buildFallenLogGeometry(0), buildFallenLogGeometry(1)],
      monolith: buildMonolithGeometry(),
      cairn: buildTrailCairnGeometry(),
      snag: buildWeatheredSnagGeometry(),
      fencePost: buildFencePostGeo(),
      fenceRail: buildFenceRailPairGeo(),
      pebbles: buildTrailPebbleClusterGeo(),
      bridge: buildBridgeSectionGeo(),
    };

    this.pool = [];
    this.activeSlots = new Map();
    this.rank = 2;
    this.lastVisibilityS = -Infinity;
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
    m.frustumCulled = true;
    m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(m);
    return m;
  }

  _createSlot() {
    return {
      root0: this._makeInstanced(this.geos.roots[0], this.materials.bark, CAPS.rootPerVariant, false, true),
      root1: this._makeInstanced(this.geos.roots[1], this.materials.bark, CAPS.rootPerVariant, false, true),
      boulder0: this._makeInstanced(this.geos.rocks[0], this.materials.rock, CAPS.boulderPerVariant, true, true),
      boulder1: this._makeInstanced(this.geos.rocks[1], this.materials.rock, CAPS.boulderPerVariant, true, true),
      boulder2: this._makeInstanced(this.geos.rocks[2], this.materials.rock, CAPS.boulderPerVariant, true, true),
      mega0: this._makeInstanced(this.geos.rocks[0], this.materials.rock, CAPS.megaBoulderPerVariant, true, true),
      mega1: this._makeInstanced(this.geos.rocks[1], this.materials.rock, CAPS.megaBoulderPerVariant, true, true),
      mega2: this._makeInstanced(this.geos.rocks[2], this.materials.rock, CAPS.megaBoulderPerVariant, true, true),
      log0: this._makeInstanced(this.geos.logs[0], this.materials.bark, CAPS.logPerVariant, true, true),
      log1: this._makeInstanced(this.geos.logs[1], this.materials.bark, CAPS.logPerVariant, true, true),
      monolith: this._makeInstanced(this.geos.monolith, this.materials.rock, CAPS.monolith, true, true),
      cairn: this._makeInstanced(this.geos.cairn, this.materials.rock, CAPS.cairn, true, true),
      snag: this._makeInstanced(this.geos.snag, this.materials.bark, CAPS.snag, true, true),
      fencePost: this._makeInstanced(this.geos.fencePost, this.materials.woodBridge, CAPS.fencePost, true, true),
      fenceRail: this._makeInstanced(this.geos.fenceRail, this.materials.woodBridge, CAPS.fenceRail, true, true),
      pebbles: this._makeInstanced(this.geos.pebbles, this.materials.rock, CAPS.pebbles, false, true),
      bridge: this._makeInstanced(this.geos.bridge, this.materials.woodBridge, CAPS.bridge, true, true),
    };
  }

  spawnChunk({ chunkIndex, startS, endS, seat }) {
    const ground = seat || ((out,f,u,sink=0) => out.set(f.position.x + f.right.x*u,
      f.position.y + this.trailSpline.getTerrainHeightOffset(f.s,u,f.biomeWeights) - sink, f.position.z + f.right.z*u));
    const slot = this.pool.pop();
    if (!slot) return;
    this.activeSlots.set(chunkIndex, slot);

    const rand = createPRNG(chunkIndex * 47 + 19);
    const dummy = new THREE.Object3D();
    dummy.rotation.order = 'YXZ';
    const tmpColor = new THREE.Color();

    const roots = [slot.root0, slot.root1];
    const boulders = [slot.boulder0, slot.boulder1, slot.boulder2];
    const megas = [slot.mega0, slot.mega1, slot.mega2];
    const logs = [slot.log0, slot.log1];

    const nRoot = [0, 0];
    const nBoulder = [0, 0, 0];
    const nMega = [0, 0, 0];
    const nLog = [0, 0];
    let nMonolith = 0;
    let nCairn = 0;
    let nSnag = 0;
    let nFencePost = 0;
    let nFenceRail = 0;
    let nPebbles = 0;
    let nBridge = 0;

    // 1. Modular plank-built timber footbridge for Moss Creek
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

    // 2. Embed roots in the verges, aligned with the ground tangent plane.
    // Avoid fence-like raised bars across the walkable single-track.
    const lateral = new THREE.Vector3(), along = new THREE.Vector3(), normal = new THREE.Vector3();
    const rootOrigin = new THREE.Vector3(), rootEnd = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), yawQ = new THREE.Quaternion();
    for (let i = 0; i < 12; i++) {
      const vIdx = rand() < 0.55 ? 0 : 1;
      if (nRoot[vIdx] >= CAPS.rootPerVariant) continue;
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const density = f.biomeWeights.x * 0.92 + f.biomeWeights.z * 0.6 + f.biomeWeights.y * 0.12;
      if (rand() > density) continue;

      const side = rand() < 0.5 ? -1 : 1;
      const lat = side * (1.42 + rand() * 1.55);
      const yaw = Math.atan2(-f.tangent.x, -f.tangent.z) + side * (1.00 + rand() * .50);
      ground(rootOrigin, f, lat);
      ground(lateral, f, lat + .26).sub(rootOrigin);
      const ds = s + .32 < endS ? .32 : -.32;
      ground(rootEnd, this.trailSpline.getFrameAt(s + ds), lat);
      along.subVectors(rootEnd, rootOrigin).multiplyScalar(Math.sign(ds));
      normal.crossVectors(lateral, along).normalize();
      if (normal.lengthSq()<.9 || normal.y<.15) normal.copy(up);
      dummy.position.copy(rootOrigin).addScaledVector(normal,-.064);
      dummy.quaternion.setFromUnitVectors(up,normal).multiply(
        yawQ.setFromAxisAngle(up,yaw + (rand()-.5)*.11));
      dummy.scale.set(.53 + rand()*.48, .33 + rand()*.24, .55 + rand()*.50);
      dummy.updateMatrix();
      roots[vIdx].setMatrixAt(nRoot[vIdx]++, dummy.matrix);
    }

    // 3. Stratified faceted boulders along banks, creek bed, talus barrens & gorge ledges
    for (let i = 0; i < 20; i++) {
      const vIdx = Math.floor(rand() * 3);
      if (nBoulder[vIdx] >= CAPS.boulderPerVariant) continue;
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const wBarrens = f.biomeWeights.barrens || 0;
      const wGorge = f.biomeWeights.gorge || 0;
      const wMeadow = f.biomeWeights.meadow || 0;
      const chance = (0.45 + wBarrens * 0.52 + wGorge * 0.35) * (1.0 - wMeadow * 0.85);
      if (rand() > chance) continue;

      const isCreek = f.biomeWeights.z > 0.35;
      const side = wGorge > 0.45 ? (rand() < 0.82 ? 1 : -1) : isCreek ? (rand() < 0.75 ? 1 : -1) : rand() < 0.5 ? -1 : 1;
      const u =
        isCreek && side > 0
          ? 3.4 + rand() * 11.8 // Shoreline & partially submerged stream rocks in Moss Creek
          : side * (wGorge > 0.45 && side < 0 ? 1.5 + rand() * 1.1 : 1.85 + rand() * (12.5 + wBarrens * 9.0));
      ground(dummy.position, f, u, 0.14);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      const bScale = 1.0 + wBarrens * 0.45;
      dummy.scale.set((0.55 + rand() * 1.05) * bScale, (0.45 + rand() * 0.68) * bScale, (0.55 + rand() * 1.05) * bScale);
      dummy.updateMatrix();

      const idx = nBoulder[vIdx]++;
      boulders[vIdx].setMatrixAt(idx, dummy.matrix);
      const tintIdx = f.biomeWeights.z > 0.45 || wGorge > 0.45 ? 3 : Math.floor(rand() * 3);
      tmpColor.copy(ROCK_TINTS[tintIdx]).multiplyScalar(0.88 + rand() * 0.24);
      boulders[vIdx].setColorAt(idx, tmpColor);
    }

    // 4. Dramatic large stratified rocky outcrops / mega boulders (dense in Boulder Barrens)
    for (let i = 0; i < 11; i++) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const wBarrens = f.biomeWeights.barrens || 0;
      const wGorge = f.biomeWeights.gorge || 0;
      const wMeadow = f.biomeWeights.meadow || 0;
      const chance = (0.26 + wBarrens * 0.72 + wGorge * 0.42) * (1.0 - wMeadow * 0.88);
      if (rand() > chance) continue;

      const vIdx = Math.floor(rand() * 3);
      if (nMega[vIdx] >= CAPS.megaBoulderPerVariant) continue;
      const side = wGorge > 0.4 ? 1 : rand() < 0.5 ? -1 : 1;
      const u = side * (wGorge > 0.4 ? 3.4 + rand() * 9.5 : 4.2 + rand() * (17.0 + wBarrens * 10.0));
      ground(dummy.position, f, u, 0.75);
      dummy.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI * 2, (rand() - 0.5) * 0.28);
      // Keep nearby forest silhouettes secondary to the vertical tree corridor;
      // preserve the large geological heroes and the silhouette of the Barrens.
      const verge = f.biomeWeights.x * (1 - THREE.MathUtils.smoothstep(Math.abs(u), 5, 13));
      const mBoost = (1.0 + wBarrens * 0.55) * (1 - .45 * verge);
      dummy.scale.set((2.5 + rand() * 3.0) * mBoost, (2.0 + rand() * 2.8) * mBoost, (2.3 + rand() * 2.8) * mBoost);
      dummy.updateMatrix();

      const idx = nMega[vIdx]++;
      megas[vIdx].setMatrixAt(idx, dummy.matrix);
      tmpColor.copy(ROCK_TINTS[Math.floor(rand() * ROCK_TINTS.length)]).multiplyScalar(0.84 + rand() * 0.26);
      megas[vIdx].setColorAt(idx, tmpColor);
    }

    // 4b. Towering Monoliths: Boulder Barrens Monolith Gate Set-Piece + Cliffside Gorge Wall Buttresses
    for (let i = 0; i < 8 && nMonolith < CAPS.monolith; i++) {
      const s = startS + (i + 0.5) * ((endS - startS) / 8);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const wBarrens = f.biomeWeights.barrens || 0;
      const wGorge = f.biomeWeights.gorge || 0;
      const isGate = f.setPiece && f.setPiece.type === 'monolith_gate';

      if (isGate && i % 2 === 0) {
        // Coupled Monolith Gate: towering granite pillars framing both sides of the barrens trail
        for (const side of [-1, 1]) {
          if (nMonolith >= CAPS.monolith) break;
          const u = side * (3.8 + rand() * 2.6);
          ground(dummy.position, f, u, 0.8);
          dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, -side * (0.08 + rand() * 0.14));
          dummy.scale.set(1.8 + rand() * 1.1, 2.0 + rand() * 1.3, 1.7 + rand() * 1.0);
          dummy.updateMatrix();
          slot.monolith.setMatrixAt(nMonolith, dummy.matrix);
          tmpColor.copy(ROCK_TINTS[Math.floor(rand() * 3)]).multiplyScalar(0.86 + rand() * 0.20);
          slot.monolith.setColorAt(nMonolith, tmpColor);
          nMonolith++;
        }
      } else if (wBarrens > 0.35 && rand() < 0.45) {
        const side = rand() < 0.5 ? -1 : 1;
        const u = side * (7.5 + rand() * 20.0);
        ground(dummy.position, f, u, 0.9);
        dummy.rotation.set((rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
        dummy.scale.set(2.0 + rand() * 1.6, 2.2 + rand() * 1.8, 1.8 + rand() * 1.4);
        dummy.updateMatrix();
        slot.monolith.setMatrixAt(nMonolith, dummy.matrix);
        tmpColor.copy(ROCK_TINTS[Math.floor(rand() * 3)]).multiplyScalar(0.85 + rand() * 0.22);
        slot.monolith.setColorAt(nMonolith, tmpColor);
        nMonolith++;
      } else if (wGorge > 0.35 && rand() < 0.88) {
        // Protruding cliff buttresses on BOTH right gorge wall (+3..+8m) AND left opposite canyon wall (-16..-29m)
        const isLeftWall = i % 2 === 1;
        const u = isLeftWall ? -(16.5 + rand() * 12.0) : 3.2 + rand() * 5.2;
        ground(dummy.position, f, u, 2.4);
        dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, isLeftWall ? -(0.08 + rand() * 0.14) : 0.10 + rand() * 0.16);
        const sBoost = isLeftWall ? 1.60 : 1.0;
        dummy.scale.set((1.9 + rand() * 1.4) * sBoost, (2.8 + rand() * 2.2) * sBoost, (1.8 + rand() * 1.4) * sBoost);
        dummy.updateMatrix();
        slot.monolith.setMatrixAt(nMonolith, dummy.matrix);
        tmpColor.copy(ROCK_TINTS[isLeftWall ? 1 : 3]).multiplyScalar(0.82 + rand() * 0.22);
        slot.monolith.setColorAt(nMonolith, tmpColor);
        nMonolith++;
      }
    }

    // 5. Splintered fallen mossy logs
    for (let i = 0; i < 4; i++) {
      const vIdx = rand() < 0.5 ? 0 : 1;
      if (nLog[vIdx] >= CAPS.logPerVariant) continue;
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge || f.biomeWeights.x + f.biomeWeights.z * 0.5 < 0.3) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (3.2 + rand() * 8.0);
      ground(dummy.position, f, u, 0.06);
      dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar(0.82 + rand() * 0.52);
      dummy.updateMatrix();
      logs[vIdx].setMatrixAt(nLog[vIdx]++, dummy.matrix);
    }

    // 6. Hero Set-Dressing: Trailside Alpine Cairns (Sunset Ridge overlooks & biome edges)
    if (rand() < 0.55 && nCairn < CAPS.cairn) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      const wBarrens = f.biomeWeights.barrens || 0;
      const wGorge = f.biomeWeights.gorge || 0;
      if (!f.isBridge && (f.biomeWeights.y > 0.25 || wBarrens > 0.25 || wGorge > 0.25 || (f.biomeWeights.x < 0.85 && f.biomeWeights.z < 0.85))) {
        const side = f.biomeWeights.y > 0.4 ? -1 : rand() < 0.5 ? -1 : 1;
        const u = side * (1.75 + rand() * 1.1);
        ground(dummy.position, f, u, 0.02);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.85 + rand() * 0.45);
        dummy.updateMatrix();
        slot.cairn.setMatrixAt(nCairn, dummy.matrix);
        tmpColor.copy(ROCK_TINTS[Math.floor(rand() * 3)]).multiplyScalar(0.95);
        slot.cairn.setColorAt(nCairn, tmpColor);
        nCairn++;
      }
    }

    // 7. Hero Set-Dressing: Weathered Broken Snags / Stumps in forest & creek clearings
    for (let i = 0; i < 3 && nSnag < CAPS.snag; i++) {
      if (rand() > 0.48) continue;
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge || f.biomeWeights.y > 0.7 || (f.biomeWeights.meadow || 0) > 0.35) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (2.6 + rand() * 10.5);
      if (f.biomeWeights.z > 0.25 && u > 2.6 && u < 17.0) continue;
      ground(dummy.position, f, u, 0.10);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar(0.75 + rand() * 0.65);
      dummy.updateMatrix();
      slot.snag.setMatrixAt(nSnag++, dummy.matrix);
    }

    // 8. Plumb Vertical Posts + Point-to-Point Slope-Hugging Rails for Sunlit Meadow Fences
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const railDummy = new THREE.Object3D();
    const fenceStep = 3.0;
    for (let s = startS; s < endS; s += fenceStep) {
      const f0 = this.trailSpline.getFrameAt(s);
      const f1 = this.trailSpline.getFrameAt(s + fenceStep);
      if (f0.isBridge || f1.isBridge) continue;
      if ((f0.biomeWeights.meadow || 0) < 0.45 || (f1.biomeWeights.meadow || 0) < 0.45) continue;

      const rightOn = Math.sin(s * 0.045 + 0.5) > -0.20;
      const leftOn = Math.sin(s * 0.045 + 2.8) > 0.15;
      const yaw0 = Math.atan2(-f0.tangent.x, -f0.tangent.z);

      for (const side of [1, -1]) {
        if (side === 1 && !rightOn) continue;
        if (side === -1 && !leftOn) continue;
        if (nFencePost >= CAPS.fencePost || nFenceRail >= CAPS.fenceRail) continue;

        const u = side * 2.35;
        ground(pA, f0, u);
        ground(pB, f1, u);

        // Plumb vertical post at pA (strictly upright along world +Y, never tilted by hill pitch)
        dummy.position.copy(pA);
        dummy.rotation.set(0, yaw0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slot.fencePost.setMatrixAt(nFencePost++, dummy.matrix);

        // Also place closing end-post at pB on the last step of the chunk or stretch
        if (s + fenceStep >= endS && nFencePost < CAPS.fencePost) {
          dummy.position.copy(pB);
          dummy.rotation.set(0, yaw0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          slot.fencePost.setMatrixAt(nFencePost++, dummy.matrix);
        }

        // Exact point-to-point twin rails spanning pA -> pB along any slope or curve
        const dist = pA.distanceTo(pB);
        railDummy.position.copy(pA);
        railDummy.up.set(0, 1, 0);
        railDummy.lookAt(pB);
        railDummy.scale.set(1, 1, dist);
        railDummy.updateMatrix();
        slot.fenceRail.setMatrixAt(nFenceRail++, railDummy.matrix);
      }
    }

    // 9. Embedded Trailside Pebbles & Gravel Stones (adds tactile ground realism on rocky & dirt trails)
    for (let i = 0; i < CAPS.pebbles; i++) {
      const s = startS + rand() * (endS - startS);
      const f = this.trailSpline.getFrameAt(s);
      if (f.isBridge) continue;
      const wBarrens = f.biomeWeights.barrens || 0;
      const wGorge = f.biomeWeights.gorge || 0;
      const wMeadow = f.biomeWeights.meadow || 0;
      const pebbleChance = 0.42 + wBarrens * 0.55 + wGorge * 0.52 - wMeadow * 0.20;
      if (rand() > pebbleChance) continue;

      const side = rand() < 0.5 ? -1 : 1;
      const u = side * (0.95 + rand() * 1.45);
      ground(dummy.position, f, u, 0.015);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const pSc = 0.75 + rand() * 0.85;
      dummy.scale.set(pSc, pSc * (0.7 + rand() * 0.4), pSc);
      dummy.updateMatrix();
      slot.pebbles.setMatrixAt(nPebbles, dummy.matrix);
      tmpColor.copy(ROCK_TINTS[Math.floor(rand() * ROCK_TINTS.length)]).multiplyScalar(0.92 + rand() * 0.16);
      slot.pebbles.setColorAt(nPebbles, tmpColor);
      nPebbles++;
    }

    for (let v = 0; v < 2; v++) {
      roots[v].count = nRoot[v];
      logs[v].count = nLog[v];
    }
    for (let v = 0; v < 3; v++) {
      boulders[v].count = nBoulder[v];
      megas[v].count = nMega[v];
    }
    slot.monolith.count = nMonolith;
    slot.cairn.count = nCairn;
    slot.snag.count = nSnag;
    slot.fencePost.count = nFencePost;
    slot.fenceRail.count = nFenceRail;
    slot.pebbles.count = nPebbles;
    slot.bridge.count = nBridge;

    this.lastVisibilityS = -Infinity;
    for (const key of Object.keys(slot)) {
      const m=slot[key];
      m.userData.fullCount=m.count;
      if (m.count) {
        m.computeBoundingSphere(); // matrices are world positions, changed whenever a slot recycles
        m.boundingSphere.radius += .12;
      }
      slot[key].instanceMatrix.needsUpdate = true;
      if (slot[key].instanceColor) slot[key].instanceColor.needsUpdate = true;
      slot[key].visible = slot[key].count > 0;
    }
  }

  setQuality(profile) {
    this.rank=THREE.MathUtils.clamp(Math.round(profile?.rank ?? 2),0,3);
    this.lastVisibilityS=-Infinity;
  }

  updateVisibility(playerS) {
    if (Math.abs(playerS-this.lastVisibilityS)<.75) return;
    this.lastVisibilityS=playerS;
    const p=this.trailSpline.getFrameAt(playerS).position;
    const near=[26,40,58,82][this.rank];
    for (const slot of this.activeSlots.values()) {
      for (const key of ['pebbles','root0','root1','log0','log1','boulder0','boulder1','boulder2']) {
        const m=slot[key], sphere=m.boundingSphere;
        if (!m.userData.fullCount || !sphere) continue;
        const d=Math.max(0,p.distanceTo(sphere.center)-sphere.radius);
        const horizon=key==='pebbles'?near:key.startsWith('root')?near*1.35:key.startsWith('log')?near*2.2:near*3.3;
        const density=key.startsWith('root')?.56:1;
        m.count=Math.round(m.userData.fullCount*density*(1-THREE.MathUtils.smoothstep(d,horizon*.67,horizon)));
        m.visible=m.count>0;
      }
      // Bridges, fence continuity, monoliths, and skyline rocks are never density-thinned.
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
