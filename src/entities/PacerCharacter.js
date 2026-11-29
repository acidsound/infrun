import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DEFAULT_PACER_URL = './assets/models/pacer_runner.glb';

/**
 * Companion runner powered by the local low-poly animated runner GLB
 * (seamless 2.0s in-place run subclip) with procedural over-the-shoulder
 * half-turn beckoning pose ("looking back over shoulder, head slightly bowed,
 * reaching back with a come-here hand gesture").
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
    this.baseRunTimeScale = 2.25;
    this.bounds = { height: 1.68, depth: 0.4, minY: 0 };

    this.bones = {};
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
      const n = obj.name;
      const nl = n.toLowerCase();

      // Spine / torso bones (Blender rig + Mixamo fallback)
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

      // Right arm & hand (used for over-the-shoulder beckoning gesture)
      if (nl === 'shoulder.r' || nl.includes('rightshoulder')) this.bones.rightShoulder = obj;
      if (nl === 'arm_upper.r' || nl.includes('rightarm')) this.bones.rightArm = obj;
      if (nl === 'arm_lower.r' || nl.includes('rightforearm')) this.bones.rightForeArm = obj;
      if (nl === 'hand.r' || nl.includes('righthand')) this.bones.rightHand = obj;

      // Left arm (relaxed counterbalance while looking back)
      if (nl === 'arm_upper.l' || nl.includes('leftarm')) this.bones.leftArm = obj;
      if (nl === 'arm_lower.l' || nl.includes('leftforearm')) this.bones.leftForeArm = obj;
    });
  }

  _setupMaterialsAndTransform(model) {
    // Normalize height to ~1.68m and orient forward along -Z
    const initBox = new THREE.Box3().setFromObject(model);
    const initSize = initBox.getSize(new THREE.Vector3());
    const scale = initSize.y > 0.1 ? 1.68 / initSize.y : 1.0;
    model.scale.setScalar(scale);
    model.rotation.y = Math.PI; // Model faces +Z by default; flip to -Z

    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          mat.roughness = Math.max(0.86, mat.roughness ?? 0.86);
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.35;
          // Clamp over-bright eye whites (> 1.0 linear) so bloom never makes eyes glow
          if (mat.color) {
            mat.color.r = Math.min(mat.color.r, 0.90);
            mat.color.g = Math.min(mat.color.g, 0.90);
            mat.color.b = Math.min(mat.color.b, 0.90);
          }
        }
      }
    });
  }

  _groundModel(model) {
    model.updateMatrixWorld(true);
    const posedBox = new THREE.Box3().setFromObject(model);
    const posedSize = posedBox.getSize(new THREE.Vector3());
    if (posedSize.y < posedSize.z * 0.85) {
      model.rotation.x = -Math.PI / 2;
      model.updateMatrixWorld(true);
    }
    const finalBox = new THREE.Box3().setFromObject(model);
    model.position.y -= finalBox.min.y;
    model.updateMatrixWorld(true);

    const groundedBox = new THREE.Box3().setFromObject(model);
    const groundedSize = groundedBox.getSize(new THREE.Vector3());
    this.bounds = {
      height: Number(groundedSize.y.toFixed(2)),
      depth: Number(groundedSize.z.toFixed(2)),
      minY: Number(groundedBox.min.y.toFixed(2)),
    };
  }

  async _loadDefaultRunner() {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(DEFAULT_PACER_URL);
      const model = gltf.scene;
      this._setupMaterialsAndTransform(model);
      this._collectBones(model);

      if (this._fallback) {
        this.pivotGroup.remove(this._fallback);
        this._fallback = null;
      }
      this.pivotGroup.add(model);
      this._model = model;

      this.mixer = new THREE.AnimationMixer(model);
      this.hasSeparateIdle = false;
      this.baseRunTimeScale = 2.25; // 2.0s cycle -> ~0.88s crisp running stride

      if (gltf.animations && gltf.animations.length > 0) {
        const rawClip = gltf.animations[0];
        // Trim 6.67s clip to exact 2.00s (frames 0..60 @ 30fps) so the run loop has zero seam pop
        const seamlessRun =
          rawClip.duration > 2.2
            ? THREE.AnimationUtils.subclip(rawClip, 'run_loop', 0, 60, 30)
            : rawClip;
        this.runAction = this.mixer.clipAction(seamlessRun);
        this.runAction.setLoop(THREE.LoopRepeat, Infinity);
        this.runAction.play();
        this.mixer.update(0.01);
      }

      this._groundModel(model);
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
    this._setupMaterialsAndTransform(model);
    this._collectBones(model);

    this.pivotGroup.add(model);
    this._model = model;
    this.mixer = new THREE.AnimationMixer(model);
    this.baseRunTimeScale = 1.0;
    this.hasSeparateIdle = false;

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
      this.mixer.update(0.01);
    }

    this._groundModel(model);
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

    // Half-body three-quarter turn (~42 deg) instead of stiff 180-deg robot spin:
    // hips stay angled forward along the trail while upper body twists back over the shoulder.
    this.pivotGroup.rotation.y = turnBlend * 0.74;
    this.pivotGroup.rotation.z = bankAngle * (1 - turnBlend);
    this.pivotGroup.rotation.x = -slopePitch * 0.35 * (1 - turnBlend);

    const freq = Math.max(0.5, speed * 2.1);
    this._stepPhase += dt * freq;
    this._wavePhase += dt * 4.8; // Natural warm "come here" beckoning tempo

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
        // Smoothly decelerate stride to a poised ready-stance when pausing to beckon
        const strideScale = THREE.MathUtils.clamp(speed / 4.8, 0.0, 1.55) * this.baseRunTimeScale;
        this.runAction.timeScale = strideScale * (1.0 - waveBlend * 0.94);
      }
      if (this.idleAction) {
        this.idleAction.setEffectiveWeight(waveBlend);
      }

      this.mixer.update(dt);

      // Procedural over-the-shoulder beckoning pose:
      // Half-turned torso + head bowed slightly looking back + reaching-back "come here" hand scoop
      if (waveBlend > 0.01) {
        const w = waveBlend;
        const scoop = Math.sin(this._wavePhase);         // Main beckoning sweep
        const wristCurl = Math.sin(this._wavePhase - 0.65); // Delayed wrist/hand follow-through

        // Upper torso twists back over right shoulder with subtle inviting lean
        this._applyLocalDeltaRotation(this.bones.spineLower, 0.06 * w, 0.34 * w, 0.05 * w);
        this._applyLocalDeltaRotation(this.bones.spineUpper, 0.10 * w, 0.48 * w, 0.06 * w);

        // Neck & head look back over the shoulder with a gentle downward bow/tilt
        this._applyLocalDeltaRotation(this.bones.neck, 0.12 * w, 0.32 * w, -0.06 * w);
        this._applyLocalDeltaRotation(this.bones.head, 0.14 * w, 0.30 * w, -0.08 * w);

        // Right arm reaches back toward the runner and scoops inward ("come here" gesture)
        this._applyLocalDeltaRotation(this.bones.rightShoulder, 0.0, 0.18 * w, 0.12 * w);
        this._applyLocalDeltaRotation(
          this.bones.rightArm,
          (-0.55 + scoop * 0.22) * w,
          0.38 * w,
          (-0.48 + scoop * 0.14) * w
        );
        this._applyLocalDeltaRotation(
          this.bones.rightForeArm,
          (-0.58 - scoop * 0.42) * w,
          0.12 * w,
          0.0
        );
        this._applyLocalDeltaRotation(
          this.bones.rightHand,
          (-0.22 - wristCurl * 0.36) * w,
          0.0,
          0.0
        );

        // Left arm relaxes slightly forward as natural counterbalance
        this._applyLocalDeltaRotation(this.bones.leftArm, 0.18 * w, -0.10 * w, 0.14 * w);
      }
    } else if (this._fallback) {
      this._fallback.position.y = Math.abs(s) * 0.045 * Math.min(1, speed / 4.5);
    }

    return { stepTriggered, stepSide };
  }
}
