import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

/**
 * Stereo-native 3D atmospheric parity layer for WebXR headsets.
 * Desktop uses screen-space Tyndall rays & aerial haze in TiltShiftPostProcess;
 * in WebXR (where single-pass stereo post-processing is bypassed for 72-90 FPS),
 * this lightweight 1-draw-call volumetric light-shaft rig recreates warm
 * golden-hour crepuscular sunbeams natively in true 3D stereo depth.
 */
export class XRAtmosphereParity {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;

    // 7 angled volumetric sunbeam ribbons positioned in mid-distance ahead of the player
    const shaftCount = 7;
    const planeGeo = new THREE.PlaneGeometry(5.5, 28.0, 1, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uSunColor: sharedUniforms.uSunColor,
        uSunDir: sharedUniforms.uSunDir,
        uMeadowWeight: sharedUniforms.uMeadowWeight,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uMeadowWeight;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        void main() {
          // Soft horizontal & vertical feathering so shafts have zero hard polygon edges
          float horiz = sin(vUv.x * 3.14159265);
          horiz = horiz * horiz;
          float vert = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.18, vUv.y);

          // Grazing-angle fade prevents flat billboard popping in stereo VR
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float facing = pow(abs(dot(normalize(vWorldNormal), viewDir)), 0.75);

          // Strongest when looking toward the golden-hour sun (matching desktop Tyndall radial falloff)
          float lookSun = smoothstep(-0.15, 0.75, dot(-viewDir, normalize(uSunDir)));
          float shimmer = 0.84 + 0.16 * sin(vUv.y * 9.0 + uTime * 0.85 + vWorldPos.x * 0.3);

          // Keep alpha restrained so foreground silhouettes stay crisp (matching desktop vec3(0.38) clamp)
          float alpha = horiz * vert * facing * lookSun * shimmer * mix(0.11, 0.08, uMeadowWeight);
          vec3 col = mix(vec3(1.0, 0.78, 0.46), uSunColor, 0.5);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.shafts = [];
    for (let i = 0; i < shaftCount; i++) {
      const mesh = new THREE.Mesh(planeGeo, mat);
      const spreadX = (i - (shaftCount - 1) * 0.5) * 6.2;
      const distZ = -22.0 - (i % 3) * 11.0;
      const offsetY = 9.5 + (i % 2) * 2.5;
      mesh.userData = { spreadX, distZ, offsetY, tiltZ: -0.32 + (i % 3 - 1) * 0.06 };
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.shafts.push(mesh);
    }

    this.scene.add(this.group);
    this._sunTarget = new THREE.Vector3();
  }

  update(isPresenting, cameraWorldPos, sunDir) {
    this.group.visible = isPresenting;
    if (!isPresenting || !cameraWorldPos) return;

    this.group.position.copy(cameraWorldPos);
    // Align shaft rig gently toward sun azimuth so shafts slant naturally from the sun
    if (sunDir) {
      const sunYaw = Math.atan2(sunDir.x, sunDir.z);
      this.group.rotation.y = sunYaw + Math.PI;
    }

    for (let i = 0; i < this.shafts.length; i++) {
      const m = this.shafts[i];
      const u = m.userData;
      m.position.set(u.spreadX, u.offsetY, u.distZ);
      m.rotation.set(0.18, 0, u.tiltZ);
    }
  }
}
