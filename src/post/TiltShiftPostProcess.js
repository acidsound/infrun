import * as THREE from 'three';

/**
 * Optimized single-pass post-processing:
 * 1. Depth-Aware Scheimpflug Tilt-Shift with Far-Field CoC Clamping (preserves distant mountain silhouettes)
 * 2. Subtle Aerial Perspective Depth Haze (depth reads via atmosphere rather than heavy far blur)
 * 3. Silhouette-safe 6-tap Optical Highlight Bloom
 * 4. REAL 12-step Depth-Occluded Tyndall crepuscular sunbeams + dust shimmer
 * 5. ACES Filmic tone mapping + gritty natural grading + soft vignette + light film grain
 */
export class TiltShiftPostProcess {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    const dpr = renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));

    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    this.rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture,
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._sunWorld = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();

    this.material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: depthTexture },
        uTexelSize: { value: new THREE.Vector2(1 / w, 1 / h) },
        uCameraNear: { value: 0.1 },
        uCameraFar: { value: 1000.0 },
        uTime: { value: 0.0 },
        uSunScreenPos: { value: new THREE.Vector2(0.5, 0.55) },
        uSunVisibility: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uTexelSize;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uTime;
        uniform vec2 uSunScreenPos;
        uniform float uSunVisibility;

        varying vec2 vUv;

        float linearizeDepth(float d) {
          float z = d * 2.0 - 1.0;
          return (2.0 * uCameraNear * uCameraFar) / (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear));
        }

        // Far-field CoC clamped Scheimpflug tilt-shift:
        // keeps soft foreground/edge lens character without smearing distant ridges and treeline silhouettes.
        float computeCoC(float viewZ, vec2 uv) {
          float tiltPlane = mix(6.5, 28.0, clamp((uv.y - 0.16) / 0.56, 0.0, 1.0));
          float depthDiff = abs(viewZ - tiltPlane) / max(tiltPlane, 1.0);
          float edgeTilt = smoothstep(0.22, 0.52, abs(uv.y - 0.46));

          float nearFactor = 1.0 - smoothstep(14.0, 42.0, viewZ);
          float farCap = mix(0.28, 0.72, nearFactor);
          float rawCoC = depthDiff * 0.42 + edgeTilt * 0.34 - 0.12;
          return clamp(rawCoC, 0.0, farCap);
        }

        vec3 acesFilmic(vec3 x) {
          float a = 2.51;
          float b = 0.03;
          float c = 2.43;
          float d = 0.59;
          float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Perceptual-luma FXAA + Depth-Discontinuity Silhouette AA + Pro-Mist Soft Diffusion
        // Catches dark-on-dark silhouettes (e.g., runner's dark legs on brown dirt) that linear FXAA misses.
        float perceptualLuma(vec3 rgb) {
          vec3 g = sqrt(max(rgb, vec3(0.0)));
          return dot(g, vec3(0.299, 0.587, 0.114));
        }

        vec3 sampleSoftAA(sampler2D tex, sampler2D depthTex, vec2 uv, vec2 texel, float centerDepth) {
          vec2 uvNW = clamp(uv + vec2(-1.0, -1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvNE = clamp(uv + vec2( 1.0, -1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvSW = clamp(uv + vec2(-1.0,  1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvSE = clamp(uv + vec2( 1.0,  1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvN  = clamp(uv + vec2( 0.0, -1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvS  = clamp(uv + vec2( 0.0,  1.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvW  = clamp(uv + vec2(-1.0,  0.0) * texel, vec2(0.001), vec2(0.999));
          vec2 uvE  = clamp(uv + vec2( 1.0,  0.0) * texel, vec2(0.001), vec2(0.999));

          vec3 rgbNW = texture2D(tex, uvNW).rgb;
          vec3 rgbNE = texture2D(tex, uvNE).rgb;
          vec3 rgbSW = texture2D(tex, uvSW).rgb;
          vec3 rgbSE = texture2D(tex, uvSE).rgb;
          vec3 rgbN  = texture2D(tex, uvN).rgb;
          vec3 rgbS  = texture2D(tex, uvS).rgb;
          vec3 rgbW  = texture2D(tex, uvW).rgb;
          vec3 rgbE  = texture2D(tex, uvE).rgb;
          vec3 rgbM  = texture2D(tex, uv).rgb;

          // Depth-discontinuity silhouette detector (catches every 3D geometry outline even at low color contrast)
          float dN = linearizeDepth(texture2D(depthTex, uvN).r);
          float dS = linearizeDepth(texture2D(depthTex, uvS).r);
          float dW = linearizeDepth(texture2D(depthTex, uvW).r);
          float dE = linearizeDepth(texture2D(depthTex, uvE).r);
          float maxDepthJump = max(
            max(abs(dN - centerDepth), abs(dS - centerDepth)),
            max(abs(dW - centerDepth), abs(dE - centerDepth))
          );
          float depthEdge = smoothstep(0.18, 1.4, maxDepthJump / max(centerDepth * 0.08, 0.35));

          // Perceptual sRGB-space luma FXAA
          float lumaNW = perceptualLuma(rgbNW);
          float lumaNE = perceptualLuma(rgbNE);
          float lumaSW = perceptualLuma(rgbSW);
          float lumaSE = perceptualLuma(rgbSE);
          float lumaM  = perceptualLuma(rgbM);

          float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
          float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
          float contrast = lumaMax - lumaMin;

          vec3 aaCol = rgbM;
          if (contrast >= 0.012 || depthEdge > 0.05) {
            vec2 dir;
            dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
            dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

            float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 1.0 / 128.0);
            float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
            dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * texel;

            vec3 rgbA = 0.5 * (
              texture2D(tex, clamp(uv + dir * (1.0 / 3.0 - 0.5), vec2(0.001), vec2(0.999))).rgb +
              texture2D(tex, clamp(uv + dir * (2.0 / 3.0 - 0.5), vec2(0.001), vec2(0.999))).rgb
            );
            vec3 rgbB = rgbA * 0.5 + 0.25 * (
              texture2D(tex, clamp(uv + dir * -0.5, vec2(0.001), vec2(0.999))).rgb +
              texture2D(tex, clamp(uv + dir *  0.5, vec2(0.001), vec2(0.999))).rgb
            );

            float lumaB = perceptualLuma(rgbB);
            aaCol = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
          }

          // Smooth 8-neighbor Gaussian silhouette blend + Pro-Mist optical edge softening
          vec3 gauss8 = (rgbN + rgbS + rgbW + rgbE) * 0.16 + (rgbNW + rgbNE + rgbSW + rgbSE) * 0.09;
          float lumaSoft = smoothstep(0.03, 0.24, contrast) * 0.36;
          float silhouetteSoft = max(lumaSoft, depthEdge * 0.62);
          return mix(aaCol, gauss8, silhouetteSoft);
        }

        void main() {
          float centerRawDepth = texture2D(tDepth, vUv).r;
          float centerDepth = linearizeDepth(centerRawDepth);
          float isSky = step(0.9985, centerRawDepth);
          float centerCoC = computeCoC(centerDepth, vUv) * (1.0 - isSky * 0.72);

          // 1. Fast 12-Tap Depth-Aware Tilt-Shift Bokeh (clamped far radius preserves vista detail)
          vec3 accum = sampleSoftAA(tColor, tDepth, vUv, uTexelSize, centerDepth);
          float totalWeight = 1.0;

          if (centerCoC > 0.018) {
            float maxRadius = centerCoC * 7.8;
            const float GOLDEN_ANGLE = 2.39996323;
            for (int i = 1; i <= 12; i++) {
              float fi = float(i);
              float r = sqrt(fi / 12.0) * maxRadius;
              float theta = fi * GOLDEN_ANGLE;
              vec2 offset = vec2(cos(theta), sin(theta)) * r * uTexelSize;
              vec2 sampleUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));

              float sampleDepth = linearizeDepth(texture2D(tDepth, sampleUv).r);
              float sampleCoC = computeCoC(sampleDepth, sampleUv);
              float depthWeight = (sampleDepth >= centerDepth - 0.6) ? 1.0 : clamp(sampleCoC * 2.0, 0.08, 1.0);
              accum += texture2D(tColor, sampleUv).rgb * depthWeight;
              totalWeight += depthWeight;
            }
          }
          vec3 col = accum / totalWeight;

          // 1b. Subtle Aerial Perspective Depth Haze (separates midground trees from distant ridges naturally)
          if (isSky < 0.5) {
            float aerialFactor = smoothstep(38.0, 260.0, centerDepth) * 0.26;
            float sunAlign = exp(-length(vUv - uSunScreenPos) * 2.2) * uSunVisibility;
            vec3 coolAir = vec3(0.44, 0.42, 0.45);
            vec3 warmAir = vec3(0.76, 0.55, 0.36);
            vec3 aerialCol = mix(coolAir, warmAir, clamp(0.45 + sunAlign * 0.55, 0.0, 1.0));
            col = mix(col, aerialCol, aerialFactor);
          }

          // 2. Silhouette-safe 6-Tap Optical Highlight Bloom (prevents bright sky from washing out dark foreground silhouettes)
          vec3 bloom = vec3(0.0);
          for (int i = 0; i < 6; i++) {
            float a = float(i) * 1.04719755;
            vec2 bUv = clamp(vUv + vec2(cos(a), sin(a)) * 16.0 * uTexelSize, vec2(0.001), vec2(0.999));
            vec3 bCol = texture2D(tColor, bUv).rgb;
            float bLuma = dot(bCol, vec3(0.299, 0.587, 0.114));
            bloom += bCol * smoothstep(1.25, 2.8, bLuma);
          }
          float bloomDepthMask = mix(0.28, 1.0, smoothstep(2.5, 18.0, centerDepth));
          col += min((bloom / 6.0) * 0.14 * bloomDepthMask, vec3(0.32));

          // 3. REAL Distance-Aware Depth-Occluded Tyndall Effect
          // Scattering scales with physical air depth between camera and pixel so foreground trees & runner stay crisp dark silhouettes!
          if (uSunVisibility > 0.01) {
            vec2 rayStep = (uSunScreenPos - vUv) / 12.0;
            float jitter = hash12(vUv * 512.0 + fract(uTime) * 37.0) * 0.8;
            vec2 rayUv = vUv + rayStep * jitter;
            float tyndall = 0.0;
            float decay = 1.0;

            for (int i = 0; i < 12; i++) {
              rayUv += rayStep;
              if (rayUv.x >= 0.0 && rayUv.x <= 1.0 && rayUv.y >= 0.0 && rayUv.y <= 1.0) {
                float rawD = texture2D(tDepth, rayUv).r;
                float skyOpen = step(0.9985, rawD);
                tyndall += skyOpen * decay * 0.085;
              }
              decay *= 0.88;
            }

            float airDepth = smoothstep(4.0, 36.0, centerDepth);
            float skyDamp = mix(airDepth, 0.06, isSky);
            float sunDist = length(vUv - uSunScreenPos);
            float radialFalloff = exp(-sunDist * 2.1);
            float dustShimmer = 0.82 + 0.18 * sin(vUv.x * 16.0 + vUv.y * 9.0 + uTime * 0.9);
            vec3 tyndallCol = vec3(1.0, 0.78, 0.46) * tyndall * radialFalloff * dustShimmer * uSunVisibility * skyDamp;
            col += min(tyndallCol * 0.58, vec3(0.38));
          }

          // 4. ACES Filmic tone mapping (slightly calmer sky exposure so blue sky & clouds stay rich)
          float exposure = mix(1.04, 0.88, isSky);
          col = acesFilmic(col * exposure);
          col = pow(col, vec3(1.0 / 2.2));

          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(luma), col, 0.90);
          col = smoothstep(0.005, 0.995, col);

          // Soft photographic vignette
          vec2 d = vUv - vec2(0.5);
          float vig = 1.0 - dot(d, d) * 0.66;
          col *= clamp(vig, 0.72, 1.0);

          // Light animated silver-halide film grain
          float grain = (hash12(vUv * 950.0 + fract(uTime * 17.3) * 100.0) - 0.5) * 0.024;
          col += grain * (1.12 - luma * 0.48);

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.postScene.add(quad);
  }

  setSize(width, height) {
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    this.rt.setSize(w, h);
    this.material.uniforms.uTexelSize.value.set(1 / w, 1 / h);
  }

  render(scene, camera, elapsed, sunDir) {
    this.material.uniforms.uCameraNear.value = camera.near;
    this.material.uniforms.uCameraFar.value = camera.far;
    this.material.uniforms.uTime.value = elapsed;

    if (sunDir) {
      camera.getWorldDirection(this._camFwd);
      const vis = THREE.MathUtils.smoothstep(this._camFwd.dot(sunDir), -0.1, 0.55);
      this.material.uniforms.uSunVisibility.value = vis;

      this._sunWorld.copy(camera.position).addScaledVector(sunDir, 500);
      if (camera.parent) {
        camera.getWorldPosition(this._sunWorld).addScaledVector(sunDir, 500);
      }
      this._sunWorld.project(camera);
      this.material.uniforms.uSunScreenPos.value.set(
        this._sunWorld.x * 0.5 + 0.5,
        this._sunWorld.y * 0.5 + 0.5
      );
    }

    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
