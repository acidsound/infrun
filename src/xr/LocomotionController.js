import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * 6DoF WebXR HMD vertical bounce oscillation locomotion + Desktop / Mobile fallbacks.
 * Steers freely along the HMD's horizontal forward axis with a gentle ±2.5m soft trail guide
 * and slope-modulated pace while keeping the horizon level for VR comfort.
 */
export class LocomotionController {
  constructor(cameraRig, camera, trailSpline, renderer, callbacks = {}) {
    this.cameraRig = cameraRig;
    this.camera = camera;
    this.trailSpline = trailSpline;
    this.renderer = renderer;
    this.onPlayerStep = callbacks.onPlayerStep || null;

    this.s = 0;
    this.lateralOffset = 0;
    this.speed = 0;
    this.distanceKm = 0;
    this.yaw = 0;
    this.pitch = 0;

    // HMD bounce detection state
    this._yBaseline = CONFIG.LOCOMOTION.eyeHeight;
    this._prevDy = 0;
    this._lastTroughTime = 0;
    this._cadenceHz = 0;
    this._bounceEnergy = 0;

    // Desktop & pointer input state
    this._keys = new Set();
    this._spaceEnergy = 0;
    this._isDragging = false;
    this._lastPointer = { x: 0, y: 0 };
    this._mobileEnergy = 0;
    this.autoFollow = false;
    this._runStepTimer = 0;
    this._lastManualLookTime = -10;

    // Reusable math vectors (zero GC)
    this._forwardXZ = new THREE.Vector3(0, 0, -1);
    this._smoothedForwardXZ = new THREE.Vector3(0, 0, -1);
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');

    this._bindInputs();
    this.warpToSplineS(0);
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => {
      this._keys.add(e.code);
      if ((e.code === 'KeyR' || e.key === 'r' || e.key === 'R') && !e.repeat) {
        this.autoFollow = !this.autoFollow;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this._spaceEnergy = Math.min(1.0, this._spaceEnergy + 0.45);
        if (this.onPlayerStep) {
          const proj = this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
          this.onPlayerStep(proj.isBridge ? 'wood' : 'dirt');
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this._keys.delete(e.code);
    });

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this._isDragging = true;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this._isDragging || this.renderer.xr.isPresenting) return;
      const dx = e.clientX - this._lastPointer.x;
      const dy = e.clientY - this._lastPointer.y;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
      this.yaw -= dx * 0.0035;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.003, -1.2, 1.2);
      this._lastManualLookTime = performance.now() * 0.001;
    });

    window.addEventListener('pointerup', () => {
      this._isDragging = false;
    });

    if (typeof window.DeviceMotionEvent !== 'undefined') {
      window.addEventListener('devicemotion', (e) => {
        const ay = e.acceleration?.y;
        if (typeof ay === 'number' && Math.abs(ay) > 1.8) {
          this._mobileEnergy = Math.min(1.0, this._mobileEnergy + 0.35);
        }
      });
    }
  }

  warpToSplineS(targetS) {
    const frame = this.trailSpline.getFrameAt(targetS);
    this.s = targetS;
    this.lateralOffset = 0;
    this.yaw = Math.atan2(-frame.tangent.x, -frame.tangent.z);
    this.pitch = -0.04;
    this.cameraRig.position.set(frame.position.x, frame.position.y, frame.position.z);
    this._smoothedForwardXZ.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  _detectXRJogBounce(dt, isBridge) {
    const cfg = CONFIG.LOCOMOTION;
    const hmdY = this.camera.position.y;
    const now = performance.now() * 0.001;

    // Slow EMA posture baseline
    this._yBaseline = THREE.MathUtils.lerp(this._yBaseline, hmdY, Math.min(1, dt / 0.8));
    const dy = hmdY - this._yBaseline;

    // Detect trough crossing for rhythmic step cadence
    if (this._prevDy < -cfg.bounceThreshold && dy >= this._prevDy && now - this._lastTroughTime > 0.24) {
      const period = now - this._lastTroughTime;
      this._lastTroughTime = now;
      if (period > 0.24 && period < 0.95) {
        this._cadenceHz = THREE.MathUtils.clamp(1.0 / period, cfg.minStepHz, cfg.maxStepHz);
      } else {
        this._cadenceHz = 2.0;
      }
      this._bounceEnergy = Math.min(1.0, this._bounceEnergy + 0.55);
      if (this.onPlayerStep) {
        this.onPlayerStep(isBridge ? 'wood' : 'dirt');
      }
    }

    this._prevDy = dy;
    this._bounceEnergy = Math.max(0, this._bounceEnergy - dt * 1.1);

    if (this._bounceEnergy > 0.08) {
      const normHz = THREE.MathUtils.clamp(
        (this._cadenceHz - cfg.minStepHz) / (cfg.maxStepHz - cfg.minStepHz),
        0,
        1
      );
      return THREE.MathUtils.lerp(2.6, cfg.maxSpeed, normHz) * Math.min(1, this._bounceEnergy * 1.5);
    }
    return 0;
  }

  update(dt, pacerWorldPos = null) {
    const cfg = CONFIG.LOCOMOTION;
    const isVR = this.renderer.xr.isPresenting;

    const proj = this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
    this.s = proj.s;
    this.lateralOffset = proj.lateralOffset;

    let targetSpeed = 0;

    if (isVR) {
      // 1. WebXR 6DoF HMD vertical oscillation
      targetSpeed = this._detectXRJogBounce(dt, proj.isBridge);

      // Extract stabilized HMD horizontal forward vector
      this.camera.getWorldQuaternion(this._quat);
      this._forwardXZ.set(0, 0, -1).applyQuaternion(this._quat).setY(0);
      if (this._forwardXZ.lengthSq() > 0.001) {
        this._forwardXZ.normalize();
        this._smoothedForwardXZ.lerp(this._forwardXZ, Math.min(1, dt * 6.0)).normalize();
      }

      // Optional VR controller thumbstick fallback
      const session = this.renderer.xr.getSession();
      if (session) {
        for (const source of session.inputSources) {
          const gp = source.gamepad;
          if (gp && gp.axes && gp.axes.length >= 4) {
            const stickY = -gp.axes[3];
            if (stickY > 0.15) {
              targetSpeed = Math.max(targetSpeed, stickY * cfg.desktopRunSpeed);
            }
          }
        }
      }
    } else {
      // Desktop / Mobile controls
      const turnRate = 1.65;
      const turningLeft = this._keys.has('KeyA') || this._keys.has('ArrowLeft');
      const turningRight = this._keys.has('KeyD') || this._keys.has('ArrowRight');
      if (turningLeft) this.yaw += turnRate * dt;
      if (turningRight) this.yaw -= turnRate * dt;
      if (turningLeft || turningRight) {
        this._lastManualLookTime = performance.now() * 0.001;
      }

      // During Auto-Run, smoothly center gaze on the pacer when not manually looking around
      const nowSec = performance.now() * 0.001;
      if (
        this.autoFollow &&
        !this._isDragging &&
        !turningLeft &&
        !turningRight &&
        pacerWorldPos &&
        nowSec - this._lastManualLookTime > 0.85
      ) {
        const dx = pacerWorldPos.x - this.cameraRig.position.x;
        const dy = (pacerWorldPos.y + 1.15) - (this.cameraRig.position.y + cfg.eyeHeight);
        const dz = pacerWorldPos.z - this.cameraRig.position.z;
        const horizDist = Math.hypot(dx, dz);
        if (horizDist > 0.5) {
          const targetYaw = Math.atan2(-dx, -dz);
          const targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, horizDist), -0.45, 0.35);
          // Shortest-angle interpolation
          let diff = ((targetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * Math.min(1, dt * 3.0);
          this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, Math.min(1, dt * 2.5));
        }
      }

      const isRunningKey = this._keys.has('KeyW') || this._keys.has('ArrowUp');
      const isSprint = this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');

      this._spaceEnergy = Math.max(0, this._spaceEnergy - dt * 1.25);
      this._mobileEnergy = Math.max(0, this._mobileEnergy - dt * 1.25);

      if (isRunningKey) {
        targetSpeed = isSprint ? cfg.desktopSprintSpeed : cfg.desktopRunSpeed;
      } else if (this._spaceEnergy > 0.05 || this._mobileEnergy > 0.05) {
        targetSpeed = cfg.desktopRunSpeed * Math.max(this._spaceEnergy, this._mobileEnergy);
      }

      this._smoothedForwardXZ.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();

      // Apply camera orientation & subtle running head-bob on desktop
      this._euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(this._euler);
      const bob = this.speed > 0.4 ? Math.sin(performance.now() * 0.011) * 0.045 * (this.speed / 5.5) : 0;
      this.camera.position.set(0, cfg.eyeHeight + bob, 0);
    }

    // Auto-follow mode: follow spline & pacer automatically at 2x speed while keeping look totally free
    if (this.autoFollow) {
      const isSprint = this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');
      targetSpeed = (isSprint ? cfg.desktopSprintSpeed : cfg.desktopRunSpeed) * 2.0;

      this._smoothedForwardXZ
        .set(proj.tangent.x, 0, proj.tangent.z)
        .addScaledVector(proj.right, THREE.MathUtils.clamp(-proj.lateralOffset * 0.35, -0.5, 0.5))
        .normalize();
    }

    // Slope modulation: slightly weightier uphill, +15% breezy boost downhill
    const slopeFactor = proj.pitch < 0
      ? 1.0 + Math.min(1, Math.abs(proj.pitch) / 0.17) * cfg.downhillBoost
      : 1.0 - Math.min(1, Math.abs(proj.pitch) / 0.17) * cfg.uphillPenalty;
    targetSpeed *= slopeFactor;

    // Asymmetric velocity smoothing
    const tau = targetSpeed > this.speed ? cfg.attackTime : cfg.decayTime;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt / tau));

    // Unified desktop running cadence footsteps (W / Shift / R Auto-Run)
    if (!isVR && this.speed > 0.6) {
      const stepInterval = THREE.MathUtils.clamp(1.85 / Math.max(this.speed, 1.0), 0.22, 0.50);
      this._runStepTimer += dt;
      if (this._runStepTimer >= stepInterval) {
        this._runStepTimer = 0;
        if (this.onPlayerStep) {
          const speedNorm = THREE.MathUtils.clamp(this.speed / cfg.desktopSprintSpeed, 0.25, 1.0);
          this.onPlayerStep(proj.isBridge ? 'wood' : 'dirt', speedNorm);
        }
      }
    } else {
      this._runStepTimer = 0.18; // Ready for immediate first step when starting to run
    }

    // Advance rig along horizontal forward vector
    const moveDist = this.speed * dt;
    this.cameraRig.position.x += this._smoothedForwardXZ.x * moveDist;
    this.cameraRig.position.z += this._smoothedForwardXZ.z * moveDist;
    this.distanceKm += moveDist / 1000;

    // Soft trail-corridor guide outside ±2.5m
    const updatedProj = this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
    const softHalf = CONFIG.TRAIL.softGuideHalfWidth;
    if (Math.abs(updatedProj.lateralOffset) > softHalf && this.speed > 0.1) {
      const excess = Math.abs(updatedProj.lateralOffset) - softHalf;
      const pushDir = -Math.sign(updatedProj.lateralOffset);
      const pushAmount = Math.min(excess, excess * dt * 3.5);
      this.cameraRig.position.x += updatedProj.right.x * pushDir * pushAmount;
      this.cameraRig.position.z += updatedProj.right.z * pushDir * pushAmount;
    }

    // Horizon-level terrain elevation tracking
    const terrainY = this.trailSpline.getTerrainHeightAt(this.cameraRig.position, updatedProj.s);
    this.cameraRig.position.y = THREE.MathUtils.lerp(
      this.cameraRig.position.y,
      terrainY,
      Math.min(1, dt * 10.0)
    );

    this.s = updatedProj.s;
    this.lateralOffset = updatedProj.lateralOffset;

    return this.getState(updatedProj);
  }

  getState(cachedProj = null) {
    const proj = cachedProj || this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
    return {
      speed: this.speed,
      distanceKm: this.distanceKm,
      s: this.s,
      lateralOffset: this.lateralOffset,
      pitch: proj.pitch,
      isBridge: proj.isBridge,
      biomeWeights: proj.biomeWeights,
      worldPos: this.cameraRig.position,
      forwardXZ: this._smoothedForwardXZ,
      autoFollow: this.autoFollow,
    };
  }
}
