import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function ridgeProfile(angle, seed, baseHeight, amp) {
  // Multi-octave ridged mountain profile along azimuth
  let h = 0;
  let a = 1.0;
  let freq = 3.0;
  let norm = 0;
  for (let o = 0; o < 5; o++) {
    const phase = seed * 17.3 + o * 4.71;
    const raw = Math.sin(angle * freq + phase) * 0.65 + Math.cos(angle * (freq * 1.37) - phase * 0.6) * 0.35;
    const ridged = 1.0 - Math.abs(raw);
    h += a * ridged * ridged;
    norm += a;
    freq *= 1.88;
    a *= 0.52;
  }
  // Macro saddle/peak modulation so the horizon has dramatic valleys and peaks
  const macro = 0.55 + 0.45 * Math.sin(angle * 2.0 + seed * 3.1);
  return baseHeight + (h / norm) * amp * macro;
}

function buildRidgeRingGeometry({ radius, segments, baseY, baseHeight, amp, seed }) {
  const cols = segments + 1;
  const rows = 2; // bottom skirt + serrated ridge crest
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const ang = frac * Math.PI * 2;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);

    // Subtle radial crag offset so silhouette has real 3D parallax depth
    const radJitter = radius + (hash1(i * 1.7 + seed) - 0.5) * radius * 0.08;
    const crestY = baseY + ridgeProfile(ang, seed, baseHeight, amp);
    const skirtY = baseY - 26;

    const topIdx = i * 2;
    const botIdx = i * 2 + 1;

    positions[topIdx * 3 + 0] = cx * radJitter;
    positions[topIdx * 3 + 1] = crestY;
    positions[topIdx * 3 + 2] = cz * radJitter;

    positions[botIdx * 3 + 0] = cx * radius;
    positions[botIdx * 3 + 1] = skirtY;
    positions[botIdx * 3 + 2] = cz * radius;

    // Inward-facing normals (toward camera at ring center)
    normals[topIdx * 3 + 0] = -cx;
    normals[topIdx * 3 + 1] = 0.32;
    normals[topIdx * 3 + 2] = -cz;

    normals[botIdx * 3 + 0] = -cx;
    normals[botIdx * 3 + 1] = 0.12;
    normals[botIdx * 3 + 2] = -cz;

    uvs[topIdx * 2 + 0] = frac * 12.0;
    uvs[topIdx * 2 + 1] = 1.0;

    uvs[botIdx * 2 + 0] = frac * 12.0;
    uvs[botIdx * 2 + 1] = 0.0;
  }

  for (let i = 0; i < segments; i++) {
    const t0 = i * 2;
    const b0 = i * 2 + 1;
    const t1 = (i + 1) * 2;
    const b1 = (i + 1) * 2 + 1;
    // Inward-facing winding visible from inside the ring
    indices.push(t0, t1, b0, t1, b1, b0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createVistaMaterial({ baseColor, hazeAmount, rimStrength }) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthWrite: true,
    transparent: false,
    fog: false,
    uniforms: {
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uHazeColor: sharedUniforms.uHazeColor,
      uIsXR: sharedUniforms.uIsXR,
      uBaseColor: { value: new THREE.Color(baseColor) },
      uHazeAmount: { value: hazeAmount },
      uRimStrength: { value: rimStrength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHazeColor;
      uniform float uIsXR;
      uniform vec3 uBaseColor;
      uniform float uHazeAmount;
      uniform float uRimStrength;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        vec3 sunDir = normalize(uSunDir);

        // Subtle strata & treeline grain along the distant slope
        float slopeNoise = noise2(vec2(vUv.x * 5.5, vUv.y * 8.0)) * 0.65
                         + noise2(vec2(vUv.x * 16.0, vUv.y * 18.0)) * 0.35;
        float crestFactor = smoothstep(0.35, 1.0, vUv.y);
        float valleyMist = smoothstep(0.58, 0.08, vUv.y);

        // Directional golden-hour grazing light & warm sun-facing atmospheric scatter
        float ndl = max(0.0, dot(normalize(vWorldNormal), sunDir));
        float sunForward = pow(max(0.0, dot(viewDir, sunDir)), 4.0);

        vec3 col = uBaseColor * (0.82 + 0.34 * slopeNoise);
        col += uSunColor * ndl * 0.16 * crestFactor;

        // Warm atmospheric rim glow along the mountain crest facing the sun
        vec3 rim = uSunColor * sunForward * crestFactor * uRimStrength;
        col += min(rim, vec3(0.28));

        // Aerial perspective haze: thicker mist in valleys, blended smoothly toward horizon haze
        float aerial = clamp(uHazeAmount + valleyMist * 0.36, 0.0, 0.90);
        vec3 mistCol = mix(uHazeColor * 0.85, vec3(0.74, 0.56, 0.40), 0.35);
        col = mix(col, mistCol, aerial);

        if (uIsXR > 0.5) {
          vec3 x = col * 1.04;
          col = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          col = pow(col, vec3(1.0 / 2.2));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 3D Mid-Far Parallax Vista Ridges (Foreground / Midground / Vista Layering).
 * Two concentric ridged mountain rings beyond the 44m active terrain ribbon
 * that shift gently with world position for true depth parallax and aerial perspective.
 */
export class VistaRidgeLayer {
  constructor(scene) {
    this.group = new THREE.Group();

    // Mid-distance forested foothill ridge (~210m radius)
    const nearGeo = buildRidgeRingGeometry({
      radius: 215,
      segments: 128,
      baseY: -6,
      baseHeight: 16,
      amp: 26,
      seed: 1.7,
    });
    const nearMat = createVistaMaterial({
      baseColor: '#2c2e28',
      hazeAmount: 0.44,
      rimStrength: 0.24,
    });
    this.nearRing = new THREE.Mesh(nearGeo, nearMat);
    this.nearRing.frustumCulled = false;
    this.nearRing.renderOrder = -6;

    // Far alpine peak range (~390m radius)
    const farGeo = buildRidgeRingGeometry({
      radius: 390,
      segments: 144,
      baseY: -10,
      baseHeight: 36,
      amp: 58,
      seed: 4.3,
    });
    const farMat = createVistaMaterial({
      baseColor: '#3f3632',
      hazeAmount: 0.64,
      rimStrength: 0.32,
    });
    this.farRing = new THREE.Mesh(farGeo, farMat);
    this.farRing.frustumCulled = false;
    this.farRing.renderOrder = -7;

    this.group.add(this.farRing);
    this.group.add(this.nearRing);
    scene.add(this.group);
  }

  update(cameraWorldPos) {
    if (!cameraWorldPos) return;
    // Follow camera position with subtle parallax rotation/elevation damping
    this.nearRing.position.set(
      cameraWorldPos.x,
      cameraWorldPos.y * 0.55 - 2.0,
      cameraWorldPos.z
    );
    this.farRing.position.set(
      cameraWorldPos.x,
      cameraWorldPos.y * 0.35 - 4.0,
      cameraWorldPos.z
    );
    // Gentle parallax drift as the runner travels through the world
    this.nearRing.rotation.y = (cameraWorldPos.x * 0.00035 - cameraWorldPos.z * 0.00025);
    this.farRing.rotation.y = (cameraWorldPos.x * 0.00014 - cameraWorldPos.z * 0.00010);
  }
}
