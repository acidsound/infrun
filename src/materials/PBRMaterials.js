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
      varying float vGroundAo;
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
        // Soft root-to-tip grounding AO so foliage blends naturally into soil instead of looking stuck on top
        vGroundAo = ${tipPivot ? 'mix(0.68, 1.06, smoothstep(0.0, 0.45, uv.y))' : '1.0'};
        `
      );

    shader.fragmentShader =
      `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vCustomWorldPos;
      varying float vGroundAo;
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        diffuseColor.rgb *= vGroundAo;
        `
      ).replace(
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
  material.customProgramCacheKey = () => `foliage_ao_${windAmp}_${sssStrength}_${tipPivot}`;
}

/**
 * Gritty, matte, natural PBR materials with organic meandering trail edges,
 * tactile pebble/soil/footprint path detail, and world-space macro variation.
 */
export function createPBRMaterials(envMap) {
  const tex = createPBRTextureSet();

  const terrain = new THREE.MeshStandardMaterial({
    map: tex.dirtTrail.map,
    normalMap: tex.dirtTrail.normalMap,
    normalScale: new THREE.Vector2(2.15, 2.15),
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
      varying vec3 vMacroWorldNormal;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vMacroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMacroWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    shader.fragmentShader =
      `
      uniform sampler2D uMossMap;
      uniform float uMeadowWeight;
      varying vec3 vMacroWorldPos;
      varying vec3 vMacroWorldNormal;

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

          // Crisp yet organic dirt-to-grass boundary so the narrow trail reads clearly 100m+ ahead
          float edgeNoise = (macroNoise(vMacroWorldPos.xz * 0.55) - 0.5) * 0.18
                          + (macroNoise(vMacroWorldPos.xz * 1.85 + vec2(7.1, -3.4)) - 0.5) * 0.09;
          float mossBlend = smoothstep(0.24, 0.72, clamp(vColor.g + edgeNoise, 0.0, 1.0));
          float trailMask = 1.0 - mossBlend;

          // Longitudinal worn runner tracks + tactile gravel pebbles & soil patches along the path
          float wander = sin(vMapUv.y * 0.42) * 0.045;
          float latU = vMapUv.x + wander;
          float trackL = smoothstep(0.16, 0.02, abs(latU + 0.20));
          float trackR = smoothstep(0.16, 0.02, abs(latU - 0.20));
          float wornTracks = clamp(trackL + trackR, 0.0, 1.0) * trailMask;

          float stepPulseL = smoothstep(0.55, 0.95, sin(vMapUv.y * 9.5)) * trackL;
          float stepPulseR = smoothstep(0.55, 0.95, sin(vMapUv.y * 9.5 + 3.14159)) * trackR;
          float footprints = clamp(stepPulseL + stepPulseR, 0.0, 1.0) * trailMask;

          // Micro gravel & clay-patch variation directly on the dirt path for realistic ground detail
          float pebbleGrain = macroNoise(vMacroWorldPos.xz * 6.8);
          float pebbleSpeck = smoothstep(0.76, 0.92, pebbleGrain) * trailMask;
          float clayPatch = macroNoise(vMacroWorldPos.xz * 0.72 + vec2(3.1, 8.7)) * trailMask;

          // Soft grassy/pine-needle spine down the exact middle between the two worn tracks
          float centerSpine = smoothstep(0.13, 0.0, abs(latU)) * trailMask * (0.26 + 0.18 * macroNoise(vMacroWorldPos.xz * 0.9));

          vec3 wornTrail = diffuseColor.rgb * mix(1.06, 0.88, mossBlend);
          wornTrail = mix(wornTrail, wornTrail * vec3(1.24, 1.18, 1.08), wornTracks * 0.52);
          wornTrail = mix(wornTrail, wornTrail * vec3(0.84, 0.80, 0.76), clayPatch * 0.28);
          wornTrail = mix(wornTrail, wornTrail * vec3(1.32, 1.28, 1.22), pebbleSpeck * 0.45);
          wornTrail *= (1.0 - footprints * 0.14);

          // Strong Value Contrast (Happy Run style): bright warm sandy-ochre footpath vs deeper golden-olive forest floor
          vec3 goldenForestFloor = mossLinear * vec3(0.92, 0.82, 0.56);
          vec3 freshMeadowGreen = mossLinear * vec3(1.35, 1.72, 0.86) + vec3(0.08, 0.16, 0.025);
          vec3 groundFoliageCol = mix(goldenForestFloor, freshMeadowGreen, uMeadowWeight);

          vec3 brightSandTrail = wornTrail * vec3(1.48, 1.32, 1.04) + vec3(0.055, 0.038, 0.016);
          brightSandTrail = mix(brightSandTrail, groundFoliageCol * 0.92, centerSpine * 0.45);
          diffuseColor.rgb = mix(brightSandTrail, groundFoliageCol, mossBlend);

          // World-space macro variation (breaks UV tiling with natural soil moisture & sunlit patches)
          float mLarge = macroNoise(vMacroWorldPos.xz * 0.065);
          float mMed = macroNoise(vMacroWorldPos.xz * 0.21 + vec2(17.3, -9.1));
          float macroShade = mix(0.84, 1.16, mLarge * 0.65 + mMed * 0.35);
          vec3 macroTint = mix(vec3(0.92, 0.97, 0.88), vec3(1.08, 1.01, 0.90), mLarge);
          diffuseColor.rgb *= macroShade * macroTint;

          // Steep-slope triplanar cliff-rock strata shading:
          // prevents steep Cliffside Gorge & Ridge walls from looking like stretched smooth brown dirt
          float slopeSteep = smoothstep(0.84, 0.48, abs(vMacroWorldNormal.y));
          if (slopeSteep > 0.01) {
            float strataY = macroNoise(vec2(vMacroWorldPos.y * 0.85, (vMacroWorldPos.x + vMacroWorldPos.z) * 0.14));
            float crack = macroNoise(vec2(vMacroWorldPos.y * 2.4, (vMacroWorldPos.x - vMacroWorldPos.z) * 0.55));
            float crag = smoothstep(0.25, 0.78, strataY * 0.65 + crack * 0.35);
            vec3 darkCliff = vec3(0.11, 0.10, 0.095);
            vec3 lightCliff = vec3(0.30, 0.25, 0.21);
            vec3 cliffCol = mix(darkCliff, lightCliff, crag);
            diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, slopeSteep * 0.92);
          }

          // Dark moisture crease along carved trail verge & rocky creek banks (softened in dry sunlit meadow)
          float creaseWeight = mix(0.36, 0.14, uMeadowWeight);
          diffuseColor.rgb *= (1.0 - clamp(vColor.b * creaseWeight, 0.0, 0.42));
        #endif
        `
      ).replace(
        '#include <normal_fragment_maps>',
        `
        #include <normal_fragment_maps>
        #ifdef USE_COLOR
          // Tactile 3D wheel/runner rut & gravel normal relief along the dirt path
          float pathReliefMask = clamp(1.0 - vColor.g, 0.0, 1.0);
          if (pathReliefMask > 0.02) {
            float rutWander = sin(vMapUv.y * 0.42) * 0.045;
            float rU = vMapUv.x + rutWander;
            // Derivative of twin sunken ruts creates realistic concave side-wall lighting in golden-hour sun
            float rutSlopeL = -(rU + 0.20) * exp(-pow((rU + 0.20) * 7.5, 2.0));
            float rutSlopeR = -(rU - 0.20) * exp(-pow((rU - 0.20) * 7.5, 2.0));
            float rutGradX = (rutSlopeL + rutSlopeR) * 1.35;
            // World-space bumpy pebble/clod micro-slope
            float gA = macroNoise(vMacroWorldPos.xz * 4.8);
            float gX = macroNoise(vMacroWorldPos.xz * 4.8 + vec2(0.08, 0.0)) - gA;
            float gZ = macroNoise(vMacroWorldPos.xz * 4.8 + vec2(0.0, 0.08)) - gA;
            normal = normalize(normal + vec3(rutGradX + gX * 2.4, 0.0, gZ * 2.4) * pathReliefMask * 0.42);
          }
        #endif
        `
      );
  };
  terrain.customProgramCacheKey = () => 'pbr_terrain_rut_normal_v10';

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
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.38,
  });
  injectFoliageBacklightAndWind(wildGrass, { windAmp: 0.13, sssStrength: 1.40, tipPivot: true });

  // Pure 3D tapered grass-blade material (no alpha cards, no foxtail plumes, zero alpha overdraw)
  const grassBlade = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.36,
  });
  injectFoliageBacklightAndWind(grassBlade, { windAmp: 0.15, sssStrength: 1.15, tipPivot: true });

  const wildflowers = new THREE.MeshStandardMaterial({
    map: tex.wildflowerCluster.map,
    alphaMap: tex.wildflowerCluster.alphaMap,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.42,
  });
  injectFoliageBacklightAndWind(wildflowers, { windAmp: 0.10, sssStrength: 0.95, tipPivot: true });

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
    color: new THREE.Color('#3a5c6b'),
    roughness: 0.14,
    metalness: 0.15,
    transparent: true,
    opacity: 0.84,
    envMap,
    envMapIntensity: 1.55,
  });

  return {
    terrain,
    bark,
    spruceFoliage,
    woodlandBush,
    fern,
    wildGrass,
    grassBlade,
    wildflowers,
    rock,
    woodBridge,
    water,
  };
}
