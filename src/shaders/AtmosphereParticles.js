import * as THREE from 'three';
import { sharedUniforms } from './SharedUniforms.js';

/**
 * Dual-mode GPU-wrapped atmospheric particles:
 *  - Forest/Ridge/Creek/Gorge: delicate backlit golden dust & pollen motes
 *  - Sunlit Meadow (uMeadowWeight -> 1): luminous floating dandelion seeds (pappus fluff)
 *    drifting gently upward and across the sunlit breeze.
 */
export class AtmosphereParticles {
  constructor(scene) {
    this.scene = scene;

    const count = 460;
    const offsets = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      offsets[i * 3 + 0] = (Math.random() - 0.5) * 34.0;
      offsets[i * 3 + 1] = Math.random() * 9.5;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 34.0;
      seeds[i] = Math.random() * 6.28318;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const pMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uWindTime: sharedUniforms.uWindTime,
        uPlayerPos: sharedUniforms.uPlayerPos,
        uSunColor: sharedUniforms.uSunColor,
        uWindDir: sharedUniforms.uWindDir,
        uMeadowWeight: sharedUniforms.uMeadowWeight,
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uWindTime;
        uniform vec3 uPlayerPos;
        uniform vec2 uWindDir;
        uniform float uMeadowWeight;
        varying float vAlpha;
        varying float vSeed;

        void main() {
          vSeed = aSeed;
          vec3 boxSize = vec3(34.0, 9.5, 34.0);

          // In Sunlit Meadow, dandelion fluff catches warm thermal updrafts & lazy breeze eddies
          float breezeBoost = mix(1.0, 1.55, uMeadowWeight);
          float vertDrift = mix(-0.10, 0.24, uMeadowWeight);
          vec3 drift = vec3(
            uWindDir.x * uWindTime * 0.85 * breezeBoost + sin(uTime * 0.62 + aSeed) * (0.75 + uMeadowWeight * 0.65),
            sin(uTime * 0.52 + aSeed * 1.7) * (0.55 + uMeadowWeight * 0.45) + uTime * vertDrift,
            uWindDir.y * uWindTime * 0.85 * breezeBoost + cos(uTime * 0.55 + aSeed) * (0.75 + uMeadowWeight * 0.65)
          );
          vec3 rel = mod(position + drift - uPlayerPos + boxSize * 0.5, boxSize) - boxSize * 0.5;
          vec3 worldPos = uPlayerPos + rel + vec3(0.0, 1.25, 0.0);

          float dist = length(rel);
          float shimmer = 0.34 + 0.38 * sin(uTime * 2.1 + aSeed);
          vAlpha = smoothstep(17.0, 3.0, dist) * mix(shimmer, 0.58 + 0.32 * sin(uTime * 1.4 + aSeed), uMeadowWeight);

          vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
          float baseSize = mix(24.0, 56.0, uMeadowWeight);
          float maxSize = mix(5.5, 13.5, uMeadowWeight);
          gl_PointSize = clamp(baseSize / max(-mvPos.z, 1.0), 1.6, maxSize);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        uniform float uMeadowWeight;
        varying float vAlpha;
        varying float vSeed;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;

          // Classic soft golden forest dust mote
          float mote = smoothstep(0.25, 0.02, r2);

          // Delicate floating dandelion seed (radial feathery pappus + tiny warm seed core)
          float r = sqrt(r2);
          float ang = atan(c.y, c.x) + vSeed;
          float rays = 0.55 + 0.45 * cos(ang * 7.0);
          float pappus = smoothstep(0.46, 0.06, r) * mix(0.65, 1.0, rays) * smoothstep(0.04, 0.14, r);
          float core = smoothstep(0.14, 0.01, r);
          float dandelion = clamp(pappus * 0.85 + core * 0.95, 0.0, 1.0);

          float shape = mix(mote, dandelion, uMeadowWeight);
          vec3 fluffCol = vec3(1.0, 0.98, 0.92);
          vec3 finalCol = mix(uSunColor, fluffCol, uMeadowWeight * 0.82);
          float finalOpacity = mix(0.55, 0.78, uMeadowWeight);

          gl_FragColor = vec4(finalCol, shape * vAlpha * finalOpacity);
        }
      `,
    });

    this.particles = new THREE.Points(pGeo, pMat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  update() {
    // GPU-driven wrap via sharedUniforms.uPlayerPos
  }
}
