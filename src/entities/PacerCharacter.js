import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DEFAULT_PACER_URL = './assets/models/pacer_runner.glb';
const DEFAULT_MODEL_RAW_HEIGHT = 1.482; // Measured vertex Y-span of pacer_runner.glb (0.0006 .. 1.4822)
const TARGET_RUNNER_HEIGHT = 1.70;      // Matches 165-170cm WebXR player scale eye-to-eye

/**
 * Companion runner backed by local pacer_runner.glb (seamless 2.0s in-place run subclip).
 * Uses deterministic mixer.setTime() evaluation so procedural over-the-shoulder beckoning
 * (half-turned torso, slow left-hand wave, gently nodding head) never accumulates or spins.
 */
export class PacerCharacter {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.pivotGroup = new THREE.Group();
    this.group.add(this.pivotGroup);
    this.scene.add(this.group);

    this.loaded = false;
    this.mixer = null;
    this.runAction = null;
    this.idleAction = null;
    this.hasSeparateIdle = false;
    this.isDefaultLocalModel = true;
    this.baseRunTimeScale = 1.55; // ~30% calmer natural running cadence
    this.bounds = { height: TARGET_RUNNER_HEIGHT, depth: 0.4, minY: 0 };

    this.bones = {};
    this._runTime = 0;
    this._wavePhase = 0;
    this._stepPhase = 0;
    this._prevSin = 0;
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();

    this._buildLoadingSilhouette();
    this._loadDefaultRunner();
  }

  _buildLoadingSilhouette() {
    this._fallback = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x201c1a,
      roughness: 0.9,
      metalness: 0.0,
    });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.42, 6, 10), mat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), mat);
    head.position.y = 1.56;
    head.castShadow = true;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.85, 8), mat);
    legs.position.y = 0.45;
    legs.castShadow = true;
    this._fallback.add(torso, head, legs);
    this.pivotGroup.add(this._fallback);
  }

  _collectBones(root) {
    this.bones = {};
    root.traverse((obj) => {
      if (!obj.isBone) return;
      const nl = obj.name.toLowerCase();

      if (nl === 'body_lower' || nl.includes('spine1') || nl === 'spine') {
        if (!this.bones.spineLower) this.bones.spineLower = obj;
      }
      if (nl === 'body_upper' || nl.includes('spine2') || nl.includes('chest')) {
        this.bones.spineUpper = obj;
      }
      if (nl === 'neck' || nl.includes('neck')) {
        this.bones.neck = obj;
      }
      if (nl === 'head' || (nl.includes('head') && !nl.includes('002') && !nl.includes('end'))) {
        this.bones.head = obj;
      }

      // Left arm & hand (primary over-the-shoulder waving arm)
      if (nl === 'shoulder.l' || nl.includes('leftshoulder')) this.bones.leftShoulder = obj;
      if (nl === 'arm_upper.l' || nl.includes('leftarm')) this.bones.leftArm = obj;
      if (nl === 'arm_lower.l' || nl.includes('leftforearm')) this.bones.leftForeArm = obj;
      if (nl === 'hand.l' || nl.includes('lefthand')) this.bones.leftHand = obj;

      // Right arm (relaxed natural counterbalance)
      if (nl === 'arm_upper.r' || nl.includes('rightarm')) this.bones.rightArm = obj;
      if (nl === 'arm_lower.r' || nl.includes('rightforearm')) this.bones.rightForeArm = obj;
    });
  }

  _setupMaterials(model) {
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false; // Prevent skinned mesh culling flicker
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          mat.roughness = Math.max(0.86, mat.roughness ?? 0.86);
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.35;
          if (mat.color) {
            mat.color.r = Math.min(mat.color.r, 0.90);
            mat.color.g = Math.min(mat.color.g, 0.90);
            mat.color.b = Math.min(mat.color.b, 0.90);
          }
        }
      }
    });
  }

  async _loadDefaultRunner() {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(DEFAULT_PACER_URL);
      const model = gltf.scene;
      this._setupMaterials(model);
      this._collectBones(model);

      // Exact WebXR 165-170cm scale & clean ground contact (avoids SkinnedMesh Box3 mis-rotation/sinking)
      const scale = TARGET_RUNNER_HEIGHT / DEFAULT_MODEL_RAW_HEIGHT;
      model.scale.setScalar(scale);
      model.rotation.set(0, Math.PI, 0); // Model faces +Z; rotate cleanly to -Z forward
      model.position.set(0, 0.045 * scale, 0); // Compensate root Y=-0.039 so shoes rest right on trail

      if (this._fallback) {
        this.pivotGroup.remove(this._fallback);
        this._fallback = null;
      }
      this.pivotGroup.add(model);
      this._model = model;
      this.isDefaultLocalModel = true;

      this.mixer = new THREE.AnimationMixer(model);
      this.hasSeparateIdle = false;
      this.baseRunTimeScale = 1.55;
      this._runTime = 0;

      if (gltf.animations && gltf.animations.length > 0) {
        const rawClip = gltf.animations[0];
        // Trim 6.67s clip to exact 2.00s (frames 0..60 @ 30fps) for seamless loop
        const seamlessRun =
          rawClip.duration > 2.2
            ? THREE.AnimationUtils.subclip(rawClip, 'run_loop', 0, 60, 30)
            : rawClip;
        this.runAction = this.mixer.clipAction(seamlessRun);
        this.runAction.setLoop(THREE.LoopRepeat, Infinity);
        this.runAction.play();
        this.mixer.setTime(0);
      }

      this.bounds = {
        height: TARGET_RUNNER_HEIGHT,
        depth: 0.42,
        minY: 0,
      };
      this.loaded = true;
    } catch (err) {
      console.warn('Default GLB runner load fallback active:', err);
    }
  }

  async loadCustomGLTF(urlOrFile) {
    const loader = new GLTFLoader();
    const url = typeof urlOrFile === 'string' ? urlOrFile : URL.createObjectURL(urlOrFile);
    const gltf = await loader.loadAsync(url);

    if (this._fallback) {
      this.pivotGroup.remove(this._fallback);
      this._fallback = null;
    }
    if (this._model) {
      this.pivotGroup.remove(this._model);
    }

    const model = gltf.scene;
    this._setupMaterials(model);
    this._collectBones(model);

    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0.1 ? TARGET_RUNNER_HEIGHT / size.y : 1.0;
    model.scale.setScalar(scale);
    model.rotation.set(0, Math.PI, 0);
    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    model.position.set(0, -scaledBox.min.y, 0);

    this.pivotGroup.add(model);
    this._model = model;
    this.isDefaultLocalModel = false;
    this.mixer = new THREE.AnimationMixer(model);
    this.baseRunTimeScale = 0.85;
    this.hasSeparateIdle = false;
    this._runTime = 0;

    if (gltf.animations && gltf.animations.length > 0) {
      const runClip =
        gltf.animations.find((c) => c.name.toLowerCase().includes('run')) || gltf.animations[0];
      const idleClip = gltf.animations.find((c) => c.name.toLowerCase().includes('idle'));

      this.runAction = this.mixer.clipAction(runClip);
      this.runAction.play();

      if (idleClip) {
        this.hasSeparateIdle = true;
        this.idleAction = this.mixer.clipAction(idleClip);
        this.idleAction.setEffectiveWeight(0);
        this.idleAction.play();
      } else {
        this.idleAction = null;
      }
      this.mixer.setTime(0);
    }

    this.bounds = { height: TARGET_RUNNER_HEIGHT, depth: 0.42, minY: 0 };
    this.loaded = true;
  }

  _applyLocalDeltaRotation(bone, dx, dy, dz) {
    if (!bone) return;
    this._tmpEuler.set(dx, dy, dz, 'XYZ');
    this._tmpQuat.setFromEuler(this._tmpEuler);
    bone.quaternion.multiply(this._tmpQuat);
  }

  updateAnimation(dt, animState) {
    const {
      speed = 0,
      turnBlend = 0,
      waveBlend = 0,
      slopePitch = 0,
      bankAngle = 0,
    } = animState;

    // Half-body three-quarter turn (~40 deg) over left shoulder so feet stay poised forward
    this.pivotGroup.rotation.y = -turnBlend * 0.70;
    this.pivotGroup.rotation.z = bankAngle * (1 - turnBlend);
    this.pivotGroup.rotation.x = -slopePitch * 0.35 * (1 - turnBlend);

    const freq = Math.max(0.5, speed * 1.65);
    this._stepPhase += dt * freq;
    this._wavePhase += dt * 2.75; // Slow, warm, natural waving rhythm

    const s = Math.sin(this._stepPhase);
    let stepTriggered = false;
    let stepSide = 'L';
    if (speed > 0.8 && waveBlend < 0.3) {
      if (this._prevSin <= 0 && s > 0) {
        stepTriggered = true;
        stepSide = 'L';
      } else if (this._prevSin >= 0 && s < 0) {
        stepTriggered = true;
        stepSide = 'R';
      }
    }
    this._prevSin = s;

    if (this.mixer) {
      const runWeight = this.hasSeparateIdle ? 1.0 - waveBlend : 1.0;
      if (this.runAction) {
        this.runAction.setEffectiveWeight(runWeight);
      }
      if (this.idleAction) {
        this.idleAction.setEffectiveWeight(waveBlend);
      }

      // Advance run clock when running; gently settle to neutral grounded stance (t=0 or t=1) when beckoning
      const strideSpeed = THREE.MathUtils.clamp(speed / 4.8, 0.0, 1.35) * this.baseRunTimeScale;
      if (waveBlend > 0.5 && speed < 0.4) {
        const nearestNeutral = Math.round(this._runTime);
        this._runTime = THREE.MathUtils.lerp(this._runTime, nearestNeutral, Math.min(1, dt * 6.0));
      } else {
        this._runTime += dt * strideSpeed * (1.0 - waveBlend * 0.92);
      }

      // Always call mixer.setTime() so every bone quaternion is freshly reset from the clip
      // before our procedural over-the-shoulder pose is applied ONCE (zero frame accumulation!).
      this.mixer.setTime(this._runTime);

      if (waveBlend > 0.01) {
        const w = waveBlend;
        const slowWave = Math.sin(this._wavePhase);            // Gentle slow wave cycle
        const handFollow = Math.sin(this._wavePhase - 0.55);   // Soft wrist follow-through
        const headSway = Math.sin(this._wavePhase * 0.5);      // Slow companion head nod/sway

        // Upper torso twists back over left shoulder (half-turn contrapposto)
        this._applyLocalDeltaRotation(this.bones.spineLower, 0.05 * w, -0.30 * w, -0.04 * w);
        this._applyLocalDeltaRotation(this.bones.spineUpper, 0.08 * w, -0.44 * w, -0.05 * w);

        // Neck & head look back over the left shoulder, gently bowed & nodding slowly with the wave
        this._applyLocalDeltaRotation(
          this.bones.neck,
          (0.10 + headSway * 0.05) * w,
          -0.28 * w,
          (0.05 + slowWave * 0.04) * w
        );
        this._applyLocalDeltaRotation(
          this.bones.head,
          (0.14 + headSway * 0.07) * w,
          -0.26 * w,
          (0.06 + slowWave * 0.06) * w
        );

        // Left arm reaches back & waves slowly ("come here" beckoning gesture)
        this._applyLocalDeltaRotation(this.bones.leftShoulder, 0.0, -0.16 * w, -0.12 * w);
        this._applyLocalDeltaRotation(
          this.bones.leftArm,
          (-0.52 + slowWave * 0.24) * w,
          -0.36 * w,
          (0.46 - slowWave * 0.16) * w
        );
        this._applyLocalDeltaRotation(
          this.bones.leftForeArm,
          (-0.56 - slowWave * 0.40) * w,
          -0.12 * w,
          0.0
        );
        this._applyLocalDeltaRotation(
          this.bones.leftHand,
          (-0.20 - handFollow * 0.34) * w,
          0.0,
          0.0
        );

        // Right arm relaxes naturally as counterbalance
        this._applyLocalDeltaRotation(this.bones.rightArm, 0.16 * w, 0.08 * w, -0.12 * w);
      }
    } else if (this._fallback) {
      this._fallback.position.y = Math.abs(s) * 0.045 * Math.min(1, speed / 4.5);
    }

    return { stepTriggered, stepSide };
  }
}
