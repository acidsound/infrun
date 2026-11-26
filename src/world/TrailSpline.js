import * as THREE from 'three';
import { CONFIG } from '../config.js';

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Infinite C2-continuous 3D spline generator with arc-length parameterization,
 * uphill/downhill slopes, winding left/right curves, and 3-biome blending:
 * (x = Spruce Forest, y = Sunset Ridge, z = Moss Creek).
 */
export class TrailSpline {
  constructor() {
    this.segmentLength = CONFIG.TRAIL.segmentLength;
    this.nodes = [];
    this._pos = new THREE.Vector3(0, 0, 0);

    this.nodes.push({
      s: 0,
      pos: this._pos.clone(),
      heading: 0,
      pitch: 0,
    });

    this.ensureGeneratedAhead(450);
  }

  ensureGeneratedAhead(playerS) {
    const targetS = playerS + 480;
    const maxPitchRad = THREE.MathUtils.degToRad(CONFIG.TRAIL.maxPitchDeg);

    while (this.nodes[this.nodes.length - 1].s < targetS) {
      const prev = this.nodes[this.nodes.length - 1];
      const nextS = prev.s + this.segmentLength;

      const rawTurn =
        Math.sin(nextS * 0.017) * 0.48 +
        Math.sin(nextS * 0.041 + 1.3) * 0.34 +
        Math.cos(nextS * 0.089 + 0.5) * 0.18;

      const maxHeading = THREE.MathUtils.degToRad(56);
      const restore = -prev.heading * 0.14;
      const dHeading = THREE.MathUtils.clamp(rawTurn * 0.18 + restore, -0.22, 0.22);
      const heading = THREE.MathUtils.clamp(prev.heading + dHeading, -maxHeading, maxHeading);

      const rawSlope =
        Math.sin(nextS * 0.014 + 0.4) * 0.55 +
        Math.cos(nextS * 0.036 + 2.1) * 0.35 +
        Math.sin(nextS * 0.072) * 0.10;
      const pitch = THREE.MathUtils.clamp(rawSlope * maxPitchRad, -maxPitchRad, maxPitchRad);

      const cosP = Math.cos(pitch);
      const dx = -Math.sin(heading) * cosP * this.segmentLength;
      const dy = Math.sin(pitch) * this.segmentLength;
      const dz = -Math.cos(heading) * cosP * this.segmentLength;

      const nextPos = prev.pos.clone().add(new THREE.Vector3(dx, dy, dz));
      this.nodes.push({
        s: nextS,
        pos: nextPos,
        heading,
        pitch,
      });
    }
  }

  getBiomeWeights(s) {
    const zoneLen = CONFIG.BIOMES.zoneLength;
    const blendLen = CONFIG.BIOMES.blendLength;
    const clampedS = Math.max(0, s);
    const totalCycle = zoneLen * 3;
    const cycleS = clampedS % totalCycle;

    const idx = Math.floor(cycleS / zoneLen);
    const localS = cycleS - idx * zoneLen;

    const weights = [0, 0, 0];
    const nextIdx = (idx + 1) % 3;

    if (localS > zoneLen - blendLen) {
      const t = smoothstep(zoneLen - blendLen, zoneLen, localS);
      weights[idx] = 1 - t;
      weights[nextIdx] = t;
    } else {
      weights[idx] = 1;
    }

    return new THREE.Vector3(weights[0], weights[1], weights[2]);
  }

  isBridgeAt(s) {
    const zoneLen = CONFIG.BIOMES.zoneLength;
    const cycleS = Math.max(0, s) % (zoneLen * 3);
    const idx = Math.floor(cycleS / zoneLen);
    if (idx !== 2) return false; // Zone 3 = Moss Creek (index 2)
    const localS = cycleS - idx * zoneLen;
    return localS >= 95 && localS <= 121;
  }

  _samplePosition(s) {
    const clampedS = Math.max(0, s);
    this.ensureGeneratedAhead(clampedS);

    const idx = Math.min(
      Math.floor(clampedS / this.segmentLength),
      this.nodes.length - 2
    );
    const t = (clampedS - idx * this.segmentLength) / this.segmentLength;

    const p0 = this.nodes[Math.max(0, idx - 1)].pos;
    const p1 = this.nodes[idx].pos;
    const p2 = this.nodes[Math.min(this.nodes.length - 1, idx + 1)].pos;
    const p3 = this.nodes[Math.min(this.nodes.length - 1, idx + 2)].pos;

    const t2 = t * t;
    const t3 = t2 * t;
    const out = new THREE.Vector3();
    out.x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    out.y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
    out.z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
    return out;
  }

  getFrameAt(s) {
    const clampedS = Math.max(0, s);
    const eps = 0.5;
    const pA = this._samplePosition(Math.max(0, clampedS - eps));
    const p = this._samplePosition(clampedS);
    const pB = this._samplePosition(clampedS + eps);

    const tangent = pB.clone().sub(pA).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const pitch = Math.asin(THREE.MathUtils.clamp(tangent.y, -0.99, 0.99));

    const tA = p.clone().sub(pA).setY(0).normalize();
    const tB = pB.clone().sub(p).setY(0).normalize();
    const crossY = tA.z * tB.x - tA.x * tB.z;
    const curvature = crossY / eps;

    return {
      s: clampedS,
      position: p,
      tangent,
      right,
      up,
      curvature,
      pitch,
      biomeWeights: this.getBiomeWeights(clampedS),
      isBridge: this.isBridgeAt(clampedS),
    };
  }

  /**
   * Deterministic lateral terrain height offset relative to spline centerline Y.
   * Features a sunken single-track trail with organic mossy forest embankments.
   */
  getTerrainHeightOffset(s, lateralU, biomeWeights) {
    const absU = Math.abs(lateralU);
    const pathHalf = 1.15;

    // Single-track carved earth trough with worn twin foot-track camber
    if (absU <= pathHalf) {
      const normU = absU / pathHalf;
      const trough = -0.15 * (1.0 - normU * normU);
      const micro = Math.sin(s * 1.4 + lateralU * 2.1) * 0.015;
      return trough + micro;
    }

    // Crisp raised mossy/grassy verge lip flanking the single-track path
    const lipBlend = smoothstep(1.12, 1.65, absU);
    const edgeBlend = smoothstep(1.15, 2.6, absU);
    const distOut = Math.max(0, absU - 1.45);
    const lipLift = 0.18 * lipBlend;

    // Zone 1: Spruce Forest — raised mossy embankments flanking the single-track trail
    const forestBank =
      lipLift +
      (Math.min(0.28 + distOut * 0.16, 4.0) +
        Math.sin(s * 0.11 + lateralU * 0.42) * 0.40 +
        Math.cos(s * 0.27 - lateralU * 0.65) * 0.14) *
        edgeBlend;

    // Zone 2: Sunset Ridge — dramatic misty valley drop-off on left, sunlit grassy hill on right
    let ridgeOffset = lipLift;
    if (lateralU < -pathHalf) {
      ridgeOffset += (-Math.min(distOut * 0.34, 12.0) + Math.sin(s * 0.05) * 0.65) * edgeBlend;
    } else {
      ridgeOffset += (Math.min(0.22 + distOut * 0.24, 6.8) + Math.cos(s * 0.06 + lateralU * 0.25) * 0.55) * edgeBlend;
    }

    // Zone 3: Moss Creek — sunken rocky stream channel on the right (+5..+16) or under bridge
    let creekOffset =
      lipLift +
      (Math.min(0.24 + distOut * 0.12, 3.0) + Math.sin(s * 0.08 + lateralU * 0.3) * 0.32) * edgeBlend;
    if (lateralU > 2.8 && lateralU < 17.0) {
      const channel = Math.sin(((lateralU - 2.8) / 14.2) * Math.PI);
      creekOffset -= channel * 1.75;
    }
    if (this.isBridgeAt(s)) {
      const underBridge = 1.0 - smoothstep(1.6, 8.5, absU);
      creekOffset -= underBridge * 1.45;
    }

    const w = biomeWeights || this.getBiomeWeights(s);
    return forestBank * w.x + ridgeOffset * w.y + creekOffset * w.z;
  }

  projectToSpline(worldPos, hintS = 0) {
    let bestS = Math.max(0, hintS);
    let bestDistSq = Infinity;

    const searchMin = Math.max(0, hintS - 18);
    const searchMax = hintS + 26;

    for (let s = searchMin; s <= searchMax; s += 1.5) {
      const p = this._samplePosition(s);
      const dx = worldPos.x - p.x;
      const dz = worldPos.z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = s;
      }
    }

    const refineMin = Math.max(0, bestS - 1.5);
    const refineMax = bestS + 1.5;
    for (let s = refineMin; s <= refineMax; s += 0.25) {
      const p = this._samplePosition(s);
      const dx = worldPos.x - p.x;
      const dz = worldPos.z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = s;
      }
    }

    const frame = this.getFrameAt(bestS);
    const delta = new THREE.Vector3().subVectors(worldPos, frame.position);
    const lateralOffset = delta.x * frame.right.x + delta.z * frame.right.z;

    return {
      s: bestS,
      lateralOffset,
      closestPoint: frame.position,
      tangent: frame.tangent,
      right: frame.right,
      up: frame.up,
      curvature: frame.curvature,
      pitch: frame.pitch,
      isBridge: frame.isBridge,
      biomeWeights: frame.biomeWeights,
    };
  }

  getTerrainHeightAt(worldPos, hintS = 0) {
    const proj = this.projectToSpline(worldPos, hintS);
    if (proj.isBridge && Math.abs(proj.lateralOffset) < 1.65) {
      return proj.closestPoint.y + 0.08;
    }
    const offset = this.getTerrainHeightOffset(proj.s, proj.lateralOffset, proj.biomeWeights);
    return proj.closestPoint.y + offset;
  }
}
