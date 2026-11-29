import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';
import { createPBRTextureSet } from './PBRTextureFactory.js';

function injectFoliageBacklightAndWind(material, { windAmp = 0.08, sssStrength = 0.75, tipPivot = true }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedUniforms.uWindTime;
    shader.uniforms.uWindDir = sharedUniforms.uWindDir;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;

    shader.vertexShader =
      `
      uniform float uWindTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      varying vec3 vCustomWorldPos;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 cwp = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        float phase = cwp.x * 0.35 + cwp.z * 0.29 + uWindTime * 2.2;
        float sway = (sin(phase) + 0.4 * sin(phase * 2.1 + cwp.y)) * ${windAmp.toFixed(3)} * uWindStrength;
        float wFactor = ${tipPivot ? 'clamp(uv.y, 0.0, 1.0)' : 'clamp(position.y * 0.14, 0.0, 1.4)'};
        transformed.x += uWindDir.x * sway * wFactor;
        transformed.z += uWindDir.y * sway * wFactor;
        vCustomWorldPos = cwp.xyz;
        `
      );

    shader.fragmentShader =
      `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vCustomWorldPos;
      ` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 viewDirW = normalize(cameraPosition - vCustomWorldPos);
        float sss = pow(max(0.0, dot(viewDirW, -normalize(uSunDir))), 4.0);
        vec3 sssGlow = min(uSunColor * gl_FragColor.rgb * sss * ${sssStrength.toFixed(2)}, vec3(0.38));
        gl_FragColor.rgb += sssGlow;
        #include <dithering_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => `foliage_${windAmp}_${sssStrength}_${tipPivot}`;
}

/**
 * Gritty, matte, natural PBR materials with crisp trail-vs-moss ground separation
 * and world-space macro albedo variation to break UV tiling repetition.
 */
export function createPBRMaterials(envMap) {
  const tex = createPBRTextureSet();

  const terrain = new THREE.MeshStandardMaterial({
    map: tex.dirtTrail.map,
    normalMap: tex.dirtTrail.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: tex.dirtTrail.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
    envMap,
    envMapIntensity: 0.36,
  });

  terrain.onBeforeCompile = (shader) => {
    shader.uniforms.uMossMap = { value: tex.mossFloor.map };
    shader.uniforms.uMeadowWeight = sharedUniforms.uMeadowWeight;

    shader.vertexShader =
      `
      varying vec3 vMacroWorldPos;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vMacroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

    shader.fragmentShader =
      `
      uniform sampler2D uMossMap;
      uniform float uMeadowWeight;
      varying vec3 vMacroWorldPos;

      float macroHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float macroNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(macroHash(i), macroHash(i + vec2(1.0, 0.0)), f.x),
          mix(macroHash(i + vec2(0.0, 1.0)), macroHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #ifdef USE_COLOR
          vec3 mossLinear = pow(texture2D(uMossMap, vMapUv).rgb, vec3(2.2));
          float mossBlend = clamp(vColor.g, 0.0, 1.0);
          float trailMask = 1.0 - mossBlend;

          // Longitudinal worn runner tracks / vertical path decals along the dirt trail
          float wander = sin(vMapUv.y * 0.42) * 0.045;
          float latU = vMapUv.x + wander;
          float trackL = smoothstep(0.14, 0.02, abs(latU + 0.21));
          float trackR = smoothstep(0.14, 0.02, abs(latU - 0.21));
          float wornTracks = clamp(trackL + trackR, 0.0, 1.0) * trailMask;

          // Subtle staggered footstep compression impressions along each longitudinal track
          float stepPulseL = smoothstep(0.55, 0.95, sin(vMapUv.y * 9.5)) * trackL;
          float stepPulseR = smoothstep(0.55, 0.95, sin(vMapUv.y * 9.5 + 3.14159)) * trackR;
          float footprints = clamp(stepPulseL + stepPulseR, 0.0, 1.0) * trailMask;

          // Subtle grassy/pine-needle spine down the exact middle between the two tracks
          float centerSpine = smoothstep(0.11, 0.0, abs(latU)) * trailMask * 0.28;

          vec3 wornTrail = diffuseColor.rgb * mix(1.06, 0.88, mossBlend);
          // Dusty worn longitudinal track lines + darker packed step prints
          wornTrail = mix(wornTrail, wornTrail * vec3(1.26, 1.20, 1.12), wornTracks * 0.58);
          wornTrail *= (1.0 - footprints * 0.16);
          wornTrail = mix(wornTrail, mossLinear * 0.85, centerSpine);

          // Shift dark forest moss to lush sunlit alpine meadow green in Sunlit Meadow
          vec3 freshMeadowGreen = mossLinear * vec3(1.18, 1.48, 0.92) + vec3(0.05, 0.11, 0.02);
          vec3 groundFoliageCol = mix(mossLinear, freshMeadowGreen, uMeadowWeight);
          vec3 meadowTrail = mix(wornTrail, wornTrail * vec3(1.14, 1.12, 1.04), uMeadowWeight * 0.65);
          diffuseColor.rgb = mix(meadowTrail, groundFoliageCol, mossBlend);

          // World-space macro variation (breaks UV tiling with natural soil moisture & lichen patches)
          float mLarge = macroNoise(vMacroWorldPos.xz * 0.065);
          float mMed = macroNoise(vMacroWorldPos.xz * 0.21 + vec2(17.3, -9.1));
          float macroShade = mix(0.82, 1.16, mLarge * 0.65 + mMed * 0.35);
          vec3 macroTint = mix(vec3(0.92, 0.96, 0.88), vec3(1.08, 1.00, 0.90), mLarge);
          diffuseColor.rgb *= macroShade * macroTint;

          // Dark moisture crease along carved trail verge & rocky creek banks
          diffuseColor.rgb *= (1.0 - clamp(vColor.b * 0.42, 0.0, 0.45));
        #endif
        `
      );
  };
  terrain.customProgramCacheKey = () => 'pbr_terrain_trail_macro_v6';

  const bark = new THREE.MeshStandardMaterial({
    map: tex.coniferBark.map,
    normalMap: tex.coniferBark.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 0.95,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.34,
  });

  const spruceFoliage = new THREE.MeshStandardMaterial({
    map: tex.spruceBranch.map,
    alphaMap: tex.spruceBranch.alphaMap,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.35,
  });
  injectFoliageBacklightAndWind(spruceFoliage, { windAmp: 0.055, sssStrength: 0.85, tipPivot: false });

  const woodlandBush = new THREE.MeshStandardMaterial({
    map: tex.woodlandBush.map,
    alphaMap: tex.woodlandBush.alphaMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.36,
  });
  injectFoliageBacklightAndWind(woodlandBush, { windAmp: 0.07, sssStrength: 1.25, tipPivot: true });

  const fern = new THREE.MeshStandardMaterial({
    map: tex.fernFrond.map,
    alphaMap: tex.fernFrond.alphaMap,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.36,
  });
  injectFoliageBacklightAndWind(fern, { windAmp: 0.09, sssStrength: 1.05, tipPivot: true });

  const wildGrass = new THREE.MeshStandardMaterial({
    map: tex.wildGrass.map,
    alphaMap: tex.wildGrass.alphaMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.38,
  });
  injectFoliageBacklightAndWind(wildGrass, { windAmp: 0.14, sssStrength: 1.45, tipPivot: true });

  const wildflowers = new THREE.MeshStandardMaterial({
    map: tex.wildflowerCluster.map,
    alphaMap: tex.wildflowerCluster.alphaMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.42,
  });
  injectFoliageBacklightAndWind(wildflowers, { windAmp: 0.11, sssStrength: 0.95, tipPivot: true });

  const rock = new THREE.MeshStandardMaterial({
    map: tex.mossyRock.map,
    normalMap: tex.mossyRock.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.94,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.34,
  });

  // World-space top-moss & mineral strata variation on rocks (breaks tiling on mega outcrops)
  rock.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `
      varying vec3 vRockWorldPos;
      varying vec3 vRockWorldNormal;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 rwp = modelMatrix * vec4(transformed, 1.0);
        mat3 rnMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          rwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          rnMat = mat3(modelMatrix) * mat3(instanceMatrix);
        #endif
        vRockWorldPos = rwp.xyz;
        vRockWorldNormal = normalize(rnMat * objectNormal);
        `
      );

    shader.fragmentShader =
      `
      varying vec3 vRockWorldPos;
      varying vec3 vRockWorldNormal;
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // Subtle geological horizontal strata bands + upward-facing moss/lichen patina
        float strata = sin(vRockWorldPos.y * 5.2 + vRockWorldPos.x * 0.7) * 0.5 + 0.5;
        diffuseColor.rgb *= mix(0.86, 1.12, strata);
        float upMoss = smoothstep(0.42, 0.85, vRockWorldNormal.y);
        vec3 mossPatina = vec3(0.24, 0.30, 0.17);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossPatina, upMoss * 0.48);
        `
      );
  };
  rock.customProgramCacheKey = () => 'pbr_rock_strata_moss_v2';

  const woodBridge = new THREE.MeshStandardMaterial({
    map: tex.coniferBark.map,
    normalMap: tex.coniferBark.normalMap,
    color: new THREE.Color('#755c46'),
    roughness: 0.94,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.32,
  });

  const water = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1e2726'),
    roughness: 0.28,
    metalness: 0.05,
    transparent: true,
    opacity: 0.86,
    envMap,
    envMapIntensity: 0.75,
  });

  return {
    terrain,
    bark,
    spruceFoliage,
    woodlandBush,
    fern,
    wildGrass,
    wildflowers,
    rock,
    woodBridge,
    water,
  };
}
