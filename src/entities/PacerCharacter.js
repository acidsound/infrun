import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DEFAULT_PACER_URL = './assets/models/pacer_runner.glb';
const DEFAULT_MODEL_RAW_HEIGHT = 1.482; // Measured vertex Y-span of pacer_runner.glb (0.0006 .. 1.4822)
const TARGET_RUNNER_HEIGHT = 1.70;      // Matches 165-170cm WebXR player scale eye-to-eye

/**
 * Companion runner backed by local pacer_runner.glb (seamless 2.0s in-place run subclip).
 * Captures the exact standing bind pose (skeleton.pose()) so pausing to beckon smoothly
 * grounds both feet on the trail with zero bone-rotation accumulation or spinning glitches.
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
    this.baseRunTimeScale = 1.12; // ~30% calmer natural running cadence
    this.bounds = { height: TARGET_RUNNER_HEIGHT, depth: 0.42, minY: 0 };

    this.bones = {};
    this.skeletonBones = [];
    this.bindPose = new Map(); // bone -> { pos: Vector3, quat: Quaternion }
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

  _captureBindPoseAndBones(root) {
    this.bones = {};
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

      // Left arm & hand (over-the-shoulder waving arm)
      if (nl === 'shoulder.l' || nl.includes('leftshoulder')) this.bones.leftShoulder = obj;
      if (nl === 'arm_upper.l' || nl.includes('leftarm')) this.bones.leftArm = obj;
      if (nl === 'arm_lower.l' || nl.includes('leftforearm')) this.bones.leftForeArm = obj;
      if (nl === 'hand.l' || nl.includes('lefthand')) this.bones.leftHand = obj;

      // Right arm & hand (palm-up 40-deg elbow-bending beckoning gesture)
      if (nl === 'shoulder.r' || nl.includes('rightshoulder')) this.bones.rightShoulder = obj;
      if (nl === 'arm_upper.r' || nl.includes('rightarm')) this.bones.rightArm = obj;
      if (nl === 'arm_lower.r' || nl.includes('rightforearm')) this.bones.rightForeArm = obj;
      if (nl === 'hand.r' || nl.includes('righthand')) this.bones.rightHand = obj;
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
      model.position.set(0, 0.02 * scale, 0); // Shoes sit cleanly on top of the trail surface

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

    // Half-body three-quarter turn (~38 deg) over right shoulder; hips stay poised along the trail
    this.pivotGroup.rotation.y = turnBlend * 0.66;
    this.pivotGroup.rotation.z = bankAngle * (1 - turnBlend);
    this.pivotGroup.rotation.x = -slopePitch * 0.35 * (1 - turnBlend);

    this._wavePhase += dt * 2.5; // Slow, warm, natural waving rhythm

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
      // 1. Always restore every bone to clean bind pose FIRST so zero previous-frame delta can EVER accumulate!
      for (let i = 0; i < this.skeletonBones.length; i++) {
        const bone = this.skeletonBones[i];
        const bp = this.bindPose.get(bone);
        if (bp) {
          bone.position.copy(bp.pos);
          bone.quaternion.copy(bp.quat);
        }
      }

      // 2. Evaluate running animation cleanly when moving (or blending out of run)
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
        //    so both shoes plant firmly on the ground when stopping to beckon!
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

      // 4. Apply over-the-shoulder half-turn + palm-up 40-deg right elbow beckon + slow synced head nod
      if (waveBlend > 0.01) {
        const w = waveBlend;
        const wave01 = 0.5 + 0.5 * Math.sin(this._wavePhase);         // 0..1 smooth beckoning cycle
        const wrist01 = 0.5 + 0.5 * Math.sin(this._wavePhase - 0.55);  // Delayed soft wrist curl
        const headNod = Math.sin(this._wavePhase * 0.5);               // Slow welcoming head nod

        // Upper torso twists back over right shoulder (half-turn contrapposto)
        this._applyLocalDeltaRotation(this.bones.spineLower, 0.04 * w, 0.26 * w, 0.03 * w);
        this._applyLocalDeltaRotation(this.bones.spineUpper, 0.07 * w, 0.40 * w, 0.04 * w);

        // Neck & head look back over right shoulder, slightly bowed & nodding gently in rhythm
        this._applyLocalDeltaRotation(
          this.bones.neck,
          (0.10 + headNod * 0.05) * w,
          0.28 * w,
          (-0.04 - (wave01 - 0.5) * 0.06) * w
        );
        this._applyLocalDeltaRotation(
          this.bones.head,
          (0.14 + headNod * 0.08) * w,
          0.26 * w,
          (-0.05 - (wave01 - 0.5) * 0.08) * w
        );

        // Right arm extended gently back toward the runner, palm turned upward toward the sky,
        // with elbow bending inward across a natural 40-degree (~0.70 rad) "come here" range
        this._applyLocalDeltaRotation(this.bones.rightShoulder, 0.0, 0.14 * w, 0.08 * w);
        this._applyLocalDeltaRotation(
          this.bones.rightArm,
          (-0.34 - wave01 * 0.12) * w,
          0.42 * w,
          (-0.22 + wave01 * 0.08) * w
        );
        // Elbow supinated (palm up: +Y ~0.88 rad) + 40-deg inward bend (-X from -0.45 to -1.15 rad)
        const elbowBendRad = 0.45 + wave01 * 0.70;
        this._applyLocalDeltaRotation(
          this.bones.rightForeArm,
          -elbowBendRad * w,
          0.88 * w,
          0.0
        );
        // Right palm faces upward (+Y) and curls softly inward on the beckon
        this._applyLocalDeltaRotation(
          this.bones.rightHand,
          (-0.14 - wrist01 * 0.34) * w,
          0.42 * w,
          0.0
        );

        // Left arm relaxes naturally down beside her left hip
        this._applyLocalDeltaRotation(this.bones.leftArm, 0.12 * w, -0.06 * w, 0.34 * w);
        this._applyLocalDeltaRotation(this.bones.leftForeArm, -0.18 * w, 0.0, 0.0);
      }
    } else if (this._fallback) {
      this._fallback.position.y = Math.abs(s) * 0.045 * Math.min(1, speed / 4.5);
    }

    return { stepTriggered, stepSide };
  }
}
