import * as THREE from 'three';
import { CONFIG } from '../config.js';

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic 2D value noise for domain-warped fBm & ridged multifractal relief
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function hash1Int(n) {
  let x = (n * 1664525 + 1013904223) >>> 0;
  x = ((x ^ (x >>> 16)) * 2246822507) >>> 0;
  return (x >>> 0) / 4294967296;
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (valueNoise2D(x * freq, z * freq) * 2.0 - 1.0);
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum / norm;
}

function ridgedNoise2D(x, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise2D(x * freq, z * freq) * 2.0 - 1.0);
    sum += amp * n * n;
    norm += amp;
    freq *= 2.12;
    amp *= 0.46;
  }
  return sum / norm;
}

function domainWarpedFbm(s, u, scale = 0.045) {
  const sx = s * scale;
  const su = u * scale;
  const wx = fbm2D(sx + 4.3, su - 2.1, 2) * 1.15;
  const wu = fbm2D(sx - 7.9, su + 5.7, 2) * 1.15;
  return fbm2D(sx + wx, su + wu, 3);
}

/**
 * Coherent ecological & geological Biome Transition Graph (Markov Chain):
 *  0: Spruce Forest   -> Sunset Ridge (1), Moss Creek (2)
 *  1: Sunset Ridge    -> Boulder Barrens (3), Cliffside Gorge (4), Spruce Forest (0)
 *  2: Moss Creek      -> Spruce Forest (0), Cliffside Gorge (4)
 *  3: Boulder Barrens -> Cliffside Gorge (4), Sunset Ridge (1)
 *  4: Cliffside Gorge -> Moss Creek (2), Boulder Barrens (3), Sunset Ridge (1)
 */
const BIOME_TRANSITIONS = {
  0: [5, 5, 1, 2], // Dense Spruce Forest frequently releases into Sunlit Meadow
  1: [5, 3, 4],    // Sunset Ridge flows into Sunlit Meadow, Boulder Barrens, or Cliffside Gorge
  2: [5, 5, 0, 4], // Moss Creek opens into Sunlit Meadow, Spruce Forest, or Cliffside Gorge
  3: [4, 1],       // Boulder Barrens leads into Cliffside Gorge or Sunset Ridge
  4: [5, 5, 2, 3], // Narrow Cliffside Gorge frequently releases into wide Sunlit Meadow
  5: [0, 1, 2, 3], // Sunlit Meadow transitions back into Forest, Ridge, Creek, or Barrens
};

// Opening 6-zone arc: Forest -> immediate release into Sunlit Meadow -> Ridge -> Barrens -> Gorge -> Creek
const OPENING_BIOME_SEQUENCE = [0, 5, 1, 3, 4, 2];

/**
 * Infinite C2-continuous 3D spline generator with arc-length parameterization,
 * 5-biome coherent transition graph with variable zone lengths, staggered ecotone
 * blending, and coupled set-piece events (creek bridges, gorge crossings, monolith gates).
 */
export class TrailSpline {
  constructor() {
    this.segmentLength = CONFIG.TRAIL.segmentLength;
    this.nodes = [];
    this.biomeSegments = [];
    this.setPieces = [];
    this._pos = new THREE.Vector3(0, 0, 0);

    this.nodes.push({
      s: 0,
      pos: this._pos.clone(),
      heading: 0,
      pitch: 0,
    });

    this.ensureGeneratedAhead(1400);
  }

  _ensureBiomeSegmentsAhead(targetS) {
    while (
      this.biomeSegments.length === 0 ||
      this.biomeSegments[this.biomeSegments.length - 1].endS < targetS
    ) {
      const segIdx = this.biomeSegments.length;
      const startS = segIdx === 0 ? 0 : this.biomeSegments[segIdx - 1].endS;

      let biome;
      if (segIdx < OPENING_BIOME_SEQUENCE.length) {
        biome = OPENING_BIOME_SEQUENCE[segIdx];
      } else {
        const prevBiome = this.biomeSegments[segIdx - 1].biome;
        const prevPrevBiome = segIdx >= 2 ? this.biomeSegments[segIdx - 2].biome : -1;
        const candidates = BIOME_TRANSITIONS[prevBiome] || [0, 1, 2];

        // Drought guard: guarantee Sunlit Meadow appears at least once every 3 segments
        let segsSinceMeadow = 0;
        for (let k = segIdx - 1; k >= 0; k--) {
          if (this.biomeSegments[k].biome === 5) break;
          segsSinceMeadow++;
        }

        if (segsSinceMeadow >= 3 && candidates.includes(5)) {
          biome = 5;
        } else {
          const filtered = candidates.filter((b) => b !== prevPrevBiome);
          const pool = filtered.length > 0 ? filtered : candidates;
          const pick = Math.floor(hash1Int(segIdx * 31 + 7) * pool.length);
          biome = pool[pick];
        }
      }

      // Variable pacing: give Sunlit Meadow a generous 240-300m stretch to enjoy the open vista
      const lenRand = hash1Int(segIdx * 53 + 19);
      const length =
        biome === 5
          ? Math.round(240 + lenRand * 60)
          : segIdx < OPENING_BIOME_SEQUENCE.length
            ? Math.round(210 + lenRand * 30)
            : Math.round(180 + lenRand * 95);
      const endS = startS + length;
      const blendLen = Math.min(52, Math.round(length * 0.24));

      const seg = {
        index: segIdx,
        biome,
        startS,
        endS,
        length,
        blendLen,
      };
      this.biomeSegments.push(seg);

      // Schedule Coupled Set-Piece Events with ecological/geological causality
      if (biome === 2) {
        // Moss Creek: Creek Crossing Set-Piece (stream channel + water + timber footbridge)
        const bStart = startS + Math.round(length * 0.42);
        this.setPieces.push({
          type: 'creek_bridge',
          biome,
          startS: bStart,
          endS: bStart + 26,
        });
      } else if (biome === 3) {
        // Boulder Barrens: Towering Monolith Gate Set-Piece
        const gStart = startS + Math.round(length * 0.36);
        this.setPieces.push({
          type: 'monolith_gate',
          biome,
          startS: gStart,
          endS: gStart + 42,
        });
      } else if (biome === 4) {
        // Cliffside Gorge: Narrow Chasm Timber Bridge over rushing canyon river
        const cStart = startS + Math.round(length * 0.46);
        this.setPieces.push({
          type: 'gorge_bridge',
          biome,
          startS: cStart,
          endS: cStart + 28,
        });
      }

      // Rare (~22% chance) thrilling Rollercoaster Crest & Plunge set-piece on Ridge, Meadow, or Barrens
      if ((biome === 1 || biome === 3 || biome === 5) && segIdx >= 1 && hash1Int(segIdx * 97 + 41) < 0.24) {
        const rStart = startS + Math.round(length * 0.20);
        this.setPieces.push({
          type: 'rollercoaster',
          biome,
          startS: rStart,
          endS: rStart + 132,
        });
      }
    }
  }

  /**
   * Returns a safe starting arc-length S inside the first segment matching biomeIndex (0..4).
   * Used by Zone Hotkeys (1-5) and debug warpToZone.
   */
  getSegmentStartS(biomeIndex) {
    this._ensureBiomeSegmentsAhead(1600);
    const seg = this.biomeSegments.find((item) => item.biome === biomeIndex);
    if (!seg) return 36;
    return seg.startS + 34;
  }

  ensureGeneratedAhead(playerS) {
    const targetS = playerS + 520;
    this._ensureBiomeSegmentsAhead(targetS + 300);
    const maxPitchRad = THREE.MathUtils.degToRad(CONFIG.TRAIL.maxPitchDeg);

    while (this.nodes[this.nodes.length - 1].s < targetS) {
      const prev = this.nodes[this.nodes.length - 1];
      const nextS = prev.s + this.segmentLength;

      const rawTurn =
        Math.sin(nextS * 0.019) * 0.50 +
        Math.sin(nextS * 0.044 + 1.3) * 0.36 +
        Math.cos(nextS * 0.088 + 0.5) * 0.22;

      const spForTurn = this.getSetPieceAt(nextS);
      const isBridgeSeg = spForTurn && (spForTurn.type === 'creek_bridge' || spForTurn.type === 'gorge_bridge');

      // Sweeping left/right S-curves up to +/-76 deg (still strictly forward -Z so terrain never self-intersects)
      const maxHeading = THREE.MathUtils.degToRad(76);
      const restore = -prev.heading * 0.085;
      let dHeading = THREE.MathUtils.clamp(rawTurn * 0.30 + restore, -0.34, 0.34);
      if (isBridgeSeg) {
        dHeading *= 0.30; // Keep timber bridges smoothly aligned
      }
      const heading = THREE.MathUtils.clamp(prev.heading + dHeading, -maxHeading, maxHeading);

      const rawSlope =
        Math.sin(nextS * 0.017 + 0.4) * 0.52 +
        Math.cos(nextS * 0.042 + 2.1) * 0.36 +
        Math.sin(nextS * 0.082) * 0.18;
      let pitch = THREE.MathUtils.clamp(rawSlope * maxPitchRad * 1.15, -maxPitchRad, maxPitchRad);

      // Check for rare Rollercoaster Crest & Plunge set-piece (smooth steep +/-22 deg climb & swooping drop)
      const sp = this.getSetPieceAt(nextS);
      if (sp && sp.type === 'rollercoaster') {
        const frac = (nextS - sp.startS) / Math.max(1, sp.endS - sp.startS);
        const envelope = Math.sin(frac * Math.PI); // Smooth entry/exit envelope
        // Climb steep -> crest -> swooping downhill plunge -> secondary rebound hill
        const coasterWave = Math.sin(frac * Math.PI * 2.5);
        const coasterMaxRad = THREE.MathUtils.degToRad(22);
        pitch = THREE.MathUtils.clamp(
          pitch * (1.0 - envelope * 0.65) + coasterWave * envelope * coasterMaxRad,
          -coasterMaxRad,
          coasterMaxRad
        );
      } else if (sp && (sp.type === 'creek_bridge' || sp.type === 'gorge_bridge')) {
        // Keep wooden footbridges gently graded
        pitch *= 0.25;
      }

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
    const clampedS = Math.max(0, s);
    this._ensureBiomeSegmentsAhead(clampedS + 200);

    let segIdx = 0;
    for (let i = 0; i < this.biomeSegments.length; i++) {
      if (clampedS < this.biomeSegments[i].endS) {
        segIdx = i;
        break;
      }
    }

    const seg = this.biomeSegments[segIdx];
    const nextSeg = this.biomeSegments[segIdx + 1];
    const weights = [0, 0, 0, 0, 0, 0];

    if (nextSeg && clampedS > seg.endS - seg.blendLen) {
      const t = smoothstep(seg.endS - seg.blendLen, seg.endS, clampedS);
      weights[seg.biome] += 1 - t;
      weights[nextSeg.biome] += t;
    } else {
      weights[seg.biome] = 1;
    }

    return {
      x: weights[0],       // 0: Spruce Forest
      y: weights[1],       // 1: Sunset Ridge
      z: weights[2],       // 2: Moss Creek
      barrens: weights[3], // 3: Boulder Barrens
      gorge: weights[4],   // 4: Cliffside Gorge
      meadow: weights[5],  // 5: Sunlit Meadow
      weights,
    };
  }

  getSetPieceAt(s) {
    const clampedS = Math.max(0, s);
    for (let i = 0; i < this.setPieces.length; i++) {
      const sp = this.setPieces[i];
      if (clampedS >= sp.startS && clampedS <= sp.endS) {
        return sp;
      }
    }
    return null;
  }

  isBridgeAt(s) {
    const sp = this.getSetPieceAt(s);
    return sp !== null && (sp.type === 'creek_bridge' || sp.type === 'gorge_bridge');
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

    const setPiece = this.getSetPieceAt(clampedS);

    return {
      s: clampedS,
      position: p,
      tangent,
      right,
      up,
      curvature,
      pitch,
      biomeWeights: this.getBiomeWeights(clampedS),
      setPiece,
      isBridge: setPiece !== null && (setPiece.type === 'creek_bridge' || setPiece.type === 'gorge_bridge'),
    };
  }

  /**
   * Deterministic lateral terrain height offset relative to spline centerline Y.
   * Blends all 5 biomes with domain-warped fBm, ridged strata, arid boulder barrens,
   * and dramatic asymmetric cliffside gorge walls & chasms.
   */
  getTerrainHeightOffset(s, lateralU, biomeWeights) {
    const absU = Math.abs(lateralU);
    const pathHalf = 1.15;

    // Subtle natural single-track footpath flush with the surrounding rolling terrain (no artificial trench)
    if (absU <= pathHalf) {
      const normU = absU / pathHalf;
      const trough = -0.035 * (1.0 - normU * normU);
      const micro = fbm2D(s * 0.45, lateralU * 0.9, 2) * 0.014;
      return trough + micro;
    }

    const w = biomeWeights || this.getBiomeWeights(s);
    const wForest = w.x || 0;
    const wRidge = w.y || 0;
    const wCreek = w.z || 0;
    const wBarrens = w.barrens || 0;
    const wGorge = w.gorge || 0;
    const wMeadow = w.meadow || 0;

    // Crisp raised mossy/grassy verge lip flanking the single-track path
    // Reduced on the drop-off side of Cliffside Gorge so the cliff ledge feels thrillingly exposed
    const lipBlend = smoothstep(1.12, 1.65, absU);
    const edgeBlend = smoothstep(1.15, 2.7, absU);
    const distOut = Math.max(0, absU - 1.45);
    const lipUndulation = 0.022 + 0.015 * fbm2D(s * 0.12, lateralU * 0.35, 2);
    const lipLift = lipUndulation * lipBlend;

    const warpedFbm = domainWarpedFbm(s, lateralU, 0.042);
    const detailFbm = fbm2D(s * 0.16, lateralU * 0.22, 2);
    const ridged = ridgedNoise2D(s * 0.036 + 11.2, lateralU * 0.055 - 3.4, 3);
    const reliefScale = Math.min(1.0, distOut / 12.0);

    const setPiece = this.getSetPieceAt(s);
    const isBridge = setPiece !== null && (setPiece.type === 'creek_bridge' || setPiece.type === 'gorge_bridge');

    // 0. Spruce Forest — broad, open rolling alpine woodland hills (no narrow enclosing banks)
    const farHill = smoothstep(5.5, 28.0, distOut) * 3.8;
    const forestBank =
      lipLift +
      (farHill + warpedFbm * (0.55 + reliefScale * 2.1) + detailFbm * 0.18) * edgeBlend;

    // 1. Sunset Ridge — scenic forested valley slope on left (gentler drop for clean transitions), ridged hill on right
    let ridgeOffset = lipLift;
    if (lateralU < -pathHalf) {
      const drop = -Math.min(distOut * 0.24, 9.2);
      const strata = (ridged - 0.5) * (0.9 + reliefScale * 1.4);
      ridgeOffset += (drop + warpedFbm * 1.05 + strata) * edgeBlend;
    } else {
      const climb = Math.min(0.24 + distOut * 0.26, 8.2);
      const crest = ridged * (1.2 + reliefScale * 2.1);
      ridgeOffset += (climb + warpedFbm * 0.95 + crest * 0.55 + detailFbm * 0.22) * edgeBlend;
    }

    // 2. Moss Creek — clear sunken stream channel (+4.2..+14.8) so glistening water sits visibly below lush banks
    const creekBase = Math.min(0.20 + distOut * 0.085, 2.8);
    let creekOffset =
      lipLift +
      (creekBase + warpedFbm * (0.55 + reliefScale * 0.9) + detailFbm * 0.18) * edgeBlend;
    if (lateralU > 3.6 && lateralU < 15.6) {
      const channel = Math.sin(((lateralU - 3.6) / 12.0) * Math.PI);
      const bedRough = (ridged - 0.45) * 0.28;
      creekOffset -= Math.pow(channel, 0.72) * (2.65 - bedRough);
    }
    if (isBridge && setPiece.type === 'creek_bridge') {
      const underBridge = 1.0 - smoothstep(1.6, 8.5, absU);
      creekOffset -= underBridge * 1.45;
    }

    // 3. Boulder Barrens — wide, wind-scoured arid alpine plateau with terraced rocky mounds
    const barrensTerrace = Math.min(0.18 + distOut * 0.085, 3.6);
    const barrensSteps = Math.floor((ridged * 3.0)) * 0.35 + (ridged - 0.5) * 1.4;
    const barrensOffset =
      lipLift * 0.65 +
      (barrensTerrace + warpedFbm * (0.95 + reliefScale * 1.55) + barrensSteps * reliefScale + detailFbm * 0.30) *
        edgeBlend;

    // 4. Cliffside Gorge — dizzying narrow canyon:
    //    Right (+u): steep towering stratified cliff wall (+18m..+24m) hugging the trail
    //    Left (-u): sheer chasm drop (-14m..-17m) with rushing river at bottom, rising into opposite cliff wall beyond -18m
    let gorgeOffset = 0;
    if (lateralU > pathHalf) {
      const wallRise = smoothstep(1.25, 11.5, absU) * 16.5 + Math.min(distOut * 0.32, 7.5);
      const ledgeStrata = Math.sin(absU * 0.85 + s * 0.06) * 0.75 + (ridged - 0.35) * 2.8;
      gorgeOffset = lipLift * 0.5 + (wallRise + ledgeStrata * reliefScale + warpedFbm * 1.2) * edgeBlend;
    } else {
      // Sheer canyon drop on left (-2..-15), then terraced opposing rocky cliff wall (-16..-44)
      const dropRamp = smoothstep(1.25, 7.5, absU);
      const chasmDepth = -13.2 * dropRamp;
      const rawWall = smoothstep(14.0, 32.0, absU);
      // Terraced cliff steps break up the smooth ramp silhouette into real canyon strata
      const terraced = rawWall * 19.5 + Math.sin(rawWall * Math.PI * 4.0) * 0.95 * rawWall;
      const canyonNoise = (ridged - 0.35) * 3.1 * reliefScale + warpedFbm * 1.4;
      gorgeOffset = (chasmDepth + terraced + canyonNoise) * edgeBlend;
    }
    if (isBridge && setPiece.type === 'gorge_bridge') {
      // Deep chasm directly under the gorge crossing bridge
      const chasmUnder = 1.0 - smoothstep(1.2, 11.0, absU);
      gorgeOffset -= chasmUnder * 9.5;
    }

    // 5. Sunlit Meadow — wide, gently rolling open green hills (360-degree liberating horizon)
    const meadowRoll =
      domainWarpedFbm(s, lateralU, 0.024) * (0.45 + reliefScale * 1.85) +
      Math.sin(s * 0.018 + lateralU * 0.04) * 0.55 * reliefScale;
    const meadowOffset = lipLift * 0.45 + (0.06 + distOut * 0.025 + meadowRoll) * edgeBlend;

    return (
      forestBank * wForest +
      ridgeOffset * wRidge +
      creekOffset * wCreek +
      barrensOffset * wBarrens +
      gorgeOffset * wGorge +
      meadowOffset * wMeadow
    );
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
      setPiece: frame.setPiece,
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
