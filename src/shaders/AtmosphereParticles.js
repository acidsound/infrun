import * as THREE from 'three';
import { sharedUniforms } from './SharedUniforms.js';

/**
 * Delicate backlit floating forest dust/pollen motes catching Tyndall sunbeams.
 */
export class AtmosphereParticles {
  constructor(scene) {
    this.scene = scene;

    const count = 320;
    const offsets = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      offsets[i * 3 + 0] = (Math.random() - 0.5) * 32.0;
      offsets[i * 3 + 1] = Math.random() * 9.0;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 32.0;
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
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uWindTime;
        uniform vec3 uPlayerPos;
        uniform vec2 uWindDir;
        varying float vAlpha;

        void main() {
          vec3 boxSize = vec3(32.0, 9.0, 32.0);
          vec3 drift = vec3(
            uWindDir.x * uWindTime * 0.85 + sin(uTime * 0.55 + aSeed) * 0.75,
            sin(uTime * 0.45 + aSeed * 1.7) * 0.55 - uTime * 0.10,
            uWindDir.y * uWindTime * 0.85 + cos(uTime * 0.50 + aSeed) * 0.75
          );
          vec3 rel = mod(position + drift - uPlayerPos + boxSize * 0.5, boxSize) - boxSize * 0.5;
          vec3 worldPos = uPlayerPos + rel + vec3(0.0, 1.3, 0.0);

          float dist = length(rel);
          vAlpha = smoothstep(16.0, 3.5, dist) * (0.28 + 0.36 * sin(uTime * 2.2 + aSeed));

          vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
          gl_PointSize = clamp(24.0 / max(-mvPos.z, 1.0), 1.5, 5.5);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = dot(c, c);
          if (r > 0.25) discard;
          float soft = smoothstep(0.25, 0.02, r);
          gl_FragColor = vec4(uSunColor, soft * vAlpha * 0.55);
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
