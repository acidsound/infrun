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

function buildSpruceArchetype(variant) {
  const rand = createPRNG(variant * 911 + 42);
  // 0 & 1: Tall clean-trunk Ponderosa/Scots pines (open eye-level sightlines); 2: slender alpine spruce
  const heights = [21.5, 19.5, 15.8];
  const baseRadii = [0.36, 0.31, 0.34];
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
  trunkParts.push(
    buildTaperedSplineTube(
      trunkCurve,
      12,
      8,
      (t) => THREE.MathUtils.lerp(baseR, 0.055, Math.pow(t, 0.78)),
      variant === 2 ? 5 : 4
    )
  );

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

  const canopyParts = [];
  // High-canopy Ponderosa pines (variants 0 & 1) start foliage at 54-62% height for open sunlit trunk corridors
  const startFrac = variant === 0 ? 0.54 : variant === 1 ? 0.62 : 0.16;
  const tiers = variant === 0 ? 7 : variant === 1 ? 6 : 10;
  const maxWidth = variant === 0 ? 3.25 : variant === 1 ? 2.90 : 2.75;

  for (let ti = 0; ti < tiers; ti++) {
    const frac = ti / (tiers - 1);
    const trunkT = THREE.MathUtils.lerp(startFrac, 0.97, frac);
    const center = trunkCurve.getPointAt(trunkT);
    const tierRadius = THREE.MathUtils.lerp(maxWidth, 0.58, Math.pow(frac, variant === 2 ? 0.72 : 0.88));
    const branches = ti === tiers - 1 ? 4 : variant === 1 ? 5 : 6;

    for (let b = 0; b < branches; b++) {
      if (variant === 1 && ti < 4 && rand() < 0.22) continue;

      const ang = (b / branches) * Math.PI * 2 + ti * 0.85 + (rand() - 0.5) * 0.38;
      const bScale = 0.82 + rand() * 0.36;
      const r = tierRadius * bScale;
      const card = new THREE.PlaneGeometry(r * 1.38, r * 1.62, 2, 2);
      card.translate(0, r * 0.72, 0);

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

// Four meadow species/ages, not copies of a narrow trunk with disconnected
// alpha-card bushes. Each crown is a single closed radial surface, with a
// different silhouette, several primary scaffold limbs and secondary forks.
const MEADOW_TREE_FORMS = [
  { h: 8.6, cx: -.12, cy: 6.0, cz: .15, rx: 3.35, ry: 2.65, rz: 3.00,
    trunk: .39, fork: .43, branches: 6, asym: .10, flare: .90, lean: -.36 },
  { h: 11.0, cx: .24, cy: 7.5, cz: -.12, rx: 2.40, ry: 3.40, rz: 2.55,
    trunk: .31, fork: .44, branches: 6, asym: .09, flare: .34, lean: .28 },
  { h: 7.5, cx: -.66, cy: 5.2, cz: .27, rx: 3.65, ry: 2.13, rz: 2.55,
    trunk: .41, fork: .38, branches: 5, asym: .18, flare: .91, lean: -.58 },
  { h: 9.5, cx: .48, cy: 6.5, cz: -.28, rx: 2.65, ry: 3.02, rz: 2.85,
    trunk: .35, fork: .40, branches: 7, asym: .13, flare: .64, lean: .52 },
];
const BROADLEAF_VARIANTS = MEADOW_TREE_FORMS.length;

// Local tile of overlapping leaves, no transparent background. This is a
// foliage skin, not the cutout bush asset (which only covers several twigs).
function makeMeadowCrownMaterial(source) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rand = createPRNG(12878);
  ctx.fillStyle = '#45532c'; ctx.fillRect(0,0,256,256);
  for (let j=0;j<2700;j++) {
    const x=rand()*256,y=rand()*256,a=rand()*Math.PI*2;
    const r=3.7+rand()*5.3,w=r*(.30+rand()*.26);
    const g=74+rand()*96;
    ctx.fillStyle=`rgb(${Math.round(g*.83)},${Math.round(g)},${Math.round(g*.56)})`;
    // Wrap all leaves crossing a tile edge, preserving a seamless atlas.
    for (const dx of [-256,0,256]) for (const dy of [-256,0,256]) {
      if (x+dx < -12 || x+dx >268 || y+dy< -12 || y+dy>268) continue;
      ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0,-r);
      ctx.bezierCurveTo(w,-r*.72,w*1.4,r*.47,0,r);
      ctx.bezierCurveTo(-w*1.2,r*.65,-w,-r*.74,0,-r);
      ctx.fill();
      if(j%4===0) {
        ctx.strokeStyle='rgba(198,191,140,.20)';ctx.lineWidth=.52;
        ctx.beginPath();ctx.moveTo(0,-r*.88);ctx.lineTo(0,r*.6);ctx.stroke();
      }
      ctx.restore();
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=source.map?.anisotropy || 4;
  const material=new THREE.MeshStandardMaterial({
    name:'Meadow broadleaf canopy', map, vertexColors:true, side:THREE.FrontSide,
    color:0xffffff,roughness:.91,metalness:0,
    envMap:source.envMap,envMapIntensity:(source.envMapIntensity || .36)*1.13,
  });
  return material;
}

function buildMeadowBroadleafArchetype(variant) {
  const form=MEADOW_TREE_FORMS[variant], rand=createPRNG(606+variant*2309);
  const center=new THREE.Vector3(form.cx,form.cy,form.cz);
  const trunkCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,-.24,0),
    new THREE.Vector3(form.lean*.22,form.h*.20,-.08),
    new THREE.Vector3(form.lean*.6,form.h*.39,form.cz*.38),
    new THREE.Vector3(form.cx,form.cy-.30,form.cz),
    new THREE.Vector3(form.cx+.24,form.cy+1.12,form.cz-.10),
  ]);
  const trunkParts=[buildTaperedSplineTube(trunkCurve,10,8,
    t=>THREE.MathUtils.lerp(form.trunk,.065,Math.pow(t,.80)),4)];
  // A radial envelope of *overlapping*, branch-centered ellipsoid clusters.
  // In the direction of each lobe there is a large separate silhouette hump;
  // the shared interior hub fills the seams. Unlike five offset alpha cards,
  // every direction from the crown hub has one connected solid interval.
  const lobes=[], primary=[];
  const hub=.57;
  const addLobe=(x,y,z,rx,ry,rz)=>{
    lobes.push({x,y,z,rx,ry,rz});
  };
  const n=form.branches;
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2+variant*.63+(rand()-.5)*.51;
    // Wide trees juxtapose low spreading scaffold lobes and upper shoulders;
    // upright species stagger their limbs in height to break the column outline.
    const y=(i%2? .25:-.22)+(rand()-.5)*.32;
    const reach=(.55+rand()*.21)*(form.flare*.4+.63);
    const x=Math.cos(a)*reach,z=Math.sin(a)*reach;
    const r=.43+rand()*.17;
    addLobe(x,y,z,r*(.92+rand()*.21),r*(.84+rand()*.27),r*(.88+rand()*.27));
    primary.push({x,y,z,a});
  }
  addLobe(.08,.62,-.05,.48,.61,.50);
  addLobe(-.38,.44,.24,.45,.50,.43);
  addLobe(.31,.47,.31,.42,.48,.41);
  // Smaller clustered volumes break up the large silhouettes. Their centers
  // are close to existing lobes and they meet the shared near envelope.
  for(let i=0;i<primary.length;i++){
    const l=primary[i],a=l.a+.57;
    addLobe(l.x*.82+Math.cos(a)*.20,l.y+.31,l.z*.82+Math.sin(a)*.20,.28+rand()*.13,.32+rand()*.13,.29+rand()*.12);
  }
  const smoothMax=(a,b,k)=>{
    const h=Math.max(k-Math.abs(a-b),0)/k;
    return Math.max(a,b)+h*h*k*.25;
  };
  function crownPoint(d,factor=1) {
    // Solve positive radial exit of each ellipsoid. The farthest contiguous
    // exit determines the surface, with small smooth blending at lobe seams.
    let r=hub;
    for(const l of lobes){
      const x=d.x/l.rx,y=d.y/l.ry,z=d.z/l.rz;
      const qx=l.x/l.rx,qy=l.y/l.ry,qz=l.z/l.rz;
      const a=x*x+y*y+z*z,b=x*qx+y*qy+z*qz,c=qx*qx+qy*qy+qz*qz-1;
      const v=b*b-a*c;
      if(v>0){
        const entry=(b-Math.sqrt(v))/a,exit=(b+Math.sqrt(v))/a;
        if(entry<=r+.11 && exit>0)r=smoothMax(r,exit,.12);
      }
    }
    r*=1.0+form.asym*(d.x*.46-d.z*.37+d.y*.13);
    // Fine foliage bunches, not arbitrary white-noise displacement.
    r+=.044*Math.sin(d.x*16+d.y*11+variant)*Math.cos(d.z*18-d.y*9);
    r+=.026*Math.sin(d.x*31+d.z*26)*Math.cos(d.y*27+variant);
    return new THREE.Vector3(center.x+d.x*form.rx*r*factor,
      center.y+d.y*form.ry*r*factor,center.z+d.z*form.rz*r*factor);
  }

  for(let j=0;j<form.branches;j++){
    // Every limb base is sampled from the parent trunk centerline. The full
    // tube collar overlaps solid trunk volume, and its end lies inside crown.
    const start=trunkCurve.getPointAt(.47+(j%3)*.071+(rand()-.5)*.035);
    const l=primary[j];
    const dir=new THREE.Vector3(l.x,l.y,l.z).normalize(),dx=dir.x,dz=dir.z;
    const end=crownPoint(dir,.80);
    const mid=start.clone().lerp(end,.53);
    mid.y-=.30*form.flare;
    const branchCurve=new THREE.CatmullRomCurve3([start,start.clone().lerp(mid,.45),
      mid,end]);
    const radius=form.trunk*(.46+rand()*.13);
    trunkParts.push(buildTaperedSplineTube(branchCurve,5,5,
      t=>THREE.MathUtils.lerp(radius,.025,Math.pow(t,.85)),0));
    if(j%2===0){
      const fork=branchCurve.getPointAt(.57);
      const forkDir=dir.clone().add(new THREE.Vector3(-dz*.38,.42,dx*.38)).normalize();
      const forkTip=crownPoint(forkDir,.83);
      const forkMid=fork.clone().lerp(forkTip,.56);
      const forkCurve=new THREE.CatmullRomCurve3([fork,forkMid,forkTip]);
      trunkParts.push(buildTaperedSplineTube(forkCurve,3,4,
        t=>THREE.MathUtils.lerp(radius*.57,.019,t),0));
    }
  }

  const az=32, lat=16, cols=az+1, positions=[],uvs=[],colors=[];
  // One pole at each end and seam-sharing indices: a single closed crown.
  // UV repeats follow the crown surface so leaf scale stays small at large sizes.
  const append=(d,u,v)=>{
    const p=crownPoint(d); positions.push(p.x,p.y,p.z);
    uvs.push(u*4,v*2);
    const depth=Math.hypot((p.x-center.x)/form.rx,(p.y-center.y)/form.ry,(p.z-center.z)/form.rz);
    const patch=Math.sin(p.x*2.9+p.z*1.7+variant)*Math.cos(p.y*2.1);
    const k=.65+.19*(d.y*.5+.5)+.19*Math.min(1,depth)+.095*patch;
    colors.push(k*.97,k,k*.92);
  };
  append(new THREE.Vector3(0,1,0),.5,1);
  for(let iy=1;iy<lat;iy++){
    const phi=iy/lat*Math.PI, yy=Math.cos(phi), r=Math.sin(phi);
    for(let ix=0;ix<cols;ix++){
      const theta=ix/az*Math.PI*2;
      append(new THREE.Vector3(r*Math.cos(theta),yy,r*Math.sin(theta)),ix/az,1-iy/lat);
    }
  }
  const bottom=positions.length/3; append(new THREE.Vector3(0,-1,0),.5,0);
  function lodIndex(azStep,latStep) {
    const indices=[],row=(iy,ix)=>1+(iy-1)*cols+ix;
    for(let ix=0;ix<az;ix+=azStep){
      indices.push(0,row(latStep,ix+azStep),row(latStep,ix));
      for(let iy=latStep;iy<lat-latStep;iy+=latStep){
        const a=row(iy,ix),b=row(iy,ix+azStep),c=row(iy+latStep,ix),d=row(iy+latStep,ix+azStep);
        indices.push(a,b,c,b,d,c);
      }
      const a=row(lat-latStep,ix),b=row(lat-latStep,ix+azStep);
      indices.push(a,b,bottom);
    }
    return new THREE.Uint16BufferAttribute(indices,1);
  }
  const canopy=new THREE.BufferGeometry();
  canopy.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  canopy.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  canopy.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  canopy.userData.lodIndexes=[lodIndex(2,2),lodIndex(1,2),lodIndex(1,1)];
  canopy.setIndex(canopy.userData.lodIndexes[2]);
  canopy.computeVertexNormals();
  const normals=canopy.attributes.normal;
  // UV seam duplicates must share the same normal, especially in grazing light.
  const nm=new THREE.Vector3(),tmp=new THREE.Vector3();
  for(let iy=0;iy<lat-1;iy++){
    const a=1+iy*cols,b=a+az;
    nm.fromBufferAttribute(normals,a).add(tmp.fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,nm.x,nm.y,nm.z);normals.setXYZ(b,nm.x,nm.y,nm.z);
  }
  canopy.computeBoundingSphere();
  return {trunk:safeMerge(trunkParts),canopy};
}

function buildFernArchetype(variant) {
  const parts = [];
  const frondCount = variant === 0 ? 7 : 10;
  const maxLen = variant === 0 ? 0.86 : 1.05;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.22 + variant * 0.4;
    const len = maxLen * (0.82 + (i % 3) * 0.12);
    const frond = new THREE.PlaneGeometry(0.44, len, 1, 3);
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

/**
 * Low-profile, wide-splayed short meadow turf carpet (0.28-0.38m tall).
 * Creates continuous, soft ground-hugging grass cover so foliage blends seamlessly
 * into the terrain instead of looking like stiff stalks poked into bare dirt.
 */
/**
 * Builds clean 3D tapered, pointed grass blade clusters (zero foxtails, zero alpha cards).
 * Each blade tapers smoothly from a grounded root to a fine pointed tip with vertex color shading.
 */
function buildGrassBladeClusterGeometry(bladeCount, minH, maxH, spreadR, seed) {
  const rand = createPRNG(seed);
  const segs = 3; // 3 height segments: 2 quads + 1 pointed tip triangle = 5 tris/blade
  const vertsPerBlade = segs * 2 + 1;
  const totalVerts = bladeCount * vertsPerBlade;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices = [];

  const rootCol = new THREE.Color('#4a5e32');
  const tipCol = new THREE.Color('#d6e2a8');
  const tmpCol = new THREE.Color();

  for (let b = 0; b < bladeCount; b++) {
    const baseIdx = b * vertsPerBlade;
    const ox = (rand() - 0.5) * 2.0 * spreadR;
    const oz = (rand() - 0.5) * 2.0 * spreadR;
    const yaw = rand() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const h = minH + rand() * (maxH - minH);
    const baseW = 0.015 + rand() * 0.012;
    const bend = (0.10 + rand() * 0.18) * h;

    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const hw = baseW * 0.5 * (1.0 - t * 0.78);
      const y = h * t;
      const forward = bend * t * t;

      tmpCol.copy(rootCol).lerp(tipCol, Math.pow(t, 0.85));

      for (let side = 0; side < 2; side++) {
        const lx = (side === 0 ? -hw : hw);
        const lz = forward;
        const wx = ox + lx * cosY - lz * sinY;
        const wz = oz + lx * sinY + lz * cosY;

        const vi = baseIdx + s * 2 + side;
        positions[vi * 3 + 0] = wx;
        positions[vi * 3 + 1] = y;
        positions[vi * 3 + 2] = wz;
        normals[vi * 3 + 0] = 0;
        normals[vi * 3 + 1] = 0.92;
        normals[vi * 3 + 2] = 0.38;
        uvs[vi * 2 + 0] = side;
        uvs[vi * 2 + 1] = t;
        colors[vi * 3 + 0] = tmpCol.r;
        colors[vi * 3 + 1] = tmpCol.g;
        colors[vi * 3 + 2] = tmpCol.b;
      }
    }

    // Fine pointed tip vertex (t = 1.0)
    const tipVi = baseIdx + segs * 2;
    const tipLz = bend;
    positions[tipVi * 3 + 0] = ox - tipLz * sinY;
    positions[tipVi * 3 + 1] = h;
    positions[tipVi * 3 + 2] = oz + tipLz * cosY;
    normals[tipVi * 3 + 0] = 0;
    normals[tipVi * 3 + 1] = 0.96;
    normals[tipVi * 3 + 2] = 0.28;
    uvs[tipVi * 2 + 0] = 0.5;
    uvs[tipVi * 2 + 1] = 1.0;
    colors[tipVi * 3 + 0] = tipCol.r;
    colors[tipVi * 3 + 1] = tipCol.g;
    colors[tipVi * 3 + 2] = tipCol.b;

    for (let s = 0; s < segs - 1; s++) {
      const a = baseIdx + s * 2;
      const b0 = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b0, c, b0, d, c);
    }
    const lastL = baseIdx + (segs - 1) * 2;
    indices.push(lastL, lastL + 1, tipVi);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function buildShortTurfGeometry() {
  // Ultra-dense fine-bladed overgrown 3D lawn carpet (32 slim pointed blades, 0.24..0.42m)
  return buildGrassBladeClusterGeometry(32, 0.24, 0.42, 0.44, 701);
}

function buildWildGrassGeometry() {
  // Fine mid-height swaying meadow grass clump (22 slim pointed blades, 0.32..0.52m)
  return buildGrassBladeClusterGeometry(22, 0.32, 0.52, 0.38, 709);
}

function buildFlowerClusterCardGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(0.95, 0.42, 1, 1);
    p.translate(0, 0.20, 0);
    p.rotateY((i * Math.PI) / 3 + 0.2);
    parts.push(p);
  }
  const geo = safeMerge(parts);
  return transferSphericalNormals(geo, 0.14, 1.0, 0.70);
}

function buildWoodlandBushArchetype(variant) {
  const parts = [];
  const count = variant === 0 ? 6 : 8;
  const w = variant === 0 ? 0.96 : 1.24;
  const h = variant === 0 ? 0.88 : 0.74;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + variant * 0.5;
    const card = new THREE.PlaneGeometry(w, h, 1, 1);
    card.translate(0, h * 0.44, 0);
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

// A distant tree uses two fixed, crossed views of the *same generated archetype*.
// Baking locally from its UVs & alpha cutout preserves each species' negative space;
// no external atlas, camera-facing rotation, per-eye update, or extra render target.
function bakeTreeViews(tree, trunkMat, leafMat, imageCache) {
  const width = 128, height = 256, atlasW = width * 2;
  const rgba = new Uint8Array(atlasW * height * 4);
  const depth = new Float32Array(atlasW * height).fill(-Infinity);
  const parts = [[tree.trunk, trunkMat], [tree.canopy, leafMat]];
  const box = new THREE.Box3();
  for (const [g] of parts) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const radius = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)) * 1.035;
  const floor = box.min.y - 0.12, top = box.max.y + 0.12;
  function pixels(tex) {
    if (!tex || !tex.image?.getContext) return null;
    if (!imageCache.has(tex)) {
      const c = tex.image;
      imageCache.set(tex, c.getContext('2d').getImageData(0, 0, c.width, c.height));
    }
    return imageCache.get(tex);
  }
  const wrap = n => n - Math.floor(n);
  function texel(img, u, v) {
    return (Math.floor(wrap(1-v) * img.height) * img.width + Math.floor(wrap(u) * img.width)) * 4;
  }
  for (const [g, mat] of parts) {
    const col = pixels(mat.map), mask = pixels(mat.alphaMap), leaf = g === tree.canopy;
    const { position: p, uv, normal: n, color: vc } = g.attributes;
    const idx = g.index?.array, count = idx ? idx.length : p.count;
    for (let view = 0; view < 2; view++) {
      const xs = new Float32Array(p.count), ys = new Float32Array(p.count), zs = new Float32Array(p.count);
      for (let k = 0; k < p.count; k++) {
        xs[k] = ((view ? -p.getZ(k) : p.getX(k)) / (radius * 2) + .5) * width;
        ys[k] = (p.getY(k) - floor) / (top - floor) * height;
        zs[k] = view ? p.getX(k) : p.getZ(k);
      }
      for (let t = 0; t < count; t += 3) {
        const a = idx ? idx[t] : t, b = idx ? idx[t+1] : t+1, c = idx ? idx[t+2] : t+2;
        const bx = xs[b]-xs[a], by = ys[b]-ys[a], cx = xs[c]-xs[a], cy = ys[c]-ys[a];
        const det = bx*cy - by*cx;
        if (Math.abs(det) < .0001) continue;
        const x0 = Math.max(0, Math.floor(Math.min(xs[a],xs[b],xs[c]))), x1 = Math.min(width-1, Math.ceil(Math.max(xs[a],xs[b],xs[c])));
        const y0 = Math.max(0, Math.floor(Math.min(ys[a],ys[b],ys[c]))), y1 = Math.min(height-1, Math.ceil(Math.max(ys[a],ys[b],ys[c])));
        const shade = .91 + .12 * (n.getY(a)+n.getY(b)+n.getY(c))/3;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const dx = x+.5-xs[a], dy = y+.5-ys[a];
          const wb = (dx*cy-dy*cx)/det, wc = (bx*dy-by*dx)/det, wa = 1-wb-wc;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const i = y*atlasW + view*width + x, z = wa*zs[a]+wb*zs[b]+wc*zs[c];
          if (z < depth[i]) continue;
          const u = wa*uv.getX(a)+wb*uv.getX(b)+wc*uv.getX(c), v = wa*uv.getY(a)+wb*uv.getY(b)+wc*uv.getY(c);
          const ci = col ? texel(col,u,v) : 0;
          const alpha = (mask ? mask.data[texel(mask,u,v)+1]/255 : 1) * (col ? col.data[ci+3]/255 : 1);
          if (alpha < Math.max(.01,mat.alphaTest)) continue;
          depth[i]=z;
          // Canopy tint comes from instanceColor, while bark retains its warmer hue.
          const vr=vc?Math.sqrt(Math.max(0,wa*vc.getX(a)+wb*vc.getX(b)+wc*vc.getX(c))):1;
          const vg=vc?Math.sqrt(Math.max(0,wa*vc.getY(a)+wb*vc.getY(b)+wc*vc.getY(c))):1;
          const vb=vc?Math.sqrt(Math.max(0,wa*vc.getZ(a)+wb*vc.getZ(b)+wc*vc.getZ(c))):1;
          rgba[i*4]   = Math.min(255,(col?.data[ci]   ?? (leaf ? 100:135)) * shade * vr * (leaf ? 1:1.17));
          rgba[i*4+1] = Math.min(255,(col?.data[ci+1] ?? (leaf ? 125:95))  * shade * vg * (leaf ? 1:.86));
          rgba[i*4+2] = Math.min(255,(col?.data[ci+2] ?? (leaf ? 80:64))   * shade * vb * (leaf ? 1:.78));
          rgba[i*4+3] = 255;
        }
      }
    }
  }
  // Bleed edge RGB into transparent texels so mip filtering does not introduce a black outline.
  const copy = rgba.slice();
  for (let y=1;y<height-1;y++) for (let x=1;x<atlasW-1;x++) {
    const k=(y*atlasW+x)*4;
    if (copy[k+3]) continue;
    for (const d of [-4,4,-4*atlasW,4*atlasW]) if (copy[k+d+3]) {
      rgba[k]=copy[k+d]; rgba[k+1]=copy[k+d+1]; rgba[k+2]=copy[k+d+2]; break;
    }
  }
  const map = new THREE.DataTexture(rgba,atlasW,height);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const material=new THREE.MeshLambertMaterial({map,alphaTest:.24});
  material.name='infrun-tree-impostor';
  const pos=[], norm=[], uv=[], faces=[];
  for (let view=0;view<2;view++) for(let face=0;face<2;face++) {
    const start=pos.length/3;
    for(const [side,y,v] of [[-1,floor,0],[1,floor,0],[1,top,1],[-1,top,1]]) {
      pos.push(view?0:side*radius,y,view?-side*radius:0);
      // Same proxy lighting on both sides, independent of the eye/face.
      norm.push(view?0:side*.28,.96,view?-side*.28:0);
      uv.push((view+(side+1)*.5)*.5,v);
    }
    for(const n of face?[2,1,0,3,2,0]:[0,1,2,0,2,3]) faces.push(start+n);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);
  return {geo,material};
}

const TREE_NEAR = [40,60,88,120];
const TURF_RANGE = [36,53,74,94];
const TURF_DENSITY = [.70,.84,.94,1];
const smoothCoverage = (d, inner, outer) => 1 - smoothstep(inner, outer, d);
function shellDistance(pos, mesh) {
  const bs = mesh.boundingSphere;
  return bs ? Math.max(0, pos.distanceTo(bs.center) - bs.radius) : Infinity;
}
const CAPS = {
  sprucePerVariant: 16,
  broadleaf: 14,
  fernPerVariant: 30,
  shrubPerVariant: 26,
  shortTurf: 1100,
  grass: 380,
  flowers: 280,
};

const PASTEL_FLOWER_PALETTE = [
  new THREE.Color('#d94b3d'), // Poppy crimson-coral
  new THREE.Color('#a99ee0'), // Pastel lavender
  new THREE.Color('#8cbce0'), // Pastel sky forget-me-not
  new THREE.Color('#eee6cc'), // Soft butter-cream chamomile
  new THREE.Color('#e3a6ba'), // Delicate blush pink
  new THREE.Color('#a4cfb8'), // Soft mint-sage blossom
];

// Clustered meadow flower patch families (matching sunlit pastoral meadow: poppies, daisies, pink, lavender)
const MEADOW_PATCH_FAMILIES = [
  [new THREE.Color('#de4e38'), new THREE.Color('#e86148'), new THREE.Color('#d44432')], // Crimson poppies
  [new THREE.Color('#faf6ea'), new THREE.Color('#f6efd6'), new THREE.Color('#f4d25c')], // White daisies & buttercups
  [new THREE.Color('#f4bacb'), new THREE.Color('#f8cfd9'), new THREE.Color('#faf6ec')], // Soft blush pink & white
  [new THREE.Color('#a5a0dc'), new THREE.Color('#8eb4de'), new THREE.Color('#c5bce6')], // Soft lavender & sky-blue
];

const SPRUCE_TINTS = [
  new THREE.Color('#9ea68f'),
  new THREE.Color('#8f9b86'),
  new THREE.Color('#adb092'),
  new THREE.Color('#969d7e'),
  new THREE.Color('#b4aa88'),
];

const BROADLEAF_TINTS = [
  new THREE.Color('#b9cda1'),
  new THREE.Color('#a3ba83'),
  new THREE.Color('#c4cf93'),
  new THREE.Color('#9cbe92'),
];

const TRUNK_TINTS = [
  new THREE.Color('#ca8a64'), // Sunlit warm ponderosa red-bark
  new THREE.Color('#b87854'), // Rich cedar russet
  new THREE.Color('#d4956e'), // Golden-hour amber bark
  new THREE.Color('#a66e4e'), // Deep warm pine bark
];

// Happy Run style golden-amber forest undergrowth & occasional vivid crimson heather patches
const FOREST_GOLDEN_TINTS = [
  new THREE.Color('#b88b44'),
  new THREE.Color('#a87e3c'),
  new THREE.Color('#c69a4e'),
  new THREE.Color('#9c783a'),
];

const CRIMSON_HEATHER_TINTS = [
  new THREE.Color('#b03628'),
  new THREE.Color('#c24230'),
  new THREE.Color('#982e22'),
];

const UNDERSTORY_TINTS = [
  new THREE.Color('#a8b090'),
  new THREE.Color('#94a282'),
  new THREE.Color('#b8b28c'),
  new THREE.Color('#9aa68c'),
  new THREE.Color('#b2a47e'),
];

const GRASS_TINTS = [
  new THREE.Color('#b0ad88'),
  new THREE.Color('#9ea480'),
  new THREE.Color('#bcb084'),
  new THREE.Color('#959e7a'),
];

const MEADOW_GRASS_TINTS = [
  new THREE.Color('#96bf68'),
  new THREE.Color('#86b35a'),
  new THREE.Color('#a8ca74'),
  new THREE.Color('#8fb962'),
];

function smoothstep(e0, e1, x) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pooled instanced foliage:
 * - 3 tapered-spline conifers + 4 branched closed-crown meadow broadleaves
 * - Short ground-hugging continuous turf carpet (eliminates stiff "poked-into-dirt" weeds)
 * - Biome-appropriate grass suppression in rocky Barrens & Cliffside Gorge
 * - Color-grouped wildflower patches in Sunlit Meadow
 */
export class FoliageManager {
  constructor(scene, trailSpline, materials) {
    this.scene = scene;
    this.trailSpline = trailSpline;
    this.materials = materials;

    const spruceA = buildSpruceArchetype(0);
    const spruceB = buildSpruceArchetype(1);
    const spruceC = buildSpruceArchetype(2);
    const broadleaves=MEADOW_TREE_FORMS.map((_,i)=>buildMeadowBroadleafArchetype(i));
    this.meadowCrownMaterial=makeMeadowCrownMaterial(this.materials.woodlandBush);

    const imageCache = new Map(); // disposable, shared across the seven bakes
    this.treeViews=[spruceA,spruceB,spruceC,...broadleaves].map((tree,i) =>
      bakeTreeViews(tree, this.materials.bark,i>=3 ? this.meadowCrownMaterial : this.materials.spruceFoliage, imageCache));
    this.rank=2;
    this.lastVisibilityS=-Infinity;

    this.geos = {
      spruceTrunks: [spruceA.trunk, spruceB.trunk, spruceC.trunk],
      spruceCanopies: [spruceA.canopy, spruceB.canopy, spruceC.canopy],
      broadleafTrunks: broadleaves.map(t=>t.trunk),
      broadleafCanopies: broadleaves.map(t=>t.canopy),
      ferns: [buildFernArchetype(0), buildFernArchetype(1)],
      shrubs: [buildWoodlandBushArchetype(0), buildWoodlandBushArchetype(1)],
      shortTurf: buildShortTurfGeometry(),
      grass: buildWildGrassGeometry(),
      flowerCard: buildFlowerClusterCardGeometry(),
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
    m.frustumCulled = true;
    m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(m);
    return m;
  }

  _broadleafKey(part, variant) {return 'broadleaf'+part+(variant||'');}

  _treePair(slot,variant) {
    return variant<3 ? [slot['spruceTrunk'+variant],slot['spruceCanopy'+variant]]
      : [slot[this._broadleafKey('Trunk',variant-3)],slot[this._broadleafKey('Canopy',variant-3)]];
  }

  _createSlot() {
    return {
      ...Object.fromEntries(this.treeViews.map(({geo,material},i) =>
        ['treeView'+i,this._makeInstanced(geo,material,i>=3 ? CAPS.broadleaf : CAPS.sprucePerVariant,false,false)])),
      spruceTrunk0: this._makeInstanced(this.geos.spruceTrunks[0], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy0: this._makeInstanced(this.geos.spruceCanopies[0], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      spruceTrunk1: this._makeInstanced(this.geos.spruceTrunks[1], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy1: this._makeInstanced(this.geos.spruceCanopies[1], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      spruceTrunk2: this._makeInstanced(this.geos.spruceTrunks[2], this.materials.bark, CAPS.sprucePerVariant, true, true),
      spruceCanopy2: this._makeInstanced(this.geos.spruceCanopies[2], this.materials.spruceFoliage, CAPS.sprucePerVariant, false, true),
      ...Object.fromEntries(this.geos.broadleafTrunks.flatMap((geo,i)=>[
        [this._broadleafKey('Trunk',i),this._makeInstanced(geo,this.materials.bark,CAPS.broadleaf,true,true)],
        [this._broadleafKey('Canopy',i),this._makeInstanced(this.geos.broadleafCanopies[i],
          this.meadowCrownMaterial,CAPS.broadleaf,true,true)],
      ])),
      fern0: this._makeInstanced(this.geos.ferns[0], this.materials.fern, CAPS.fernPerVariant, false, true),
      fern1: this._makeInstanced(this.geos.ferns[1], this.materials.fern, CAPS.fernPerVariant, false, true),
      shrub0: this._makeInstanced(this.geos.shrubs[0], this.materials.woodlandBush, CAPS.shrubPerVariant, false, true),
      shrub1: this._makeInstanced(this.geos.shrubs[1], this.materials.woodlandBush, CAPS.shrubPerVariant, false, true),
      shortTurf: this._makeInstanced(this.geos.shortTurf, this.materials.grassBlade, CAPS.shortTurf, false, true),
      grass: this._makeInstanced(this.geos.grass, this.materials.grassBlade, CAPS.grass, false, true),
      flowers: this._makeInstanced(this.geos.flowerCard, this.materials.wildflowers, CAPS.flowers, false, true),
    };
  }

  spawnChunk({ chunkIndex, startS, endS, seat }) {
    const ground = seat || ((out,f,u,sink=0) => out.set(f.position.x + f.right.x*u,
      f.position.y + this.trailSpline.getTerrainHeightOffset(f.s,u,f.biomeWeights) - sink, f.position.z + f.right.z*u));
    const slot = this.pool.pop();
    if (!slot) return;
    this.activeSlots.set(chunkIndex, slot);

    const rand = createPRNG(chunkIndex + 307);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const span = endS - startS;

    const nSpruce = [0, 0, 0];
    let nBroadleaf = 0;
    const nBroadleafVariant = new Uint16Array(BROADLEAF_VARIANTS);
    const nFern = [0, 0];
    const nShrub = [0, 0];
    let nShortTurf = 0;
    let nGrass = 0;
    let nFlowers = 0;

    const trunks = [slot.spruceTrunk0, slot.spruceTrunk1, slot.spruceTrunk2];
    const canopies = [slot.spruceCanopy0, slot.spruceCanopy1, slot.spruceCanopy2];
    const ferns = [slot.fern0, slot.fern1];
    const shrubs = [slot.shrub0, slot.shrub1];

    const placedTrees = [];

    const addTree = (s, u, w, sc, forceVariant = -1) => {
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
          vIdx = r < 0.46 ? 0 : r < 0.78 ? 1 : 2;
        }
      }
      // Reserve the near forest verge for tall, clear trunks. The dense, low
      // alpine crown still appears upslope, where it does not block the corridor.
      if (vIdx === 2 && w.x > .55 && Math.abs(u) < 12) vIdx = u < 0 ? 0 : 1;
      if (nSpruce[vIdx] >= CAPS.sprucePerVariant) {
        vIdx = nSpruce.findIndex((c) => c < CAPS.sprucePerVariant);
        if (vIdx < 0) return false;
      }

      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) return false;
      if (w.z > 0.25 && u > 5.2 && u < 13.8) return false;

      ground(dummy.position, frame, u, 0.26);
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(sc * (0.88 + rand() * 0.24), sc, sc * (0.88 + rand() * 0.24));
      dummy.updateMatrix();

      const idx = nSpruce[vIdx]++;
      trunks[vIdx].setMatrixAt(idx, dummy.matrix);
      canopies[vIdx].setMatrixAt(idx, dummy.matrix);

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
      if (w.z > 0.25 && u > 5.2 && u < 13.8) return;
      ground(dummy.position, frame, u, 0.05);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar((0.70 + rand() * 0.52) * scaleBoost);
      dummy.updateMatrix();

      const idx = nFern[fIdx]++;
      ferns[fIdx].setMatrixAt(idx, dummy.matrix);
      tmpColor.copy(UNDERSTORY_TINTS[Math.floor(rand() * UNDERSTORY_TINTS.length)]).multiplyScalar(0.90 + rand() * 0.20);
      ferns[fIdx].setColorAt(idx, tmpColor);
    };

    const addShrub = (s, u, frame, w, scaleBoost = 1.0) => {
      const sIdx = rand() < 0.52 ? 0 : 1;
      if (nShrub[sIdx] >= CAPS.shrubPerVariant) return;
      if (w.z > 0.25 && u > 5.2 && u < 13.8) return;
      ground(dummy.position, frame, u, 0.06);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar((0.75 + rand() * 0.80) * scaleBoost);
      dummy.updateMatrix();

      const idx = nShrub[sIdx]++;
      shrubs[sIdx].setMatrixAt(idx, dummy.matrix);
      tmpColor.copy(UNDERSTORY_TINTS[Math.floor(rand() * UNDERSTORY_TINTS.length)]).multiplyScalar(0.88 + rand() * 0.22);
      shrubs[sIdx].setColorAt(idx, tmpColor);
    };

    // 1. Mature Trees (Blue-Noise Minimum Spacing + Distant Broadleaf Treeline in Sunlit Meadow)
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
      if (w.y > 0.45 && side < 0 && rand() < 0.42) continue;

      // In Sunlit Meadow, populate the distant horizon rim (19m..40m) with soft rounded broadleaf green trees!
      if (wMeadow > 0.45) {
        if (nBroadleaf < CAPS.broadleaf && rand() < 0.48) {
          // Groves on the rolling margins, with some gaps and solitary trees
          // closer to the trail. Longitudinally coherent, never a repeated row.
          const grove=.5+.5*Math.sin(s*.067+side*2.1);
          const u = side * (15.5 + grove*5 + rand()*(17+grove*7));
          let tooClose = false;
          for (let j = 0; j < placedTrees.length; j++) {
            const ds = s - placedTrees[j].s;
            const du = u - placedTrees[j].u;
            if (ds * ds + du * du < 36.0) {
              tooClose = true;
              break;
            }
          }
          if (!tooClose) {
            ground(dummy.position, frame, u, 0.25);
            dummy.rotation.set(0, rand() * Math.PI * 2, 0);
            const bSc = .68 + rand() * .64;
            const primaryForm=((chunkIndex% BROADLEAF_VARIANTS)+BROADLEAF_VARIANTS)%BROADLEAF_VARIANTS;
            const secondForm=(primaryForm+1+Math.floor((chunkIndex*.61803398875%1)*3))%BROADLEAF_VARIANTS;
            const species=rand()<.58?primaryForm:secondForm;
            const h=bSc*(.92+rand()*.26);
            dummy.scale.set(bSc*(.88+rand()*.31),h,bSc*(.87+rand()*.35));
            dummy.updateMatrix();
            const [bTrunk,bLeaf]=this._treePair(slot,3+species);
            const j=nBroadleafVariant[species]++;
            bTrunk.setMatrixAt(j,dummy.matrix); bLeaf.setMatrixAt(j,dummy.matrix);
            tmpColor.copy(BROADLEAF_TINTS[Math.floor(rand()*BROADLEAF_TINTS.length)]).multiplyScalar(.94+rand()*.24);
            bLeaf.setColorAt(j,tmpColor);
            tmpColor.copy(TRUNK_TINTS[Math.floor(rand()*TRUNK_TINTS.length)]);
            bTrunk.setColorAt(j,tmpColor);
            nBroadleaf++;
            placedTrees.push({ s, u, side, sc: bSc });
          }
        }
        // Only occasional distant cypress/spruce mixed into the meadow treeline
        if (rand() > 0.12) continue;
      }

      const baseDensity =
        w.x * 0.96 + w.y * 0.30 + w.z * 0.74 + wBarrens * 0.08 + wGorge * 0.24 + wMeadow * 0.14;
      const density = baseDensity * (1.0 - clearing * 0.72);
      if (rand() > density) continue;

      const ridgeValleyOffset = (w.y > 0.45 && side < 0) ? 8.5 : 0.0;
      const minLat = 2.45 + clearing * 9.5 + wBarrens * 5.5 + wMeadow * 21.0 + ridgeValleyOffset;
      let u = side * (minLat + Math.pow(rand(), 1.12) * 24.0);
      if (w.z > 0.25 && u > 5.2 && u < 13.8) continue;
      if (wGorge > 0.30) {
        if (u < 0 && u > -21.0) continue;
        if (u > 0 && u < 9.5) u = 10.0 + rand() * 18.0;
      }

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

      const ecotoneScale = 1.0 - (wBarrens * 0.48 + wGorge * 0.28);
      const sc = (0.76 + rand() * 0.70) * Math.max(0.42, ecotoneScale);
      if (!addTree(s, u, w, sc)) break;
      placedTrees.push({ s, u, side, sc });

      // Ecological clustering around creek trunks only; Spruce Forest keeps natural bare pine-needle clearings under tall pines
      if (w.z > 0.35 && wMeadow < 0.35 && wBarrens < 0.35) {
        const clusterRadius = 1.4 + rand() * 2.2;
        for (let c = 0; c < 2; c++) {
          const cAng = rand() * Math.PI * 2;
          const cs = THREE.MathUtils.clamp(s + Math.cos(cAng) * clusterRadius, startS, endS);
          const cu = u + Math.sin(cAng) * clusterRadius;
          if (Math.abs(cu) < 1.85) continue;
          const cf = this.trailSpline.getFrameAt(cs);
          if (cf.isBridge) continue;
          if (rand() < 0.58) {
            addFern(cs, cu, cf, cf.biomeWeights, 1.02);
          } else {
            addShrub(cs, cu, cf, cf.biomeWeights, 0.92);
          }
        }
      }
    }

    // 2. Continuous Short Ground-Cover Turf Carpet (0.28-0.38m)
    //    Fills rolling green hills seamlessly in Meadow, Ridge & Forest; suppressed in rocky Barrens & Gorge!
    for (let i = 0; i < CAPS.shortTurf; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;
      const w = frame.biomeWeights;
      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;
      const wMeadow = w.meadow || 0;

      // Rocky barrens & cliffside gorge stay clean dirt/stone with almost no roadside grass
      const turfChance =
        wMeadow * 1.0 + w.y * 0.85 + w.x * 0.58 + w.z * 0.65 + wBarrens * 0.04 + wGorge * 0.03;
      if (rand() > turfChance) continue;

      const side = rand() < 0.5 ? -1 : 1;
      const maxSpread = wMeadow > 0.3 ? 13.5 : 14.5;
      // Start at 1.58m (with cluster radius 0.44m) so zero blades poke onto the dirt path, packed densely outward!
      const u = side * (1.58 + Math.pow(rand(), wMeadow > 0.3 ? 1.38 : 1.35) * maxSpread);
      if (w.z > 0.25 && u > 5.2 && u < 13.8) continue;

      // Pine-Needle Clearing rule: keep immediate 1.9m radius around mature forest trunks clear of grass
      if (w.x > 0.35) {
        let nearTrunk = false;
        for (let t = 0; t < placedTrees.length; t++) {
          const ds = s - placedTrees[t].s;
          const du = u - placedTrees[t].u;
          if (ds * ds + du * du < 3.6) {
            nearTrunk = true;
            break;
          }
        }
        if (nearTrunk) continue;
        // Patch-driven undergrowth sweep (groups low golden brush into broad organic carpets)
        const patchVal = Math.sin(s * 0.065 + u * 0.09) + Math.cos(s * 0.041 - u * 0.07);
        if (patchVal < -0.35) continue;
      }

      ground(dummy.position, frame, u, 0.06);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      // Taper turf height shorter right next to the dirt path for organic transition
      const edgeTaper = smoothstep(1.52, 2.4, Math.abs(u));
      const meadowBoost = wMeadow > 0.25 ? 1.18 : 0.88;
      const scW = (0.85 + rand() * 0.55) * (wMeadow > 0.25 ? 1.05 : 0.95);
      const scH = (0.68 + edgeTaper * 0.46) * (0.78 + rand() * 0.48) * meadowBoost;
      dummy.scale.set(scW, scH, scW);
      dummy.updateMatrix();

      slot.shortTurf.setMatrixAt(nShortTurf, dummy.matrix);
      const gMacro = 0.90 + 0.18 * (Math.cos(s * 0.055 - u * 0.08) * 0.5 + 0.5);
      const pal = wMeadow > 0.25 ? MEADOW_GRASS_TINTS : (w.x + w.y > 0.35 ? FOREST_GOLDEN_TINTS : GRASS_TINTS);
      tmpColor.copy(pal[Math.floor(rand() * pal.length)]).multiplyScalar(gMacro);
      slot.shortTurf.setColorAt(nShortTurf, tmpColor);
      nShortTurf++;
    }

    // 3. Soft Mid-Height Swaying Grass Tufts (organic clusters off the immediate dirt lip; none in Barrens/Gorge)
    for (let i = 0; i < CAPS.grass; i++) {
      const s = startS + rand() * span;
      const frame = this.trailSpline.getFrameAt(s);
      if (frame.isBridge) continue;
      const w = frame.biomeWeights;
      const wBarrens = w.barrens || 0;
      const wGorge = w.gorge || 0;
      const wMeadow = w.meadow || 0;

      // No stiff grass stalks in rocky Barrens or sheer Cliffside Gorge
      if (wBarrens + wGorge > 0.35) continue;
      const tuftChance = wMeadow * 0.92 + w.y * 0.72 + w.x * 0.52 + w.z * 0.78;
      if (rand() > tuftChance) continue;

      const side = rand() < 0.5 ? -1 : 1;
      // Keep mid-height grass back from the bare dirt edge (2.0m+) so short turf bridges the gap naturally
      const u = side * (2.05 + Math.pow(rand(), 1.25) * (wMeadow > 0.3 ? 18.0 : 10.5));
      if (w.z > 0.25 && u > 5.2 && u < 13.8) continue;

      ground(dummy.position, frame, u, 0.05);
      dummy.rotation.set((rand() - 0.5) * 0.10, rand() * Math.PI * 2, (rand() - 0.5) * 0.10);
      const sc = 0.62 + rand() * 0.55;
      dummy.scale.set(sc, sc * (0.72 + rand() * 0.45), sc);
      dummy.updateMatrix();

      slot.grass.setMatrixAt(nGrass, dummy.matrix);
      const gMacro = 0.90 + 0.18 * (Math.cos(s * 0.055 - u * 0.09) * 0.5 + 0.5);
      const pal = wMeadow > 0.25 ? MEADOW_GRASS_TINTS : (w.x + w.y > 0.35 ? FOREST_GOLDEN_TINTS : GRASS_TINTS);
      tmpColor.copy(pal[Math.floor(rand() * pal.length)]).multiplyScalar(gMacro);
      slot.grass.setColorAt(nGrass, tmpColor);
      nGrass++;

      if (wMeadow < 0.35 && rand() < (w.x * 0.14 + w.z * 0.18)) {
        addFern(s, u, frame, w, 0.90);
      } else if (wMeadow < 0.35 && rand() < (w.x * 0.14 + w.y * 0.18)) {
        // Broad organic golden-brush & occasional crimson heather shrub patches
        const crimsonMask = Math.sin(s * 0.052 - u * 0.08 + 1.2);
        const sIdx = rand() < 0.52 ? 0 : 1;
        if (nShrub[sIdx] < CAPS.shrubPerVariant && !(w.z > 0.25 && u > 5.2 && u < 13.8)) {
          ground(dummy.position, frame, u, 0.06);
          dummy.rotation.set(0, rand() * Math.PI * 2, 0);
          dummy.scale.setScalar((0.68 + rand() * 0.65) * 0.88);
          dummy.updateMatrix();
          const idx = nShrub[sIdx]++;
          shrubs[sIdx].setMatrixAt(idx, dummy.matrix);
          const sPal = crimsonMask > 0.72 ? CRIMSON_HEATHER_TINTS : FOREST_GOLDEN_TINTS;
          tmpColor.copy(sPal[Math.floor(rand() * sPal.length)]).multiplyScalar(0.88 + rand() * 0.22);
          shrubs[sIdx].setColorAt(idx, tmpColor);
        }
      }
    }

    // 4. Clustered Flower Patches (Color-grouped poppy, daisy/yellow, pink & lavender drifts in Sunlit Meadow)
    const midFrame = this.trailSpline.getFrameAt(startS + span * 0.5);
    const midMeadow = midFrame.biomeWeights.meadow || 0;
    const midBarrens = midFrame.biomeWeights.barrens || 0;
    const midGorge = midFrame.biomeWeights.gorge || 0;

    if (midMeadow > 0.25) {
      const patchCount = 5;
      for (let p = 0; p < patchCount && nFlowers < CAPS.flowers; p++) {
        const patchS = startS + (p + 0.5) * (span / patchCount) + (rand() - 0.5) * 3.0;
        const side = p % 2 === 0 ? -1 : 1;
        const patchU = side * (2.2 + rand() * 14.5);
        const family = MEADOW_PATCH_FAMILIES[(chunkIndex + p) % MEADOW_PATCH_FAMILIES.length];
        const blooms = 34 + Math.floor(rand() * 24);
        const patchRadS = 2.6 + rand() * 2.4;
        const patchRadU = 2.2 + rand() * 3.2;

        for (let b = 0; b < blooms && nFlowers < CAPS.flowers; b++) {
          const ang = rand() * Math.PI * 2;
          const dist = Math.sqrt(rand());
          const fs = THREE.MathUtils.clamp(patchS + Math.cos(ang) * dist * patchRadS, startS, endS);
          const fu = patchU + Math.sin(ang) * dist * patchRadU;
          if (Math.abs(fu) < 1.75) continue;

          const f = this.trailSpline.getFrameAt(fs);
          if (f.isBridge) continue;
          ground(dummy.position, f, fu, 0.04);
          dummy.rotation.set(0, rand() * Math.PI * 2, 0);
          const fSc = 0.58 + rand() * 0.52;
          dummy.scale.set(fSc, fSc * (0.85 + rand() * 0.50), fSc);
          dummy.updateMatrix();

          slot.flowers.setMatrixAt(nFlowers, dummy.matrix);
          const col = family[Math.floor(rand() * family.length)];
          slot.flowers.setColorAt(nFlowers, col);
          nFlowers++;
        }
      }
    } else if (midBarrens + midGorge < 0.45) {
      // Subtle scattered wildflower clumps in Forest clearings & Sunset Ridge
      const clumpCount = 3;
      for (let p = 0; p < clumpCount && nFlowers < CAPS.flowers; p++) {
        const patchS = startS + rand() * span;
        const side = rand() < 0.5 ? -1 : 1;
        const patchU = side * (2.0 + rand() * 7.5);
        const col = PASTEL_FLOWER_PALETTE[Math.floor(rand() * PASTEL_FLOWER_PALETTE.length)];
        for (let b = 0; b < 14 && nFlowers < CAPS.flowers; b++) {
          const fs = THREE.MathUtils.clamp(patchS + (rand() - 0.5) * 3.2, startS, endS);
          const fu = patchU + (rand() - 0.5) * 2.8;
          if (Math.abs(fu) < 1.75) continue;
          const f = this.trailSpline.getFrameAt(fs);
          if (f.isBridge || (f.biomeWeights.z > 0.25 && fu > 2.8 && fu < 16.5)) continue;
          ground(dummy.position, f, fu, 0.04);
          dummy.rotation.set(0, rand() * Math.PI * 2, 0);
          const fSc = 0.50 + rand() * 0.45;
          dummy.scale.set(fSc, fSc * (0.85 + rand() * 0.45), fSc);
          dummy.updateMatrix();
          slot.flowers.setMatrixAt(nFlowers, dummy.matrix);
          slot.flowers.setColorAt(nFlowers, col);
          nFlowers++;
        }
      }
    }

    for (let v = 0; v < 3; v++) {
      trunks[v].count = nSpruce[v];
      canopies[v].count = nSpruce[v];
    }
    for(let v=0;v<BROADLEAF_VARIANTS;v++){
      const [trunk,leaf]=this._treePair(slot,3+v);
      trunk.count=leaf.count=nBroadleafVariant[v];
    }
    for (let v = 0; v < 2; v++) {
      ferns[v].count = nFern[v];
      shrubs[v].count = nShrub[v];
    }
    slot.shortTurf.count = nShortTurf;
    slot.grass.count = nGrass;
    slot.flowers.count = nFlowers;

    // Reverse order: shrinking the near prefix grows the matching far suffix
    // without remapping matrices or rendering a duplicate tree in stereo.
    for (let v=0;v<this.treeViews.length;v++) {
      const [,source]=this._treePair(slot,v);
      const proxy=slot['treeView'+v]; proxy.count = source.count;
      for (let i=0;i<source.count;i++) {
        source.getMatrixAt(source.count-i-1,dummy.matrix); proxy.setMatrixAt(i,dummy.matrix);
        source.getColorAt(source.count-i-1,tmpColor); proxy.setColorAt(i,tmpColor);
      }
    }
    this.lastVisibilityS = -Infinity;
    for (const key of Object.keys(slot)) {
      const m = slot[key];
      m.userData.fullCount = m.count;
      if (m.count) {
        m.computeBoundingSphere();
        m.boundingSphere.radius += 1; // conservative for wind displacement after instance transforms
      }
      if (key.startsWith('treeView')) m.count = 0;
      slot[key].instanceMatrix.needsUpdate = true;
      if (slot[key].instanceColor) slot[key].instanceColor.needsUpdate = true;
      slot[key].visible = slot[key].count > 0;
    }
  }

  setQuality(profile) {
    this.rank=THREE.MathUtils.clamp(Math.round(profile?.rank ?? 2),0,3);
    this.lastVisibilityS=-Infinity;
    // The first N complete blades remain spatially dispersed (deterministic seeds).
    this.geos.shortTurf.setDrawRange(0,15*[10,17,25,32][this.rank]);
    for(const geo of this.geos.broadleafCanopies)
      geo.setIndex(geo.userData.lodIndexes[Math.min(2,this.rank)]);
    this.geos.grass.setDrawRange(0,15*[8,13,18,22][this.rank]);
  }

  updateVisibility(playerS) {
    if (Math.abs(playerS-this.lastVisibilityS)<.75) return;
    this.lastVisibilityS=playerS;
    const p=this.trailSpline.getFrameAt(playerS).position;
    const near=TREE_NEAR[this.rank], groundRange=TURF_RANGE[this.rank];
    for (const slot of this.activeSlots.values()) {
      for (let v=0;v<this.treeViews.length;v++) {
        const [trunk,leaf]=this._treePair(slot,v);
        const far=slot['treeView'+v], n=trunk.userData.fullCount;
        const d=shellDistance(p,trunk);
        const broad=v>=3;
        const start=broad?[31,48,78,110][this.rank]:near;
        trunk.count=leaf.count=Math.round(n*smoothCoverage(d,start,start+28));
        if(broad)leaf.castShadow=this.rank>=1||d<24;
        far.count=n-trunk.count;
        trunk.visible=leaf.visible=trunk.count>0;
        far.visible=far.count>0;
      }
      for (const key of ['shortTurf','grass','flowers','fern0','fern1','shrub0','shrub1']) {
        const m=slot[key], d=shellDistance(p,m);
        const range=groundRange*(key==='shortTurf'?.83:key==='flowers'?1.30:1);
        const density=key==='grass'||key==='shortTurf'?TURF_DENSITY[this.rank]:1;
        const weight=smoothCoverage(d,range*.34,range);
        m.count=Math.round(m.userData.fullCount*density*weight);
        m.visible=m.count>0;
      }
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
