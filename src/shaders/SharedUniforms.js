import * as THREE from 'three';

export const sharedUniforms = {
  uTime: { value: 0 },
  uWindTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.06, 0.22, -0.974).normalize() },
  uSunColor: { value: new THREE.Color('#ffdfa0') },
  uHazeColor: { value: new THREE.Color('#e8a05c') },
  uHazeDensity: { value: 0.0115 },
  uWindDir: { value: new THREE.Vector2(0.84, 0.54) },
  uWindStrength: { value: 1.0 },
  uBiomeWeights: { value: new THREE.Vector3(1, 0, 0) }, // Legacy 3-channel shader uniform (Forest, Ridge, Creek)
  uMeadowWeight: { value: 0.0 },                        // Smooth weight for bright open Sunlit Meadow
  uIsXR: { value: 0.0 },                                // 1.0 when WebXR stereo rendering is active
  uPlayerPos: { value: new THREE.Vector3() },
};

/**
 * Advances global time, wind, player position, and golden-hour/sunlit-meadow atmospheric density
 * across all 6 biomes.
 */
export function updateSharedUniforms(dt, elapsed, playerPos, biomeWeights) {
  sharedUniforms.uTime.value = elapsed;

  if (playerPos) {
    sharedUniforms.uPlayerPos.value.copy(playerPos);
  }
  if (biomeWeights) {
    sharedUniforms.uBiomeWeights.value.set(
      biomeWeights.x || 0,
      biomeWeights.y || 0,
      biomeWeights.z || 0
    );
  }

  const wForest = biomeWeights ? biomeWeights.x || 0 : 1;
  const wRidge = biomeWeights ? biomeWeights.y || 0 : 0;
  const wCreek = biomeWeights ? biomeWeights.z || 0 : 0;
  const wBarrens = biomeWeights ? biomeWeights.barrens || 0 : 0;
  const wGorge = biomeWeights ? biomeWeights.gorge || 0 : 0;
  const wMeadow = biomeWeights ? biomeWeights.meadow || 0 : 0;

  sharedUniforms.uMeadowWeight.value = THREE.MathUtils.lerp(
    sharedUniforms.uMeadowWeight.value,
    wMeadow,
    Math.min(1, dt * 1.8)
  );

  // Sheltered in Spruce Forest, pleasant breeze in Sunlit Meadow, brisk in Ridge/Barrens/Gorge
  const targetWind =
    wForest * 0.65 +
    wRidge * 1.32 +
    wCreek * 0.85 +
    wBarrens * 1.48 +
    wGorge * 1.62 +
    wMeadow * 1.18;
  const gust = 1.0 + 0.14 * Math.sin(elapsed * 0.45) + 0.08 * Math.sin(elapsed * 1.15);
  sharedUniforms.uWindStrength.value = THREE.MathUtils.lerp(
    sharedUniforms.uWindStrength.value,
    targetWind * gust,
    Math.min(1, dt * 2.2)
  );
  sharedUniforms.uWindTime.value += dt * (0.65 + sharedUniforms.uWindStrength.value * 0.4);

  // Atmospheric haze: airy and crystal-open in Sunlit Meadow, richer mist in forest/creek/gorge
  const targetHaze =
    wForest * 0.0115 +
    wRidge * 0.0092 +
    wCreek * 0.0125 +
    wBarrens * 0.0084 +
    wGorge * 0.0118 +
    wMeadow * 0.0062;
  sharedUniforms.uHazeDensity.value = THREE.MathUtils.lerp(
    sharedUniforms.uHazeDensity.value,
    targetHaze,
    Math.min(1, dt * 1.8)
  );
}
