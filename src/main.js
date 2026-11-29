import * as THREE from 'three';
import { CONFIG } from './config.js';
import { sharedUniforms, updateSharedUniforms } from './shaders/SharedUniforms.js';
import { PhysicalSunsetSky } from './shaders/PhysicalSunsetSky.js';
import { createPBRMaterials } from './materials/PBRMaterials.js';
import { AtmosphereParticles } from './shaders/AtmosphereParticles.js';
import { TrailSpline } from './world/TrailSpline.js';
import { TerrainChunkManager } from './world/TerrainChunkManager.js';
import { FoliageManager } from './world/FoliageManager.js';
import { LandmarksManager } from './world/LandmarksManager.js';
import { MigratoryBirds } from './world/MigratoryBirds.js';
import { VistaRidgeLayer } from './world/VistaRidgeLayer.js';
import { MeadowWindmill } from './world/MeadowWindmill.js';
import { PacerCharacter } from './entities/PacerCharacter.js';
import { PacerAI } from './entities/PacerAI.js';
import { LocomotionController } from './xr/LocomotionController.js';
import { VRGlanceHUD } from './xr/VRGlanceHUD.js';
import { SoundscapeEngine } from './audio/SoundscapeEngine.js';
import { TiltShiftPostProcess } from './post/TiltShiftPostProcess.js';
import { ShareCardGenerator } from './ui/ShareCardGenerator.js';

const canvas = document.getElementById('app');
const hudEl = document.getElementById('hud');
const openingOverlay = document.getElementById('opening-overlay');
const btnStartPrimary = document.getElementById('btn-start-primary');
const btnStartSecondary = document.getElementById('btn-start-secondary');
const labelStartPrimary = document.getElementById('label-start-primary');
const labelStartSecondary = document.getElementById('label-start-secondary');
const toastEl = document.getElementById('toast');
const btnVR = document.getElementById('btn-vr');
const btnShare = document.getElementById('btn-share');
const btnAuto = document.getElementById('btn-auto');
const btnMotion = document.getElementById('btn-motion');
const btnLookMode = document.getElementById('btn-look-mode');
const iconLookSwipe = document.getElementById('icon-look-swipe');
const iconLookSensor = document.getElementById('icon-look-sensor');
const btnAudio = document.getElementById('btn-audio');
const iconAudioOff = document.getElementById('icon-audio-off');
const iconAudioOn = document.getElementById('icon-audio-on');
const btnBgm = document.getElementById('btn-bgm');
const btnNextTheme = document.getElementById('btn-next-theme');
const themeBadge = document.getElementById('theme-badge');
const btnMusic = document.getElementById('btn-music');
const btnMusicReset = document.getElementById('btn-music-reset');
const inputAudio = document.getElementById('input-audio');
const statsMetricsEl = document.getElementById('stats-metrics');
const zoneNameEl = document.getElementById('zone-name');

// 1. Renderer & Scene
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // Handled in TiltShiftPostProcess on desktop
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#bf8d60', 0.0085);

const cameraRig = new THREE.Group();
scene.add(cameraRig);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, CONFIG.LOCOMOTION.eyeHeight, 0);
cameraRig.add(camera);

const tiltShiftPost = new TiltShiftPostProcess(renderer, window.innerWidth, window.innerHeight);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  tiltShiftPost.setSize(window.innerWidth, window.innerHeight);
});

// 2. Physical Sky, PMREM Environment Map & Gritty Lovingly Lit Golden-Hour Lighting
const physicalSky = new PhysicalSunsetSky();
const envMap = physicalSky.bakeEnvironment(renderer);
scene.environment = envMap;
scene.add(physicalSky.mesh);

const hemiLight = new THREE.HemisphereLight('#e5c199', '#3d4530', 1.28);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#ffdfa6', 2.95);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 95;
const shadowExtent = 22;
sunLight.shadow.camera.left = -shadowExtent;
sunLight.shadow.camera.right = shadowExtent;
sunLight.shadow.camera.top = shadowExtent;
sunLight.shadow.camera.bottom = -shadowExtent;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.03;
scene.add(sunLight);
scene.add(sunLight.target);

// 3. PBR World Subsystems
const materials = createPBRMaterials(envMap);
const trailSpline = new TrailSpline();
const foliageManager = new FoliageManager(scene, trailSpline, materials);
const landmarksManager = new LandmarksManager(scene, trailSpline, materials);
const terrainManager = new TerrainChunkManager(scene, trailSpline, materials, {
  onChunkSpawn: (info) => {
    foliageManager.spawnChunk(info);
    landmarksManager.spawnChunk(info);
  },
  onChunkRecycle: (idx) => {
    foliageManager.recycleChunk(idx);
    landmarksManager.recycleChunk(idx);
  },
});

const atmosphereParticles = new AtmosphereParticles(scene);
const migratoryBirds = new MigratoryBirds(scene);
const vistaRidges = new VistaRidgeLayer(scene);
const meadowWindmill = new MeadowWindmill(scene, trailSpline, materials);
const soundscape = new SoundscapeEngine();

const pacerCharacter = new PacerCharacter(scene);
const pacerAI = new PacerAI(pacerCharacter, trailSpline, {
  onStep: (pacerPos) => {
    const st = locomotion.getState();
    soundscape.triggerPacerStep(pacerPos, st.worldPos, st.forwardXZ);
  },
  onBeckonStart: (pacerPos) => {
    const st = locomotion.getState();
    soundscape.triggerPacerBeckon(pacerPos, st.worldPos, st.forwardXZ);
  },
});

const locomotion = new LocomotionController(cameraRig, camera, trailSpline, renderer, {
  onPlayerStep: (surfaceType, speedNorm) => {
    soundscape.triggerPlayerStep(surfaceType, speedNorm);
  },
});

const vrGlanceHUD = new VRGlanceHUD(cameraRig, renderer);
const shareCard = new ShareCardGenerator();

// Start inside the trail with full terrain & forest chunks already behind the player (zero void edge!)
const START_S = 36;
trailSpline.ensureGeneratedAhead(START_S);
locomotion.warpToSplineS(START_S);
pacerAI.resetIntroAt(START_S);
terrainManager.update(START_S);
// Pre-position pacer & camera before first render so frame 0 has zero jump or void glitch
pacerAI.update(0.001, START_S, 0);
locomotion.update(0.001, pacerCharacter.group.position);

// Toast helper for brief non-intrusive status feedback
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 1900);
}

// Cinematic Opening Flow
const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
if (isCoarsePointer) {
  labelStartPrimary.textContent = 'Motion Run';
  labelStartSecondary.textContent = 'Auto Run';
}

let openingDismissed = false;
function dismissOpening() {
  if (openingDismissed) return;
  openingDismissed = true;
  locomotion.exitCinematicOpening();
  openingOverlay.classList.add('dismissed');
  hudEl.classList.remove('opening-hidden');
}

async function startFromOpening(mode) {
  soundscape.unlock();
  dismissOpening();
  // Re-trigger dramatic pacer intro pass if still near the starting line
  if (locomotion.s < START_S + 2.0) {
    pacerAI.resetIntroAt(locomotion.s);
  }
  if (mode === 'auto') {
    locomotion.disableMobileMotion();
    locomotion.autoFollow = true;
    updateMotionUI();
  } else if (mode === 'motion') {
    tryLockPortrait();
    const ok = await locomotion.enableMobileMotion();
    locomotion.autoFollow = false;
    updateMotionUI();
    if (!ok) {
      showToast('Motion permission denied');
    } else if (!soundscape.isEnabled() && !userMutedAudio) {
      soundscape.setEnabled(true, 1.1).then(updateAudioButtonUI).catch(() => {});
    }
  } else if (mode === 'free') {
    if (!soundscape.isEnabled() && !userMutedAudio) {
      soundscape.setEnabled(true, 1.1).then(updateAudioButtonUI).catch(() => {});
    }
  }
}

btnStartPrimary.addEventListener('click', () => {
  startFromOpening(isCoarsePointer ? 'motion' : 'auto');
});

btnStartSecondary.addEventListener('click', () => {
  startFromOpening(isCoarsePointer ? 'auto' : 'free');
});

// Prevent touch on opening overlay buttons from dragging canvas
document.querySelectorAll('#opening-overlay button').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
});

// Auto-dismiss opening if user begins controlling via keyboard
window.addEventListener('keydown', (e) => {
  if (!openingDismissed && ['KeyW', 'ArrowUp', 'KeyR', 'Space'].includes(e.code)) {
    dismissOpening();
  }
});

// 4. WebXR Session Management
let currentXRSession = null;

async function initWebXRButton() {
  if (!navigator.xr) {
    btnVR.title = 'VR Unavailable';
    btnVR.disabled = true;
    return;
  }
  try {
    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    if (supported) {
      btnVR.title = 'Enter VR';
      btnVR.disabled = false;
    } else {
      btnVR.title = 'VR Unsupported';
      btnVR.disabled = true;
    }
  } catch {
    btnVR.title = 'VR Unavailable';
    btnVR.disabled = true;
  }
}

btnVR.addEventListener('click', async () => {
  if (currentXRSession) {
    await currentXRSession.end();
    return;
  }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    currentXRSession = session;
    btnVR.title = 'Exit VR';
    btnVR.classList.add('active');
    session.addEventListener('end', () => {
      currentXRSession = null;
      btnVR.title = 'Enter VR';
      btnVR.classList.remove('active');
    });
    await renderer.xr.setSession(session);
    dismissOpening();
  } catch (err) {
    console.warn('WebXR session failed:', err);
  }
});

initWebXRButton();

// Prevent mobile touch on HUD buttons from triggering canvas drag
document.querySelectorAll('#hud button').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
});

// 5. Audio & Custom File Controls
let userMutedAudio = false;
let autoAudioPending = false;

function updateAudioButtonUI() {
  const on = soundscape.isEnabled();
  btnAudio.title = on ? 'Sound: On' : 'Sound: Off';
  btnAudio.classList.toggle('active', on);
  iconAudioOff.classList.toggle('hidden', on);
  iconAudioOn.classList.toggle('hidden', !on);
}

// Unlock AudioContext silently on the first user gesture for smooth auto-start
const primeAudioOnce = () => soundscape.unlock();
window.addEventListener('pointerdown', primeAudioOnce, { once: true, passive: true });
window.addEventListener('touchstart', primeAudioOnce, { once: true, passive: true });
window.addEventListener('keydown', primeAudioOnce, { once: true });

btnAudio.addEventListener('click', async () => {
  await soundscape.toggle();
  userMutedAudio = !soundscape.isEnabled();
  updateAudioButtonUI();
});

btnBgm.addEventListener('click', () => {
  const on = soundscape.toggleMusic();
  btnBgm.title = on ? 'Music: On' : 'Music: Off';
  btnBgm.classList.toggle('active', on);
});

btnNextTheme.addEventListener('click', () => {
  soundscape.nextTheme();
});

window.addEventListener('keydown', (e) => {
  if ((e.code === 'KeyN' || e.key === 'n' || e.key === 'N') && !e.repeat) {
    soundscape.nextTheme();
  }
});

btnAuto.addEventListener('click', () => {
  soundscape.unlock();
  locomotion.autoFollow = !locomotion.autoFollow;
  if (locomotion.autoFollow) {
    locomotion.disableMobileMotion();
    updateMotionUI();
  }
});

function updateMotionUI() {
  const active = locomotion.mobileMotionEnabled;
  btnMotion.classList.toggle('active', active);
  btnMotion.title = active ? 'Motion Run: On' : 'Motion Run: Off';
}

function updateLookModeUI() {
  const isSensor = locomotion.lookMode === 'sensor';
  btnLookMode.classList.toggle('active', isSensor);
  btnLookMode.title = isSensor ? 'Look: Sensor' : 'Look: Swipe';
  iconLookSwipe.classList.toggle('hidden', isSensor);
  iconLookSensor.classList.toggle('hidden', !isSensor);
}

function tryLockPortrait() {
  if (window.matchMedia?.('(pointer: coarse)').matches && screen.orientation?.lock) {
    screen.orientation.lock('portrait').catch(() => {});
  }
}

btnMotion.addEventListener('click', async () => {
  soundscape.unlock();
  tryLockPortrait();
  const enabled = await locomotion.toggleMobileMotion();
  if (enabled) {
    locomotion.autoFollow = false;
  }
  updateMotionUI();
});

btnLookMode.addEventListener('click', async () => {
  tryLockPortrait();
  await locomotion.toggleLookMode();
  updateLookModeUI();
});

// Auto-enable accelerometer running on non-iOS mobile touch devices on load
if (
  window.matchMedia?.('(pointer: coarse)').matches &&
  typeof window.DeviceMotionEvent !== 'undefined' &&
  typeof window.DeviceMotionEvent.requestPermission !== 'function'
) {
  locomotion.enableMobileMotion().then(updateMotionUI);
} else {
  updateMotionUI();
}
updateLookModeUI();

btnMusic.addEventListener('click', () => {
  inputAudio.click();
});

inputAudio.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await soundscape.loadCustomAudioFile(file);
  btnMusicReset.classList.remove('hidden');
  updateAudioButtonUI();
});

btnMusicReset.addEventListener('click', () => {
  soundscape.useProceduralMusic();
  btnMusicReset.classList.add('hidden');
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  if (name.endsWith('.glb') || name.endsWith('.gltf')) {
    await pacerCharacter.loadCustomGLTF(file);
  } else if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/.test(name)) {
    await soundscape.loadCustomAudioFile(file);
    btnMusicReset.classList.remove('hidden');
    updateAudioButtonUI();
  }
});

// 6. Zone Hotkeys (1-5: Spruce Forest, Sunset Ridge, Moss Creek, Boulder Barrens, Cliffside Gorge)
function warpToZone(zoneIndex) {
  const clamped = THREE.MathUtils.clamp(zoneIndex, 0, CONFIG.BIOMES.names.length - 1);
  const targetS = trailSpline.getSegmentStartS(clamped);
  trailSpline.ensureGeneratedAhead(targetS);
  locomotion.warpToSplineS(targetS);
  pacerAI.resetNearPlayer(targetS);
  terrainManager.update(targetS);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Digit1') warpToZone(0);
  if (e.code === 'Digit2') warpToZone(1);
  if (e.code === 'Digit3') warpToZone(2);
  if (e.code === 'Digit4') warpToZone(3);
  if (e.code === 'Digit5') warpToZone(4);
  if (e.code === 'Digit6') warpToZone(5);
});

const debugState = {
  s: 0,
  speed: 0,
  pacerState: 'INTRO_PASS',
  pacerLead: -2.2,
  pacerLoaded: false,
  pacerBounds: pacerCharacter.bounds,
  zoneName: 'Spruce Forest',
  warpToZone,
};
window.__INFRUN_DEBUG__ = debugState;

function getDominantZoneName(w) {
  const arr = w.weights || [w.x || 0, w.y || 0, w.z || 0, w.barrens || 0, w.gorge || 0];
  let maxIdx = 0;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] > arr[maxIdx]) maxIdx = i;
  }
  return CONFIG.BIOMES.names[maxIdx] || CONFIG.BIOMES.names[0];
}

let pendingSnapshot = false;
btnShare.addEventListener('click', () => {
  pendingSnapshot = true;
});

// 7. Main Animation Loop
let lastTime = performance.now() * 0.001;
let elapsed = 0;
let runElapsedSec = 0;
const cameraWorldPos = new THREE.Vector3();
const forestFogColor = new THREE.Color('#b68658');
const ridgeFogColor = new THREE.Color('#c8925e');
const creekFogColor = new THREE.Color('#a6825c');
const barrensFogColor = new THREE.Color('#c69464');
const gorgeFogColor = new THREE.Color('#9c836c');
const meadowFogColor = new THREE.Color('#d2ceb8');

const duskHemiSky = new THREE.Color('#e5c199');
const meadowHemiSky = new THREE.Color('#cfe2f5');
const duskHemiGround = new THREE.Color('#3d4530');
const meadowHemiGround = new THREE.Color('#5d7a44');
const duskSunCol = new THREE.Color('#ffdfa6');
const meadowSunCol = new THREE.Color('#fff2d2');

renderer.setAnimationLoop(() => {
  const now = performance.now() * 0.001;
  const dt = Math.min(0.05, Math.max(0.001, now - lastTime));
  lastTime = now;
  elapsed += dt;

  const locoState = locomotion.update(dt, pacerCharacter.group.position);
  if (locoState.speed > 0.35) {
    runElapsedSec += dt;
  }
  updateSharedUniforms(dt, elapsed, locoState.worldPos, locoState.biomeWeights);

  // Gritty warm atmospheric fog
  const w = locoState.biomeWeights;
  const wB = w.barrens || 0;
  const wG = w.gorge || 0;
  const wM = w.meadow || 0;
  scene.fog.color.setRGB(
    forestFogColor.r * w.x + ridgeFogColor.r * w.y + creekFogColor.r * w.z + barrensFogColor.r * wB + gorgeFogColor.r * wG + meadowFogColor.r * wM,
    forestFogColor.g * w.x + ridgeFogColor.g * w.y + creekFogColor.g * w.z + barrensFogColor.g * wB + gorgeFogColor.g * wG + meadowFogColor.g * wM,
    forestFogColor.b * w.x + ridgeFogColor.b * w.y + creekFogColor.b * w.z + barrensFogColor.b * wB + gorgeFogColor.b * wG + meadowFogColor.b * wM
  );
  scene.fog.density = sharedUniforms.uHazeDensity.value * 0.78;

  // Smooth lighting shift: dark golden-hour forest -> bright, warm, airy Sunlit Meadow
  const mSmooth = sharedUniforms.uMeadowWeight.value;
  hemiLight.color.lerpColors(duskHemiSky, meadowHemiSky, mSmooth);
  hemiLight.groundColor.lerpColors(duskHemiGround, meadowHemiGround, mSmooth);
  hemiLight.intensity = THREE.MathUtils.lerp(1.28, 1.62, mSmooth);
  sunLight.color.lerpColors(duskSunCol, meadowSunCol, mSmooth);
  sunLight.intensity = THREE.MathUtils.lerp(2.95, 3.28, mSmooth);

  // Texel-snapped directional shadow frustum following player
  const sunDir = sharedUniforms.uSunDir.value;
  const texelSize = (shadowExtent * 2) / 1024;
  const snapX = Math.round(locoState.worldPos.x / texelSize) * texelSize;
  const snapZ = Math.round(locoState.worldPos.z / texelSize) * texelSize;
  sunLight.target.position.set(snapX, locoState.worldPos.y, snapZ - 10);
  sunLight.position.copy(sunLight.target.position).addScaledVector(sunDir, 55);

  terrainManager.update(locoState.s);
  atmosphereParticles.update();
  migratoryBirds.update(elapsed, locoState.worldPos);
  meadowWindmill.update(dt, locoState.s);

  const pacerInfo = pacerAI.update(dt, locoState.s, locoState.speed);

  // Naturally fade in music when starting Auto-Run or reaching jogging pace (>= 8.0 km/h)
  if (
    (locoState.autoFollow || locoState.speed >= 2.2) &&
    !soundscape.isEnabled() &&
    !userMutedAudio &&
    !autoAudioPending
  ) {
    autoAudioPending = true;
    soundscape.setEnabled(true, 0.85)
      .then(() => updateAudioButtonUI())
      .catch(() => {})
      .finally(() => {
        autoAudioPending = false;
      });
  }

  soundscape.update(dt, {
    speed: locoState.speed,
    windStrength: sharedUniforms.uWindStrength.value,
    biomeWeights: locoState.biomeWeights,
  });

  camera.getWorldPosition(cameraWorldPos);
  physicalSky.update(cameraWorldPos);
  vistaRidges.update(cameraWorldPos);

  const speedKmh = locoState.speed * 3.6;
  const zoneName = getDominantZoneName(locoState.biomeWeights);
  const themeInfo = soundscape.getCurrentTheme();
  const themeLabel = `${themeInfo.index + 1}/${themeInfo.total} ${themeInfo.genre}`;

  vrGlanceHUD.update(dt, camera, {
    speedKmh,
    distanceKm: locoState.distanceKm,
    zoneName,
    themeLabel: `${themeInfo.index + 1}/${themeInfo.total}`,
    isPresenting: renderer.xr.isPresenting,
  });

  statsMetricsEl.textContent = `${speedKmh.toFixed(1)} km/h · ${locoState.distanceKm.toFixed(2)} km`;
  const modeTag = locoState.autoFollow
    ? ' · Auto'
    : locoState.mobileMotionEnabled
      ? ' · Motion'
      : '';
  zoneNameEl.textContent = `${zoneName}${modeTag}`;
  btnAuto.title = locoState.autoFollow ? 'Auto-Run: On (R)' : 'Auto-Run: Off (R)';
  btnAuto.classList.toggle('active', locoState.autoFollow);
  themeBadge.textContent = `${themeInfo.index + 1}`;
  btnNextTheme.title = `Next Theme (N) — ${themeLabel}`;

  debugState.s = locoState.s;
  debugState.speed = locoState.speed;
  debugState.pacerState = pacerInfo.state;
  debugState.pacerLead = pacerInfo.lead;
  debugState.pacerLoaded = pacerInfo.loaded;
  debugState.pacerBounds = pacerCharacter.bounds;
  debugState.zoneName = zoneName;
  debugState.autoFollow = locoState.autoFollow;
  debugState.mobileMotionEnabled = locoState.mobileMotionEnabled;
  debugState.lookMode = locoState.lookMode;

  if (renderer.xr.isPresenting) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.render(scene, camera);
  } else {
    renderer.toneMapping = THREE.NoToneMapping;
    tiltShiftPost.render(scene, camera, elapsed, sharedUniforms.uSunDir.value);
  }

  if (pendingSnapshot) {
    pendingSnapshot = false;
    const snapStats = {
      distanceKm: locoState.distanceKm,
      speedKmh,
      elapsedSec: runElapsedSec,
      zoneName,
    };
    shareCard.captureBlob(canvas, snapStats)
      .then((blob) => shareCard.shareOrDownload(blob, snapStats))
      .then((result) => {
        if (result === 'saved') showToast('Snapshot saved');
        else if (result === 'shared') showToast('Shared');
      })
      .catch((err) => {
        console.warn('Snapshot failed:', err);
        showToast('Snapshot failed');
      });
  }
});
