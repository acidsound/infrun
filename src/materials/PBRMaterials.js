import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';
import { RiverReflection } from './RiverReflection.js';
import { createRiverSurface } from './RiverSurface.js';
import { installTrailSurface } from './TrailSurface.js';
import { createPBRTextureSet } from './PBRTextureFactory.js';

function injectFoliageBacklightAndWind(material, { windAmp = 0.08, sssStrength = 0.75, tipPivot = true, brush = false }, quality) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedUniforms.uWindTime;
    shader.uniforms.uWindDir = sharedUniforms.uWindDir;
    shader.uniforms.uPlayerPos = sharedUniforms.uPlayerPos;
    shader.uniforms.uSurfaceRank = quality;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;

    shader.vertexShader =
      `
      uniform float uWindTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform float uSurfaceRank;
      uniform vec3 uPlayerPos;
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
        vec2 offset = uWindDir * sway * wFactor;
        ${brush ? `
          // Bend outward in world space. Undo instance rotation / scale before
          // adding a local displacement: randomized clumps must all move AWAY.
          vec2 away = cwp.xz - uPlayerPos.xz;
          float d = length(away);
          if (uSurfaceRank >= 1. && d < .85) {
            offset += (away/max(d,.08)) * (1.-smoothstep(.12,.85,d))
                    * .18 * wFactor * (1.-smoothstep(.8,1.8,abs(cwp.y-uPlayerPos.y)));
          }
        ` : ''}
        mat3 basis = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          basis = basis * mat3(instanceMatrix);
        #endif
        vec3 offW = vec3(offset.x,0.,offset.y);
        // Columns are orthogonal for the project's rotated, nonuniform TRS instances.
        transformed += vec3(dot(basis[0],offW)/max(dot(basis[0],basis[0]),1e-6),
                            dot(basis[1],offW)/max(dot(basis[1],basis[1]),1e-6),
                            dot(basis[2],offW)/max(dot(basis[2],basis[2]),1e-6));
        vCustomWorldPos = cwp.xyz;
        // Soft root-to-tip grounding AO so foliage blends naturally into soil instead of looking stuck on top
        vGroundAo = ${tipPivot ? 'mix(0.79, 1.0, smoothstep(0.0, 0.45, uv.y))' : '1.0'};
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
        diffuseColor.rgb *= vGroundAo * vec3(1.05, 1.12, 1.03);
        `
      ).replace(
        '#include <opaque_fragment>',
        `
        vec3 viewDirW = normalize(cameraPosition - vCustomWorldPos);
        float sss = pow(max(0.0, dot(viewDirW, -normalize(uSunDir))), 4.0);
        // Thin-leaf backlighting is added to linear radiance, before tone mapping.
        outgoingLight += uSunColor * diffuseColor.rgb * sss * ${sssStrength.toFixed(2)} * 0.64;
        #include <opaque_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => `foliage_ao_${windAmp}_${sssStrength}_${tipPivot}_${brush}`;
}

/**
 * Gritty, matte, natural PBR materials with organic meandering trail edges,
 * tactile pebble/soil/footprint path detail, and world-space macro variation.
 */
export function createPBRMaterials(envMap, renderer = null) {
  const tex = createPBRTextureSet();

  const terrain = new THREE.MeshStandardMaterial({
    map: tex.dirtTrail.map,
    // Packed tangent XY / roughness / height. TrailSurface decodes these
    // registered channels rather than using the stock roughness/normal chunks.
    normalMap: tex.dirtTrail.surfaceMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
    envMap,
    envMapIntensity: 0.36,
  });

  const quality = { value: 1 };
  installTrailSurface(terrain, tex, quality);

  const bark = new THREE.MeshStandardMaterial({
    map: tex.coniferBark.map,
    normalMap: tex.coniferBark.normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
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
  injectFoliageBacklightAndWind(spruceFoliage, { windAmp: 0.055, sssStrength: 0.85, tipPivot: false }, quality);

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
  injectFoliageBacklightAndWind(woodlandBush, { windAmp: 0.07, sssStrength: 1.25, tipPivot: true, brush: true }, quality);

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
  injectFoliageBacklightAndWind(fern, { windAmp: 0.09, sssStrength: 1.05, tipPivot: true, brush: true }, quality);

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
  injectFoliageBacklightAndWind(wildGrass, { windAmp: 0.13, sssStrength: 1.40, tipPivot: true, brush: true }, quality);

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
  injectFoliageBacklightAndWind(grassBlade, { windAmp: 0.15, sssStrength: 1.15, tipPivot: true, brush: true }, quality);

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
  injectFoliageBacklightAndWind(wildflowers, { windAmp: 0.10, sssStrength: 0.95, tipPivot: true, brush: true }, quality);

  const rock = new THREE.MeshPhysicalMaterial({
    clearcoat: 0, clearcoatRoughness: .31,
    map: tex.mossyRock.map,
    normalMap: tex.mossyRock.normalMap,
    normalScale: new THREE.Vector2(0.90, 0.90),
    roughness: 0.94,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.34,
  });

  // World-space top-moss & mineral strata variation on rocks (breaks tiling on mega outcrops)
  rock.onBeforeCompile = (shader) => {
    shader.uniforms.uBiomeWeights = sharedUniforms.uBiomeWeights;
    shader.vertexShader =
      `
      varying vec3 vRockWorldPos;
      varying vec3 vRockWorldNormal;
      varying float vStoneHeight;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 rwp = modelMatrix * vec4(transformed, 1.0);

        #ifdef USE_INSTANCING
          rwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);

        #endif
        vRockWorldPos = rwp.xyz;
        vStoneHeight = position.y;
        vRockWorldNormal = inverseTransformDirection(transformedNormal,viewMatrix);
        `
      );

    shader.fragmentShader =
      `
      uniform vec3 uBiomeWeights;
      varying vec3 vRockWorldPos;
      varying vec3 vRockWorldNormal;
      varying float vStoneHeight;
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // Subtle geological horizontal strata bands + upward-facing moss/lichen patina
        float strata = sin(vRockWorldPos.y * 5.2 + vRockWorldPos.x * 0.7) * 0.5 + 0.5;
        diffuseColor.rgb *= mix(0.86, 1.12, strata);
        float upMoss = smoothstep(0.42, 0.85, vRockWorldNormal.y);
        vec3 mossPatina = vec3(0.14, 0.195, 0.09);
        diffuseColor.rgb = diffuseColor.rgb * 1.27 + vec3(.019,.021,.020);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossPatina, upMoss * 0.48);
        // Darken wet shoreline stones in Moss Creek biome
        float wetMask = clamp(uBiomeWeights.z, 0.0, 1.0) * (1.-smoothstep(-.45,.23,vStoneHeight));
        diffuseColor.rgb *= mix(1.0, 0.68, wetMask * 0.75);
        `
      ).replace(
        '#include <roughnessmap_fragment>',
        `
        #include <roughnessmap_fragment>
        // Glossy wet shoreline rock sheen near Moss Creek water (matte everywhere else)
        float wetSheen = wetMask;
        roughnessFactor = mix(roughnessFactor, 0.33, wetSheen * 0.74);
        `
      ).replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= wetMask;
        #endif
      `);
  };
  rock.customProgramCacheKey = () => 'pbr_rock_wet_coat_v4';

  const woodBridge = new THREE.MeshStandardMaterial({
    map: tex.coniferBark.map,
    normalMap: tex.coniferBark.normalMap,
    color: new THREE.Color('#755c46'),
    roughness: 0.94,
    metalness: 0.0,
    envMap,
    envMapIntensity: 0.32,
  });

  const water = createRiverSurface(envMap, quality);
  const reflection = new RiverReflection(water);
  const cards = [spruceFoliage, woodlandBush, fern, wildGrass, wildflowers];

  return {
    updateWaterReflection(renderer,scene,camera,terrain,playerS) {
      reflection.update(renderer,scene,camera,terrain,playerS,quality.value);
      return {active:reflection.active,captures:reflection.rendered,
              width:reflection.target?.width||0,height:reflection.target?.height||0};
    },
    setQuality(profile) {
      quality.value = THREE.MathUtils.clamp(profile?.rank ?? 1, 0, 3);
      // A single-sample offscreen target must keep hard alpha tests. Do not
      // infer the XR layer's sample count from the desktop canvas attributes.
      const direct = sharedUniforms.uIsXR.value > .5;
      const msaa = renderer?.xr.isPresenting
        ? renderer.xr.getBaseLayer?.()?.antialias === true
        : renderer?.getContext().getContextAttributes()?.antialias === true;
      for (const m of cards) m.alphaToCoverage = direct && msaa;
      rock.clearcoat = quality.value >= 2 ? .35 : 0;
    },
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
