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
  uBiomeWeights: { value: new THREE.Vector3(1, 0, 0) }, // Spruce Forest, Sunset Ridge, Moss Creek
  uPlayerPos: { value: new THREE.Vector3() },
};

/**
 * Advances global time, wind, player position, and golden-hour atmospheric density.
 * @param {number} dt
 * @param {number} elapsed
 * @param {THREE.Vector3} playerPos
 * @param {THREE.Vector3} biomeWeights - (Spruce Forest, Sunset Ridge, Moss Creek)
 */
export function updateSharedUniforms(dt, elapsed, playerPos, biomeWeights) {
  sharedUniforms.uTime.value = elapsed;

  if (playerPos) {
    sharedUniforms.uPlayerPos.value.copy(playerPos);
  }
  if (biomeWeights) {
    sharedUniforms.uBiomeWeights.value.copy(biomeWeights);
  }

  const w = sharedUniforms.uBiomeWeights.value;
  // Wind is sheltered inside Spruce Forest, brisk on open Sunset Ridge
  const targetWind = w.x * 0.65 + w.y * 1.32 + w.z * 0.85;
  const gust = 1.0 + 0.14 * Math.sin(elapsed * 0.45) + 0.08 * Math.sin(elapsed * 1.15);
  sharedUniforms.uWindStrength.value = THREE.MathUtils.lerp(
    sharedUniforms.uWindStrength.value,
    targetWind * gust,
    Math.min(1, dt * 2.2)
  );
  sharedUniforms.uWindTime.value += dt * (0.65 + sharedUniforms.uWindStrength.value * 0.4);

  // Golden-hour aerial mist density
  const targetHaze = w.x * 0.0115 + w.y * 0.0092 + w.z * 0.0125;
  sharedUniforms.uHazeDensity.value = THREE.MathUtils.lerp(
    sharedUniforms.uHazeDensity.value,
    targetHaze,
    Math.min(1, dt * 1.8)
  );
}
