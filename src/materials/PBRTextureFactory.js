import * as THREE from 'three';
import { createDirtTrailTextures } from './GroundTexture.js';

function makeCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return { canvas: c, ctx: c.getContext('2d'), size };
}

function finalizeTexture(canvas, isSRGB = true, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalTexture(heightData, size, strength = 2.4) {
  const { canvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      d[idx + 0] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, false);
}

function createPRNG(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Stamp across every touched edge of a repeating tile. This also handles
// diagonally crossing corner stamps instead of clipping a colour patch.
function wrapStamp(size,x,y,r,paint){
  const xs=[x],ys=[y];
  if(x-r<0)xs.push(x+size); if(x+r>size)xs.push(x-size);
  if(y-r<0)ys.push(y+size); if(y+r>size)ys.push(y-size);
  for(const px of xs)for(const py of ys)paint(px,py);
}

// Warm needle litter is its own surface, not a global grade applied to the meadow.
function buildPineDuff(size=256) {
  const {canvas,ctx}=makeCanvas(size), rand=createPRNG(19017);
  ctx.fillStyle='#484034'; ctx.fillRect(0,0,size,size);
  for(let i=0;i<130;i++){
    const x=rand()*size,y=rand()*size,r=3+rand()*17;
    ctx.fillStyle=rand()>.45?'rgba(105,81,53,.19)':'rgba(39,38,31,.22)';
    wrapStamp(size,x,y,r,(px,py)=>{ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();});
  }
  for(let i=0;i<930;i++){
    const x=rand()*size,y=rand()*size,a=rand()*Math.PI*2,l=2+rand()*8.5;
    const dx=Math.cos(a)*l,dy=Math.sin(a)*l,bend=(rand()-.5)*.28;
    ctx.strokeStyle=rand()<.42?'rgba(119,92,59,.62)':
                    rand()<.59?'rgba(60,49,34,.83)':'rgba(90,77,49,.82)';
    ctx.lineWidth=.62+rand()*.62;
    wrapStamp(size,x,y,l+1,(px,py)=>{
      ctx.beginPath();ctx.moveTo(px-dx*.5,py-dy*.5);
      ctx.quadraticCurveTo(px+dy*bend,py-dx*bend,px+dx*.5,py+dy*.5);ctx.stroke();
    });
  }
  return finalizeTexture(canvas,true);
}

function buildMossFloorTextures(size = 512) {
  const { canvas, ctx } = makeCanvas(size);
  const height = new Float32Array(size * size);
  const rand = createPRNG(202);

  // Rich alpine moss & meadow turf contrasting clearly against the brown dirt trail
  ctx.fillStyle = '#3c5426';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 4 + rand() * 15;
    const g = 82 + Math.floor(rand() * 48);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.68)}, ${g}, ${Math.floor(g * 0.42)}, 0.54)`;
    wrapStamp(size,x,y,rad+1,(px,py)=>{
      ctx.beginPath();ctx.arc(px,py,rad,0,Math.PI*2);ctx.fill();
    });
  }

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(72, 54, 34, 0.48)';
    ctx.lineWidth = 1.5;
    wrapStamp(size,x,y,12,(px,py)=>{
      ctx.beginPath();ctx.moveTo(px,py);
      ctx.lineTo(px+Math.cos(ang)*11,py+Math.sin(ang)*11);ctx.stroke();
    });
  }

  const img = ctx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4 + 1] / 255;
  }

  return {
    map: finalizeTexture(canvas, true),
    normalMap: heightToNormalTexture(height, size, 2.6),
  };
}

function buildConiferBarkTextures(size = 512) {
  const { canvas, ctx } = makeCanvas(size);
  const height = new Float32Array(size * size);
  const rand = createPRNG(303);

  ctx.fillStyle = '#362921';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const w = 3 + rand() * 14;
    ctx.fillStyle = rand() > 0.45
      ? `rgba(22, 16, 13, ${0.45 + rand() * 0.4})`
      : `rgba(82, 62, 48, ${0.34 + rand() * 0.35})`;
    ctx.fillRect(x, 0, w, size);
  }

  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 6 + rand() * 20;
    const h = 10 + rand() * 38;
    ctx.fillStyle = rand() > 0.85
      ? 'rgba(76, 86, 58, 0.32)'
      : `rgba(44, 32, 25, ${0.28 + rand() * 0.35})`;
    ctx.fillRect(x, y, w, h);
  }

  const img = ctx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = (img[i * 4] + img[i * 4 + 1]) / 510;
  }

  return {
    map: finalizeTexture(canvas, true),
    normalMap: heightToNormalTexture(height, size, 4.0),
  };
}

/**
 * Dense, bushy, multi-layered natural conifer bough sprays.
 */
function buildSpruceBranchTextures(size = 512) {
  const { canvas, ctx } = makeCanvas(size);
  const { canvas: aCanvas, ctx: aCtx } = makeCanvas(size);
  const rand = createPRNG(404);

  ctx.clearRect(0, 0, size, size);
  aCtx.fillStyle = '#000';
  aCtx.fillRect(0, 0, size, size);

  const drawBoughSpray = (x0, y0, x1, y1, width, needleScale = 1.0) => {
    ctx.strokeStyle = '#332319';
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    aCtx.strokeStyle = '#fff';
    aCtx.lineWidth = width;
    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.lineTo(x1, y1);
    aCtx.stroke();

    const steps = 82;
    for (let i = 2; i < steps; i++) {
      const t = i / steps;
      const bx = THREE.MathUtils.lerp(x0, x1, t);
      const by = THREE.MathUtils.lerp(y0, y1, t);
      const baseAng = Math.atan2(y1 - y0, x1 - x0);
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const ang = baseAng + side * (0.35 + rand() * 0.78);
          const nLen = (1 - t * 0.42) * (28 + rand() * 34) * needleScale;
          const nx = bx + Math.cos(ang) * nLen;
          const ny = by + Math.sin(ang) * nLen;

          const g = 42 + Math.floor(rand() * 44);
          const tipWarm = k === 2 ? 12 : 0;
          ctx.strokeStyle = `rgb(${Math.floor(g * 0.58) + tipWarm}, ${g + tipWarm}, ${Math.floor(g * 0.34)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.stroke();

          aCtx.strokeStyle = '#fff';
          aCtx.lineWidth = 2.8;
          aCtx.beginPath();
          aCtx.moveTo(bx, by);
          aCtx.lineTo(nx, ny);
          aCtx.stroke();
        }
      }
    }
  };

  drawBoughSpray(size * 0.5, size * 0.96, size * 0.5, size * 0.06, 7, 1.1);
  drawBoughSpray(size * 0.5, size * 0.80, size * 0.12, size * 0.42, 5, 1.0);
  drawBoughSpray(size * 0.5, size * 0.78, size * 0.88, size * 0.40, 5, 1.0);
  drawBoughSpray(size * 0.5, size * 0.58, size * 0.16, size * 0.24, 4, 0.9);
  drawBoughSpray(size * 0.5, size * 0.56, size * 0.84, size * 0.22, 4, 0.9);
  drawBoughSpray(size * 0.5, size * 0.36, size * 0.28, size * 0.10, 3, 0.75);
  drawBoughSpray(size * 0.5, size * 0.35, size * 0.72, size * 0.09, 3, 0.75);

  return {
    map: finalizeTexture(canvas, true),
    alphaMap: finalizeTexture(aCanvas, false),
  };
}

/**
 * Multi-leaf hillside woodland shrub texture (matching foreground right bush in uploaded photo).
 */
function buildWoodlandBushTextures(size = 256) {
  const { canvas, ctx } = makeCanvas(size);
  const { canvas: aCanvas, ctx: aCtx } = makeCanvas(size);
  const rand = createPRNG(707);

  aCtx.fillStyle = '#000';
  aCtx.fillRect(0, 0, size, size);

  // Dark branching twigs
  for (let b = 0; b < 7; b++) {
    const x0 = size * (0.45 + (rand() - 0.5) * 0.15);
    const x1 = size * (0.14 + rand() * 0.72);
    const y1 = size * (0.10 + rand() * 0.38);
    ctx.strokeStyle = '#2d2218';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x0, size * 0.96);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    aCtx.strokeStyle = '#fff';
    aCtx.lineWidth = 3.5;
    aCtx.beginPath();
    aCtx.moveTo(x0, size * 0.96);
    aCtx.lineTo(x1, y1);
    aCtx.stroke();

    // Overlapping lanceolate olive leaves along each twig
    for (let i = 0; i < 16; i++) {
      const t = 0.2 + (i / 16) * 0.8;
      const lx = THREE.MathUtils.lerp(x0, x1, t) + (rand() - 0.5) * 22;
      const ly = THREE.MathUtils.lerp(size * 0.96, y1, t) + (rand() - 0.5) * 18;
      const ang = (rand() - 0.5) * 1.8;
      const rx = 6 + rand() * 5;
      const ry = 14 + rand() * 10;

      const g = 54 + Math.floor(rand() * 44);
      ctx.fillStyle = `rgb(${Math.floor(g * 0.65)}, ${g}, ${Math.floor(g * 0.34)})`;
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, ang, 0, Math.PI * 2);
      ctx.fill();

      aCtx.fillStyle = '#fff';
      aCtx.beginPath();
      aCtx.ellipse(lx, ly, rx, ry, ang, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  return {
    map: finalizeTexture(canvas, true),
    alphaMap: finalizeTexture(aCanvas, false),
  };
}

function buildFernTextures(size = 256) {
  const { canvas, ctx } = makeCanvas(size);
  const { canvas: aCanvas, ctx: aCtx } = makeCanvas(size);

  aCtx.fillStyle = '#000';
  aCtx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#334222';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.06);
  ctx.stroke();

  aCtx.strokeStyle = '#fff';
  aCtx.lineWidth = 3;
  aCtx.beginPath();
  aCtx.moveTo(size * 0.5, size * 0.96);
  aCtx.lineTo(size * 0.5, size * 0.06);
  aCtx.stroke();

  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const y = size * (0.9 - t * 0.82);
    const span = Math.sin(t * Math.PI * 0.92) * (size * 0.40);
    for (const side of [-1, 1]) {
      ctx.fillStyle = `rgb(${52 + Math.floor(t * 20)}, ${74 + Math.floor(t * 26)}, 34)`;
      ctx.beginPath();
      ctx.ellipse(size * 0.5 + side * span * 0.5, y, span * 0.52, 6.2, side * -0.18, 0, Math.PI * 2);
      ctx.fill();

      aCtx.fillStyle = '#fff';
      aCtx.beginPath();
      aCtx.ellipse(size * 0.5 + side * span * 0.5, y, span * 0.52, 6.2, side * -0.18, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  return {
    map: finalizeTexture(canvas, true),
    alphaMap: finalizeTexture(aCanvas, false),
  };
}

function buildWildGrassTextures(size = 256) {
  const { canvas, ctx } = makeCanvas(size);
  const { canvas: aCanvas, ctx: aCtx } = makeCanvas(size);
  const rand = createPRNG(505);

  aCtx.fillStyle = '#000';
  aCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 28; i++) {
    const bx = size * (0.10 + rand() * 0.80);
    const tx = bx + (rand() - 0.5) * 78;
    const ty = size * (0.04 + rand() * 0.36);
    const cx = (bx + tx) * 0.5 + (rand() - 0.5) * 24;

    const grad = ctx.createLinearGradient(bx, size, tx, ty);
    grad.addColorStop(0, '#323c20');
    grad.addColorStop(0.60, '#5f6434');
    grad.addColorStop(1, '#ba9b5a');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.2 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo(cx, size * 0.55, tx, ty);
    ctx.stroke();

    aCtx.strokeStyle = '#fff';
    aCtx.lineWidth = 2.8 + rand() * 1.8;
    aCtx.beginPath();
    aCtx.moveTo(bx, size);
    aCtx.quadraticCurveTo(cx, size * 0.55, tx, ty);
    aCtx.stroke();

    if (i % 2 === 0) {
      // Feathery backlit foxtail/pampas plume + tiny sunlit seed glints
      ctx.fillStyle = 'rgba(198, 166, 108, 0.92)';
      ctx.beginPath();
      ctx.ellipse(tx, ty + 4, 4.2, 16, (tx - bx) * 0.008, 0, Math.PI * 2);
      ctx.fill();

      aCtx.fillStyle = '#fff';
      aCtx.beginPath();
      aCtx.ellipse(tx, ty + 4, 4.2, 16, (tx - bx) * 0.008, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  return {
    map: finalizeTexture(canvas, true),
    alphaMap: finalizeTexture(aCanvas, false),
  };
}

function buildMossyRockTextures(size = 256, forCliff = false) {
  const { canvas, ctx } = makeCanvas(size);
  const height = new Float32Array(size * size);
  const rand = createPRNG(606);

  ctx.fillStyle = '#4e4b46';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 14;
    const v = 58 + Math.floor(rand() * 54);
    ctx.fillStyle = rand() > 0.74
      ? 'rgba(56, 70, 38, 0.45)'
      : `rgba(${v}, ${v - 3}, ${v - 6}, 0.5)`;
    if(forCliff)wrapStamp(size,x,y,r+1,(px,py)=>{
      ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();
    });else{
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }
  }

  if(forCliff)return finalizeTexture(canvas,true);
  const img = ctx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  return {
    map: finalizeTexture(canvas, true),
    normalMap: heightToNormalTexture(height, size, 3.4),
  };
}

function buildWildflowerClusterTextures(size = 256) {
  const { canvas, ctx } = makeCanvas(size);
  const { canvas: aCanvas, ctx: aCtx } = makeCanvas(size);
  const rand = createPRNG(808);

  aCtx.fillStyle = '#000';
  aCtx.fillRect(0, 0, size, size);

  // Neutral white/cream petals so InstancedMesh per-instance pastel colors tint them cleanly!
  for (let i = 0; i < 8; i++) {
    const bx = size * (0.20 + rand() * 0.60);
    const tx = bx + (rand() - 0.5) * 62;
    const ty = size * (0.14 + rand() * 0.36);
    const cx = (bx + tx) * 0.5 + (rand() - 0.5) * 18;

    // Slender green-olive stem
    ctx.strokeStyle = '#5a6e42';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo(cx, size * 0.62, tx, ty);
    ctx.stroke();

    aCtx.strokeStyle = '#fff';
    aCtx.lineWidth = 2.8;
    aCtx.beginPath();
    aCtx.moveTo(bx, size);
    aCtx.quadraticCurveTo(cx, size * 0.62, tx, ty);
    aCtx.stroke();

    // 5-petal blossom head (bright neutral white-cream tinted by instanceColor)
    const petalCount = 5;
    const pr = 7.5 + rand() * 4.5;
    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2 + rand() * 0.2;
      const px = tx + Math.cos(ang) * pr * 0.72;
      const py = ty + Math.sin(ang) * pr * 0.72;

      ctx.fillStyle = '#f2f0ec';
      ctx.beginPath();
      ctx.arc(px, py, pr * 0.58, 0, Math.PI * 2);
      ctx.fill();

      aCtx.fillStyle = '#fff';
      aCtx.beginPath();
      aCtx.arc(px, py, pr * 0.62, 0, Math.PI * 2);
      aCtx.fill();
    }

    // Subtle dark/warm stamen center
    ctx.fillStyle = '#5c4b34';
    ctx.beginPath();
    ctx.arc(tx, ty, pr * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: finalizeTexture(canvas, true),
    alphaMap: finalizeTexture(aCanvas, false),
  };
}

export function createPBRTextureSet() {
  return {
    dirtTrail: createDirtTrailTextures(),
    mossFloor: buildMossFloorTextures(512),
    pineDuff: buildPineDuff(256),
    coniferBark: buildConiferBarkTextures(512),
    spruceBranch: buildSpruceBranchTextures(512),
    woodlandBush: buildWoodlandBushTextures(256),
    fernFrond: buildFernTextures(256),
    wildGrass: buildWildGrassTextures(256),
    wildflowerCluster: buildWildflowerClusterTextures(256),
    mossyRock: buildMossyRockTextures(256),
    cliffRock: buildMossyRockTextures(256,true),
  };
}
