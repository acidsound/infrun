import * as THREE from 'three';
import { sharedUniforms } from './SharedUniforms.js';

/**
 * Gritty, desaturated filmic golden-hour sunset sky dome (720m radius)
 * with soft natural atmospheric haze and misty alpine mountain silhouettes.
 */
export class PhysicalSunsetSky {
  constructor() {
    const geometry = new THREE.SphereGeometry(720, 64, 40);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uWindTime: sharedUniforms.uWindTime,
        uSunDir: sharedUniforms.uSunDir,
        uSunColor: sharedUniforms.uSunColor,
        uHazeColor: sharedUniforms.uHazeColor,
        uMeadowWeight: sharedUniforms.uMeadowWeight,
        uIsXR: sharedUniforms.uIsXR,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uWindTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHazeColor;
        uniform float uMeadowWeight;
        uniform float uIsXR;

        varying vec3 vDir;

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

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * noise2(p);
            p = p * 2.02 + vec2(13.7, 29.3);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float y = clamp(dir.y, -0.35, 1.0);
          float h = clamp(y, 0.0, 1.0);

          vec3 sunDir = normalize(uSunDir);
          float sunCos = max(dot(dir, sunDir), 0.0);

          // Balanced photographic golden-hour sky, lifting to bright airy late-afternoon blue in Sunlit Meadow
          vec3 zenithCol = mix(vec3(0.025, 0.22, 0.48), vec3(0.08, 0.34, 0.66), uMeadowWeight);
          vec3 midCol    = mix(vec3(0.14, 0.28, 0.42), vec3(0.30, 0.50, 0.68), uMeadowWeight);
          vec3 horizCol  = mix(vec3(0.58, 0.30, 0.13), vec3(0.70, 0.58, 0.42), uMeadowWeight);

          vec3 sky = mix(horizCol, midCol, smoothstep(0.0, 0.17, h));
          sky = mix(sky, zenithCol, smoothstep(0.14, 0.46, h));

          // Controlled solar glow & warm amber-gold sun disc (zero white blowout)
          float mieWide = pow(sunCos, 10.0) * 0.12;
          float mieTight = pow(sunCos, 42.0) * 0.22;
          float sunDisc = smoothstep(0.9970, 0.9985, sunCos);
          sky += vec3(0.88, 0.56, 0.28) * mieWide;
          sky += vec3(0.98, 0.78, 0.48) * mieTight;
          sky = mix(sky, vec3(1.32, 1.04, 0.68), sunDisc);

          // Sculpted sunset clouds: cool slate-blue bellies with restrained golden-apricot rims
          if (y > 0.025) {
            vec2 cuv1 = dir.xz / (y + 0.18) * 1.15 + vec2(uWindTime * 0.005, uWindTime * 0.002);
            vec2 cuv2 = dir.xz / (y + 0.28) * 2.10 - vec2(uWindTime * 0.003, uWindTime * 0.004);
            float n1 = fbm(cuv1);
            float n2 = fbm(cuv2);

            float lowBand = smoothstep(0.44, 0.74, n1) * smoothstep(0.025, 0.12, y) * smoothstep(0.65, 0.22, y);
            float highWisp = smoothstep(0.52, 0.80, n2) * smoothstep(0.12, 0.30, y) * smoothstep(0.92, 0.42, y) * 0.55;
            float cloudMask = clamp(lowBand + highWisp * (1.0 - lowBand * 0.6), 0.0, 0.76);

            vec3 cloudBelly = vec3(0.13, 0.16, 0.24);
            vec3 cloudRim = mix(vec3(0.82, 0.72, 0.62), vec3(0.96, 0.76, 0.50), pow(sunCos, 1.8));
            float rimWeight = smoothstep(0.42, 0.76, n1);
            vec3 cloudCol = mix(cloudRim, cloudBelly, rimWeight * 0.78);

            sky = mix(sky, cloudCol, cloudMask);
          }

          // Soft misty alpine mountain silhouettes
          float az = atan(dir.z, dir.x);
          float r3 = 0.056 + 0.024 * sin(az * 3.0 + 0.5) + 0.012 * sin(az * 7.0 - 1.1) + 0.006 * noise2(vec2(az * 8.0, 1.0));
          float r2 = 0.034 + 0.018 * sin(az * 4.0 + 2.1) + 0.009 * cos(az * 9.0 + 0.6);
          float r1 = 0.016 + 0.010 * sin(az * 6.0 + 1.5) + 0.005 * cos(az * 13.0);

          vec3 mistCol = mix(vec3(0.749, 0.553, 0.376), vec3(0.76, 0.78, 0.72), uMeadowWeight);
          vec3 m3Col = mix(mistCol, vec3(0.68, 0.50, 0.36), 0.5);
          vec3 m2Col = mix(mistCol * 0.74, vec3(0.42, 0.31, 0.23), 0.5);
          vec3 m1Col = vec3(0.24, 0.18, 0.14);

          if (y < r3 && y > -0.35) sky = mix(sky, m3Col, smoothstep(r3, r3 - 0.006, y) * 0.68);
          if (y < r2 && y > -0.35) sky = mix(sky, m2Col, smoothstep(r2, r2 - 0.005, y) * 0.78);
          if (y < r1 && y > -0.35) sky = mix(sky, m1Col, smoothstep(r1, r1 - 0.004, y) * 0.86);

          if (y < 0.0) {
            sky = mix(sky, mistCol * 0.55, smoothstep(0.0, -0.14, y));
          }

          // In WebXR, custom ShaderMaterial bypasses TiltShiftPostProcess ACES + sRGB gamma encoding;
          // apply the exact same ACES (0.88 sky exposure) + gamma 2.2 so WebXR sky matches desktop's bright blue!
          if (uIsXR > 0.5) {
            vec3 x = sky * 0.90;
            sky = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
            sky = pow(sky, vec3(1.0 / 2.2));
          }
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  bakeEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    const envScene = new THREE.Scene();
    const cloneMesh = new THREE.Mesh(this.mesh.geometry, this.mesh.material);
    envScene.add(cloneMesh);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  update(cameraWorldPos) {
    if (cameraWorldPos) {
      this.mesh.position.copy(cameraWorldPos);
    }
  }
}
