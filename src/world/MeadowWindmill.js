import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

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

function buildTowerParts() {
  // Stone masonry base + tapered whitewashed plaster tower + timber gallery + roof cap
  const stoneParts = [];
  const base = new THREE.CylinderGeometry(2.35, 2.75, 2.8, 12);
  base.translate(0, 1.4, 0);
  stoneParts.push(base);

  const plinth = new THREE.CylinderGeometry(2.82, 3.05, 0.75, 12);
  plinth.translate(0, 0.375, 0);
  stoneParts.push(plinth);

  const plasterParts = [];
  const body = new THREE.CylinderGeometry(1.42, 2.28, 7.6, 12);
  body.translate(0, 6.55, 0);
  plasterParts.push(body);

  const roofParts = [];
  const dome = new THREE.ConeGeometry(1.66, 2.25, 12);
  dome.translate(0, 11.4, 0);
  roofParts.push(dome);

  // Wooden wrap-around balcony deck, railings, and doorway frame
  const woodParts = [];
  const deck = new THREE.CylinderGeometry(3.05, 2.95, 0.24, 12);
  deck.translate(0, 2.88, 0);
  woodParts.push(deck);

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const post = new THREE.BoxGeometry(0.12, 0.92, 0.12);
    post.translate(Math.cos(ang) * 2.88, 3.4, Math.sin(ang) * 2.88);
    woodParts.push(post);
  }
  const railRing = new THREE.TorusGeometry(2.88, 0.06, 6, 18);
  railRing.rotateX(Math.PI / 2);
  railRing.translate(0, 3.82, 0);
  woodParts.push(railRing);

  const doorFrame = new THREE.BoxGeometry(1.05, 1.75, 0.35);
  doorFrame.translate(0, 0.9, 2.55);
  woodParts.push(doorFrame);

  // Rotor hub housing jutting from upper tower
  const nacelle = new THREE.CylinderGeometry(0.32, 0.38, 1.35, 8);
  nacelle.rotateX(Math.PI / 2);
  nacelle.translate(0, 10.1, 1.45);
  woodParts.push(nacelle);

  return {
    stoneGeo: safeMerge(stoneParts),
    plasterGeo: safeMerge(plasterParts),
    roofGeo: safeMerge(roofParts),
    woodGeo: safeMerge(woodParts),
  };
}

function buildSailAssembly() {
  const sparParts = [];
  const clothParts = [];

  const hub = new THREE.CylinderGeometry(0.36, 0.36, 0.55, 10);
  hub.rotateX(Math.PI / 2);
  sparParts.push(hub);

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const armLen = 5.4;

    // Main wooden stock spar
    const stock = new THREE.BoxGeometry(0.18, armLen, 0.16);
    stock.translate(0, armLen * 0.5 + 0.25, 0);
    stock.rotateZ(ang);
    sparParts.push(stock);

    // Lattice crossbars along each sail
    for (let r = 0; r < 6; r++) {
      const ry = 1.45 + r * 0.78;
      const bar = new THREE.BoxGeometry(1.25, 0.07, 0.07);
      bar.translate(0.55, ry, 0.04);
      bar.rotateZ(ang);
      sparParts.push(bar);
    }

    // Outer wooden rail framing the canvas sail
    const outerRail = new THREE.BoxGeometry(0.08, 4.1, 0.08);
    outerRail.translate(1.16, 3.4, 0.04);
    outerRail.rotateZ(ang);
    sparParts.push(outerRail);

    // Warm sunlit canvas sail panel
    const sail = new THREE.PlaneGeometry(1.06, 3.95);
    sail.translate(0.60, 3.4, 0.06);
    sail.rotateZ(ang);
    clothParts.push(sail);
  }

  return {
    sparGeo: safeMerge(sparParts),
    clothGeo: safeMerge(clothParts),
  };
}

/**
 * Pastoral turning hilltop windmill placed on gentle slopes overlooking Sunlit Meadow segments.
 * Sails rotate smoothly driven by sharedUniforms.uWindStrength.
 */
export class MeadowWindmill {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.placedSegments = new Set();
    this.instances = [];

    const tower = buildTowerParts();
    const sails = buildSailAssembly();

    this.geos = { ...tower, ...sails };
    this.mats = {
      stone: materials.rock,
      wood: materials.woodBridge,
      plaster: new THREE.MeshStandardMaterial({
        color: new THREE.Color('#dfd7c4'),
        roughness: 0.94,
        metalness: 0.0,
      }),
      roof: new THREE.MeshStandardMaterial({
        color: new THREE.Color('#96523a'),
        roughness: 0.92,
        metalness: 0.0,
      }),
      cloth: new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ebe2c8'),
        roughness: 0.90,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
      windowGlow: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#f7d58b'),
      }),
    };
  }

  _spawnForSegment(seg) {
    // Place windmill on a gentle hillside overlooking the middle-far reach of the Sunlit Meadow
    const targetS = seg.startS + seg.length * 0.58;
    const frame = this.trailSpline.getFrameAt(targetS);
    const side = seg.index % 2 === 0 ? 1 : -1;
    const u = side * 19.5;
    const terrainY = frame.position.y + this.trailSpline.getTerrainHeightOffset(targetS, u, frame.biomeWeights);

    const group = new THREE.Group();
    group.position.set(
      frame.position.x + frame.right.x * u,
      terrainY - 0.35,
      frame.position.z + frame.right.z * u
    );

    // Orient windmill so sails face diagonally toward the approaching runner
    const approachYaw = Math.atan2(frame.tangent.x, frame.tangent.z);
    group.rotation.y = approachYaw + side * 0.42;

    const stoneMesh = new THREE.Mesh(this.geos.stoneGeo, this.mats.stone);
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    group.add(stoneMesh);

    const plasterMesh = new THREE.Mesh(this.geos.plasterGeo, this.mats.plaster);
    plasterMesh.castShadow = true;
    plasterMesh.receiveShadow = true;
    group.add(plasterMesh);

    const roofMesh = new THREE.Mesh(this.geos.roofGeo, this.mats.roof);
    roofMesh.castShadow = true;
    group.add(roofMesh);

    const woodMesh = new THREE.Mesh(this.geos.woodGeo, this.mats.wood);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    group.add(woodMesh);

    // Small warm sunlit window pane
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.72), this.mats.windowGlow);
    win.position.set(0, 5.4, 2.02);
    group.add(win);

    // Turning sails pivot
    const rotorPivot = new THREE.Group();
    rotorPivot.position.set(0, 10.1, 2.15);
    const sparMesh = new THREE.Mesh(this.geos.sparGeo, this.mats.wood);
    sparMesh.castShadow = true;
    const clothMesh = new THREE.Mesh(this.geos.clothGeo, this.mats.cloth);
    rotorPivot.add(sparMesh);
    rotorPivot.add(clothMesh);
    group.add(rotorPivot);

    this.scene.add(group);
    this.instances.push({
      segIndex: seg.index,
      s: targetS,
      group,
      rotorPivot,
    });
  }

  update(dt, playerS) {
    // Ensure upcoming Sunlit Meadow (biome === 5) segments have their hilltop windmill spawned
    const segments = this.trailSpline.biomeSegments;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.biome !== 5) continue;
      if (seg.startS > playerS + 420 || seg.endS < playerS - 180) continue;
      if (!this.placedSegments.has(seg.index)) {
        this.placedSegments.add(seg.index);
        this._spawnForSegment(seg);
      }
    }

    // Smoothly turn windmill sails & recycle far-behind windmills
    const rotSpeed = 0.38 + sharedUniforms.uWindStrength.value * 0.28;
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const inst = this.instances[i];
      inst.rotorPivot.rotation.z -= dt * rotSpeed;
      if (inst.s < playerS - 240) {
        this.scene.remove(inst.group);
        this.instances.splice(i, 1);
      }
    }
  }
}
