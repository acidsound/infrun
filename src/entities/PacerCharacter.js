import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const MICHELLE_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r164/examples/models/gltf/Michelle.glb';
const XBOT_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r164/examples/models/gltf/Xbot.glb';

/**
 * Realistic human runner backed by Mixamo Michelle.glb + Xbot.glb MoCap clips (run/idle)
 * using SkeletonUtils.retargetClip so all skeletal coordinate axes align upright.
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
    this.bounds = { height: 1.68, depth: 0.4, minY: 0 };

    this.bones = {};
    this._wavePhase = 0;
    this._stepPhase = 0;
    this._prevSin = 0;

    this._buildLoadingSilhouette();
    this._loadDefaultMoCapRunner();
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

  async _loadDefaultMoCapRunner() {
    const loader = new GLTFLoader();
    try {
      const [michelleGltf, xbotGltf] = await Promise.all([
        loader.loadAsync(MICHELLE_URL),
        loader.loadAsync(XBOT_URL),
      ]);

      const model = michelleGltf.scene;
      const sourceModel = xbotGltf.scene;
      model.updateMatrixWorld(true);
      sourceModel.updateMatrixWorld(true);

      const targetSkin = model.getObjectByProperty('isSkinnedMesh', true);
      const sourceSkin = sourceModel.getObjectByProperty('isSkinnedMesh', true);

      // Build bone mapping between Michelle and Xbot Mixamo skeletons
      const names = {};
      if (targetSkin && sourceSkin && targetSkin.skeleton && sourceSkin.skeleton) {
        const sourceBoneSet = new Set(sourceSkin.skeleton.bones.map((b) => b.name));
        for (const bone of targetSkin.skeleton.bones) {
          if (sourceBoneSet.has(bone.name)) {
            names[bone.name] = bone.name;
          }
        }
      }

      // Normalize height to ~1.68m and orient forward along -Z
      const initBox = new THREE.Box3().setFromObject(model);
      const initSize = initBox.getSize(new THREE.Vector3());
      const scale = initSize.y > 0.1 ? 1.68 / initSize.y : 1.0;
      model.scale.setScalar(scale);
      model.rotation.y = Math.PI; // Mixamo faces +Z by default; flip to -Z

      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material) {
            obj.material.roughness = Math.max(0.86, obj.material.roughness ?? 0.86);
            obj.material.metalness = 0.0;
            obj.material.envMapIntensity = 0.35;
          }
        }
        if (obj.isBone) {
          if (obj.name.includes('RightArm')) this.bones.rightArm = obj;
          if (obj.name.includes('RightForeArm')) this.bones.rightForeArm = obj;
          if (obj.name.includes('Head')) this.bones.head = obj;
        }
      });

      const allClips = [...(xbotGltf.animations || []), ...(michelleGltf.animations || [])];
      const rawRun =
        THREE.AnimationClip.findByName(allClips, 'run') ||
        allClips.find((c) => c.name.toLowerCase().includes('run')) ||
        allClips[0];
      const rawIdle =
        THREE.AnimationClip.findByName(allClips, 'idle') ||
        allClips.find((c) => c.name.toLowerCase().includes('idle')) ||
        rawRun;

      if (targetSkin && sourceSkin && rawRun) {
        this.mixer = new THREE.AnimationMixer(targetSkin);
        const retargetOpts = {
          hip: 'mixamorigHips',
          hipInfluence: new THREE.Vector3(0, 1, 0),
          preservePosition: false,
          preserveHipPosition: false,
          names,
        };

        const retargetedRun = SkeletonUtils.retargetClip(targetSkin, sourceSkin, rawRun, retargetOpts);
        this.runAction = this.mixer.clipAction(retargetedRun);
        this.runAction.play();

        if (rawIdle) {
          const retargetedIdle = SkeletonUtils.retargetClip(targetSkin, sourceSkin, rawIdle, retargetOpts);
          this.idleAction = this.mixer.clipAction(retargetedIdle);
          this.idleAction.setEffectiveWeight(0);
          this.idleAction.play();
        }

        // Evaluate 1 tick so we can ground her feet cleanly at y = 0
        this.mixer.update(0.01);
        model.updateMatrixWorld(true);
      }

      if (this._fallback) {
        this.pivotGroup.remove(this._fallback);
        this._fallback = null;
      }
      this.pivotGroup.add(model);
      this._model = model;

      // Ground feet at y = 0 and verify upright orientation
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
      this.loaded = true;
    } catch (err) {
      console.warn('GLB runner load fallback active:', err);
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
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (size.y > 0.1) model.scale.setScalar(1.68 / size.y);
    model.rotation.y = Math.PI;
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          obj.material.roughness = Math.max(0.86, obj.material.roughness ?? 0.86);
          obj.material.metalness = 0.0;
        }
      }
    });

    this.pivotGroup.add(model);
    this._model = model;
    this.mixer = new THREE.AnimationMixer(model);

    if (gltf.animations && gltf.animations.length > 0) {
      const runClip =
        gltf.animations.find((c) => c.name.toLowerCase().includes('run')) || gltf.animations[0];
      const idleClip =
        gltf.animations.find((c) => c.name.toLowerCase().includes('idle')) || runClip;
      this.runAction = this.mixer.clipAction(runClip);
      this.idleAction = this.mixer.clipAction(idleClip);
      this.runAction.play();
      this.idleAction.setEffectiveWeight(0);
      this.idleAction.play();
    }
    this.loaded = true;
  }

  updateAnimation(dt, animState) {
    const {
      speed = 0,
      turnBlend = 0,
      waveBlend = 0,
      slopePitch = 0,
      bankAngle = 0,
    } = animState;

    this.pivotGroup.rotation.y = turnBlend * Math.PI * 0.96;
    this.pivotGroup.rotation.z = bankAngle * (1 - turnBlend);
    this.pivotGroup.rotation.x = -slopePitch * 0.35 * (1 - turnBlend);

    const freq = Math.max(0.5, speed * 2.1);
    this._stepPhase += dt * freq;
    this._wavePhase += dt * 7.2;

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
      const runWeight = 1.0 - waveBlend;
      if (this.runAction) {
        this.runAction.setEffectiveWeight(runWeight);
        this.runAction.timeScale = THREE.MathUtils.clamp(speed / 4.8, 0.55, 1.55);
      }
      if (this.idleAction) {
        this.idleAction.setEffectiveWeight(waveBlend);
      }

      this.mixer.update(dt);

      if (waveBlend > 0.05 && this.bones.rightArm && this.bones.rightForeArm) {
        this.bones.rightArm.rotation.z += waveBlend * (-1.35 + Math.sin(this._wavePhase) * 0.25);
        this.bones.rightForeArm.rotation.z += waveBlend * (-0.55 + Math.sin(this._wavePhase + 0.5) * 0.3);
      }
    } else if (this._fallback) {
      this._fallback.position.y = Math.abs(s) * 0.045 * Math.min(1, speed / 4.5);
    }

    return { stepTriggered, stepSide };
  }
}
