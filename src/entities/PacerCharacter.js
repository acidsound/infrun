import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DEFAULT_PACER_URL = './assets/models/pacer_runner.glb';
const DEFAULT_MODEL_RAW_HEIGHT = 1.482; // Measured vertex Y-span of pacer_runner.glb (0.0006 .. 1.4822)
const TARGET_RUNNER_HEIGHT = 1.70;      // Matches 165-170cm WebXR player scale eye-to-eye

/**
 * Companion runner backed by local pacer_runner.glb (seamless 2.0s in-place run subclip).
 * Captures the exact standing bind pose (skeleton.pose()) so pausing to beckon smoothly
 * grounds both feet on the trail and animates a synced over-the-right-shoulder beckon.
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
    this.baseRunTimeScale = 1.12;
    this.bounds = { height: TARGET_RUNNER_HEIGHT, depth: 0.42, minY: 0 };

    this.bones = { rightFingers: [] };
    this.skeletonBones = [];
    this.bindPose = new Map();
    this._runTime = 0;
    this._wavePhase = 0;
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

  _captureBindPoseAndBones(root) {
    this.bones = { rightFingers: [] };
    this.skeletonBones = [];
    this.bindPose.clear();

    // Reset SkinnedMesh to its exact standing bind pose (both feet flat on y=0) before snapshotting
    const skinned = root.getObjectByProperty('isSkinnedMesh', true);
    if (skinned && skinned.skeleton) {
      skinned.skeleton.pose();
    }

    root.traverse((obj) => {
      if (!obj.isBone) return;
      this.skeletonBones.push(obj);
      this.bindPose.set(obj, {
        pos: obj.position.clone(),
        quat: obj.quaternion.clone(),
      });

      // Normalize bone name (Three.js GLTFLoader strips dots like "arm_upper.R" -> "arm_upperR")
      const clean = obj.name.toLowerCase().replace(/[^a-z0-9]/g, '');

      if (clean === 'bodylower' || clean.includes('spine1') || clean === 'spine') {
        if (!this.bones.spineLower) this.bones.spineLower = obj;
      }
      if (clean === 'bodyupper' || clean.includes('spine2') || clean.includes('chest')) {
        this.bones.spineUpper = obj;
      }
      if (clean === 'neck' || clean.includes('neck')) {
        this.bones.neck = obj;
      }
      if (clean === 'head' || (clean.includes('head') && !clean.includes('002') && !clean.includes('end'))) {
        this.bones.head = obj;
      }

      // Right arm & hand (outstretched palm-up 40-deg elbow + 30-deg wrist beckoning gesture)
      if (clean === 'shoulderr' || clean.includes('rightshoulder')) this.bones.rightShoulder = obj;
      if (clean === 'armupperr' || (clean.includes('rightarm') && !clean.includes('fore'))) this.bones.rightArm = obj;
      if (clean === 'armlowerr' || clean.includes('rightforearm')) this.bones.rightForeArm = obj;
      if (clean === 'handr' || clean === 'mixamorigrighthand' || clean === 'righthand') this.bones.rightHand = obj;

      // Four non-thumb right fingers (supported automatically when custom GLB has finger bones)
      const isRightSide = clean.endsWith('r') || clean.includes('right');
      const isFourFinger =
        clean.includes('index') || clean.includes('middle') || clean.includes('ring') || clean.includes('pinky');
      if (isRightSide && isFourFinger && !clean.includes('thumb')) {
        this.bones.rightFingers.push(obj);
      }

      // Left arm (relaxed naturally beside hip while beckoning)
      if (clean === 'shoulderl' || clean.includes('leftshoulder')) this.bones.leftShoulder = obj;
      if (clean === 'armupperl' || (clean.includes('leftarm') && !clean.includes('fore'))) this.bones.leftArm = obj;
      if (clean === 'armlowerl' || clean.includes('leftforearm')) this.bones.leftForeArm = obj;
      if (clean === 'handl' || clean === 'mixamoriglefthand' || clean === 'lefthand') this.bones.leftHand = obj;
    });
  }

  _setupMaterials(model) {
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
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
      this._captureBindPoseAndBones(model);

      // Exact WebXR 165-170cm scale & clean ground contact
      const scale = TARGET_RUNNER_HEIGHT / DEFAULT_MODEL_RAW_HEIGHT;
      model.scale.setScalar(scale);
      model.rotation.set(0, Math.PI, 0); // Model faces +Z; flip to -Z forward
      model.position.set(0, 0.02 * scale, 0);

      if (this._fallback) {
        this.pivotGroup.remove(this._fallback);
        this._fallback = null;
      }
      this.pivotGroup.add(model);
      this._model = model;

      this.mixer = new THREE.AnimationMixer(model);
      this.hasSeparateIdle = false;
      this.baseRunTimeScale = 1.12;
      this._runTime = 0;

      if (gltf.animations && gltf.animations.length > 0) {
        const rawClip = gltf.animations[0];
        // Trim 6.67s clip to exact 2.00s (frames 0..60 @ 30fps) for seamless run loop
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
    this._captureBindPoseAndBones(model);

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

    // Negative Y rotates clockwise: brings RIGHT shoulder & right arm back toward player (+Z)
    this.pivotGroup.rotation.y = -turnBlend * 0.66;
    this.pivotGroup.rotation.z = bankAngle * (1 - turnBlend);
    this.pivotGroup.rotation.x = -slopePitch * 0.35 * (1 - turnBlend);

    this._wavePhase += dt * 5.2; // Crisp 2x beckoning cadence synced across arm, hand, and head

    const s = Math.sin(this._runTime * Math.PI);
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
      // 1. Always restore every bone to clean bind pose FIRST so zero previous-frame delta can accumulate
      for (let i = 0; i < this.skeletonBones.length; i++) {
        const bone = this.skeletonBones[i];
        const bp = this.bindPose.get(bone);
        if (bp) {
          bone.position.copy(bp.pos);
          bone.quaternion.copy(bp.quat);
        }
      }

      // 2. Evaluate running animation cleanly when moving
      const strideSpeed = THREE.MathUtils.clamp((speed / 5.2) * this.baseRunTimeScale, 0.0, 1.38);
      if (this.hasSeparateIdle) {
        if (this.runAction) this.runAction.setEffectiveWeight(1.0 - waveBlend);
        if (this.idleAction) this.idleAction.setEffectiveWeight(waveBlend);
        this.mixer.update(dt * Math.max(0.35, strideSpeed));
      } else {
        if (waveBlend < 0.999) {
          this._runTime += dt * Math.max(0.001, strideSpeed * (1.0 - waveBlend * 0.85));
          if (this.runAction) this.runAction.setEffectiveWeight(1.0);
          this.mixer.setTime(this._runTime);
        }

        // 3. Smoothly blend ALL bones from mid-stride run into the grounded 2-foot standing bindPose
        if (waveBlend > 0.001) {
          for (let i = 0; i < this.skeletonBones.length; i++) {
            const bone = this.skeletonBones[i];
            const bp = this.bindPose.get(bone);
            if (bp) {
              bone.position.lerp(bp.pos, waveBlend);
              bone.quaternion.slerp(bp.quat, waveBlend);
            }
          }
        }
      }

      // 4. Over-the-right-shoulder half-turn + direct eye-contact (+30 deg) + 1:1 synced head nod
      //    with right elbow (40 deg), wrist (30 deg), and 4 non-thumb fingers (30 deg) curling inward
      if (waveBlend > 0.01) {
        const w = waveBlend;
        // Unified beckon beat: head nods down (2x faster than before) at the exact moment elbow/wrist/fingers curl in
        const beckon01 = 0.5 + 0.5 * Math.sin(this._wavePhase);

        // Upper torso twists clockwise (-Y) over right shoulder
        this._applyLocalDeltaRotation(this.bones.spineLower, 0.04 * w, -0.24 * w, -0.03 * w);
        this._applyLocalDeltaRotation(this.bones.spineUpper, 0.06 * w, -0.36 * w, -0.04 * w);

        // Neck & head turn an extra +30 deg toward player so gaze clearly meets the runner,
        // nodding gently downward on the exact same beat as the inward hand beckon
        this._applyLocalDeltaRotation(
          this.bones.neck,
          (0.08 + beckon01 * 0.09) * w,
          -0.44 * w,
          (0.03 + (beckon01 - 0.5) * 0.05) * w
        );
        this._applyLocalDeltaRotation(
          this.bones.head,
          (0.10 + beckon01 * 0.14) * w,
          -0.52 * w,
          (0.04 + (beckon01 - 0.5) * 0.06) * w
        );

        // Raise right arm straight up toward the sky (+Y) with forearm close to her right ear
        // (computed directly from pacer_runner.glb bone local axes: +Z rotation lifts local +Y to world +Y)
        const waveSin = Math.sin(this._wavePhase);
        const wristSin = Math.sin(this._wavePhase - 0.45);

        // Gently lift & open right shoulder to support the overhead arm
        this._applyLocalDeltaRotation(this.bones.rightShoulder, 0.28 * w, -0.18 * w, 0.0);

        // Upper arm points nearly straight up toward the sky (+2.08 rad around local Z) with subtle sway
        this._applyLocalDeltaRotation(
          this.bones.rightArm,
          0.08 * w,
          0.0,
          (2.08 + waveSin * 0.12) * w
        );

        // Forearm stays close to her right ear and waves cheerfully inward/outward in the overhead plane
        this._applyLocalDeltaRotation(
          this.bones.rightForeArm,
          0.0,
          0.0,
          (0.24 + waveSin * 0.36) * w
        );

        // Open hand follows the overhead wave with soft wrist flex (local +X aligns with world -Z on hand.R)
        this._applyLocalDeltaRotation(
          this.bones.rightHand,
          (-0.14 - wristSin * 0.38) * w,
          0.0,
          0.0
        );
        // Four non-thumb fingers bend 30 deg (0.52 rad) inward in sync (when present on custom rigs)
        if (this.bones.rightFingers && this.bones.rightFingers.length > 0) {
          const fingerBend = beckon01 * 0.52 * w;
          for (let f = 0; f < this.bones.rightFingers.length; f++) {
            this._applyLocalDeltaRotation(this.bones.rightFingers[f], -fingerBend, 0.0, 0.0);
          }
        }

        // Left arm relaxes naturally down beside her left hip
        this._applyLocalDeltaRotation(this.bones.leftArm, 0.12 * w, 0.06 * w, 0.34 * w);
        this._applyLocalDeltaRotation(this.bones.leftForeArm, -0.18 * w, 0.0, 0.0);
      }
    } else if (this._fallback) {
      this._fallback.position.y = Math.abs(s) * 0.045 * Math.min(1, speed / 4.5);
    }

    return { stepTriggered, stepSide };
  }
}
