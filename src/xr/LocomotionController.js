import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * 6DoF WebXR HMD vertical bounce oscillation locomotion +
 * Mobile Accelerometer (DeviceMotion) walk/run cadence +
 * Desktop keyboard / Auto-Run fallbacks.
 */
export class LocomotionController {
  constructor(cameraRig, camera, trailSpline, renderer, callbacks = {}) {
    this.cameraRig = cameraRig;
    this.camera = camera;
    this.trailSpline = trailSpline;
    this.renderer = renderer;
    this.onPlayerStep = callbacks.onPlayerStep || null;
    // Off unless the runner explicitly enables XR step feedback in the UI.
    this.hapticsEnabled = false;
    this._lastHapticTime = -Infinity;
    this._nextHapticHand = 'left';
    this._failedActuators = new WeakSet();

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
    this.autoFollow = false;
    this._runStepTimer = 0;
    this._lastManualLookTime = -10;

    // Cinematic opening camera state (smoothly transitions to 1st-person on start)
    this.cinematicOpening = true;
    this._openingBlend = 1.0;
    this._openingTime = 0;

    // Mobile accelerometer locomotion state
    this.mobileMotionEnabled = false;
    this._motionListenersBound = false;
    this._gravity = new THREE.Vector3(0, -9.81, 0);
    this._gravityInit = false;
    this._prevVertAcc = 0;
    this._peakVertAcc = 0;
    this._lastMobileStepTime = 0;
    this._mobileCadenceHz = 0;
    this._mobileIntensity = 0;     // Smoothed peak vertical acceleration (m/s^2)
    this._mobileMotionEnergy = 0;  // 0..1 activity envelope
    this._mobileTargetSpeed = 0;
    this._lastMotionEventTime = -10;

    // Look mode: 'swipe' (touch/mouse drag) | 'sensor' (accelerometer/orientation)
    this.lookMode = 'swipe';
    this._sensorBaseBeta = null;
    this._sensorBaseGamma = null;
    this._sensorBaseAlpha = null;
    this._sensorYawOffset = 0;
    this._sensorPitchOffset = 0;
    this._sensorTargetYawOffset = 0;
    this._sensorTargetPitchOffset = 0;
    this._lastSensorMoveTime = -10;
    this._prevSensorBeta = null;
    this._prevSensorGamma = null;

    // Reusable math vectors (zero GC)
    this._forwardXZ = new THREE.Vector3(0, 0, -1);
    this._smoothedForwardXZ = new THREE.Vector3(0, 0, -1);
    this._tmpAcc = new THREE.Vector3();
    this._tmpGravDir = new THREE.Vector3();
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
      if (this.lookMode !== 'swipe') return;
      this._isDragging = true;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.lookMode !== 'swipe' || !this._isDragging || this.renderer.xr.isPresenting) return;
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
    window.addEventListener('pointercancel', () => {
      this._isDragging = false;
    });

    // Auto-bind motion/orientation listeners on devices that do not require explicit iOS permission
    const needsMotionPerm =
      typeof window.DeviceMotionEvent !== 'undefined' &&
      typeof window.DeviceMotionEvent.requestPermission === 'function';
    if (!needsMotionPerm) {
      this._bindSensorListeners();
    }
  }

  _bindSensorListeners() {
    if (this._motionListenersBound) return;
    this._motionListenersBound = true;

    if (typeof window.DeviceMotionEvent !== 'undefined') {
      window.addEventListener('devicemotion', (e) => this._handleDeviceMotion(e));
    }
    if (typeof window.DeviceOrientationEvent !== 'undefined') {
      window.addEventListener('deviceorientation', (e) => this._handleDeviceOrientation(e));
    }
  }

  /**
   * Request iOS 13+ sensor permissions if needed and enable mobile accelerometer running.
   */
  async enableMobileMotion() {
    try {
      if (
        typeof window.DeviceMotionEvent !== 'undefined' &&
        typeof window.DeviceMotionEvent.requestPermission === 'function'
      ) {
        const res = await window.DeviceMotionEvent.requestPermission();
        if (res !== 'granted') return false;
      }
      if (
        typeof window.DeviceOrientationEvent !== 'undefined' &&
        typeof window.DeviceOrientationEvent.requestPermission === 'function'
      ) {
        try {
          await window.DeviceOrientationEvent.requestPermission();
        } catch {
          // Orientation permission is optional for accelerometer running
        }
      }
    } catch (err) {
      console.warn('Motion sensor permission failed:', err);
      return false;
    }

    this._bindSensorListeners();
    this.mobileMotionEnabled = true;
    this._gravityInit = false;
    return true;
  }

  disableMobileMotion() {
    this.mobileMotionEnabled = false;
    this._mobileMotionEnergy = 0;
    this._mobileTargetSpeed = 0;
  }

  async toggleMobileMotion() {
    if (this.mobileMotionEnabled) {
      this.disableMobileMotion();
      return false;
    }
    return await this.enableMobileMotion();
  }

  async setLookMode(mode) {
    const next = mode === 'sensor' ? 'sensor' : 'swipe';
    if (next === 'sensor') {
      // Ensure sensor permissions & listeners are active
      try {
        if (
          typeof window.DeviceOrientationEvent !== 'undefined' &&
          typeof window.DeviceOrientationEvent.requestPermission === 'function'
        ) {
          const res = await window.DeviceOrientationEvent.requestPermission();
          if (res !== 'granted') return this.lookMode;
        }
      } catch (err) {
        console.warn('Orientation sensor permission failed:', err);
        return this.lookMode;
      }
      this._bindSensorListeners();
      this._isDragging = false;
      this._sensorBaseBeta = null;
      this._sensorBaseGamma = null;
      this._sensorBaseAlpha = null;
      this._sensorYawOffset = 0;
      this._sensorPitchOffset = 0;
      this._sensorTargetYawOffset = 0;
      this._sensorTargetPitchOffset = 0;
    } else {
      this._sensorYawOffset = 0;
      this._sensorPitchOffset = 0;
      this._sensorTargetYawOffset = 0;
      this._sensorTargetPitchOffset = 0;
    }
    this.lookMode = next;
    return this.lookMode;
  }

  async toggleLookMode() {
    return await this.setLookMode(this.lookMode === 'swipe' ? 'sensor' : 'swipe');
  }

  _handleDeviceMotion(e) {
    if (!this.mobileMotionEnabled || this.renderer.xr.isPresenting) return;

    const now = performance.now() * 0.001;
    this._lastMotionEventTime = now;

    // Prefer accelerationIncludingGravity to extract true vertical axis regardless of phone viewing tilt
    const accG = e.accelerationIncludingGravity;
    const accLin = e.acceleration;
    let vertAcc = 0;

    if (
      accG &&
      typeof accG.x === 'number' &&
      typeof accG.y === 'number' &&
      typeof accG.z === 'number'
    ) {
      this._tmpAcc.set(accG.x, accG.y, accG.z);
      if (!this._gravityInit) {
        this._gravity.copy(this._tmpAcc);
        this._gravityInit = true;
        return;
      }
      // Slow low-pass filter tracks phone tilt / gravity direction
      this._gravity.lerp(this._tmpAcc, 0.08);
      const gravLen = this._gravity.length();
      if (gravLen > 1.0) {
        this._tmpGravDir.copy(this._gravity).divideScalar(gravLen);
        this._tmpAcc.sub(this._gravity); // Linear acceleration (gravity removed)
        vertAcc = this._tmpAcc.dot(this._tmpGravDir);
      }
    } else if (accLin && typeof accLin.y === 'number') {
      vertAcc = accLin.y;
    } else {
      return;
    }

    // Also allow accelerometer tilt fallback for sensor look if deviceorientation is unavailable
    if (this.lookMode === 'sensor' && this._sensorBaseGamma === null && this._gravityInit) {
      const gx = THREE.MathUtils.clamp(this._gravity.x / 9.81, -1, 1);
      this._sensorTargetYawOffset = THREE.MathUtils.clamp(gx * 0.95, -0.85, 0.85);
    }

    // Track positive vertical impulse peak (stride impact & push-off)
    const absVert = Math.abs(vertAcc);
    if (absVert > this._peakVertAcc) {
      this._peakVertAcc = absVert;
    }

    // Detect step peak crossing (walking >= ~1.05 m/s^2, running >= ~2.8-8.0 m/s^2)
    const stepThreshold = 1.05;
    if (
      this._prevVertAcc > stepThreshold &&
      absVert < this._prevVertAcc &&
      now - this._lastMobileStepTime > 0.24
    ) {
      const period = now - this._lastMobileStepTime;
      this._lastMobileStepTime = now;

      if (period > 0.24 && period < 1.15) {
        const hz = THREE.MathUtils.clamp(1.0 / period, 0.9, 3.8);
        this._mobileCadenceHz = THREE.MathUtils.lerp(this._mobileCadenceHz || hz, hz, 0.45);
      } else {
        this._mobileCadenceHz = 1.45;
      }

      // Smooth peak amplitude (differentiates gentle walk vs brisk jog vs fast run)
      const measuredPeak = Math.min(10.0, this._peakVertAcc);
      this._mobileIntensity = THREE.MathUtils.lerp(
        this._mobileIntensity || measuredPeak,
        measuredPeak,
        0.42
      );
      this._peakVertAcc = 0;

      // Boost activity envelope
      this._mobileMotionEnergy = Math.min(1.0, this._mobileMotionEnergy + 0.55);

      if (this.onPlayerStep) {
        const proj = this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
        const speedNorm = THREE.MathUtils.clamp(this._mobileIntensity / 6.5, 0.25, 1.0);
        this.onPlayerStep(proj.isBridge ? 'wood' : 'dirt', speedNorm);
      }
    }

    this._prevVertAcc = absVert;
  }

  _handleDeviceOrientation(e) {
    if (this.lookMode !== 'sensor' || this.renderer.xr.isPresenting) return;
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;

    const beta = e.beta;   // Front-back tilt (-180..180, portrait viewing ~45..75 deg)
    const gamma = e.gamma; // Left-right tilt (-90..90)
    const now = performance.now() * 0.001;

    if (this._sensorBaseBeta === null) {
      this._sensorBaseBeta = beta;
      this._sensorBaseGamma = gamma;
      this._prevSensorBeta = beta;
      this._prevSensorGamma = gamma;
      return;
    }

    // Detect active phone rotation vs holding steady
    const dBeta = Math.abs(beta - (this._prevSensorBeta ?? beta));
    const dGamma = Math.abs(gamma - (this._prevSensorGamma ?? gamma));
    this._prevSensorBeta = beta;
    this._prevSensorGamma = gamma;

    if (dBeta > 0.35 || dGamma > 0.35) {
      this._lastSensorMoveTime = now;
    }

    // Compute relative look offsets from baseline posture
    const relGamma = THREE.MathUtils.clamp(gamma - this._sensorBaseGamma, -48, 48);
    const relBeta = THREE.MathUtils.clamp(beta - this._sensorBaseBeta, -35, 35);

    this._sensorTargetYawOffset = THREE.MathUtils.degToRad(-relGamma * 1.15);
    this._sensorTargetPitchOffset = THREE.MathUtils.degToRad(relBeta * 0.75);

    // Slowly re-center baseline when holding phone steady so gaze naturally restores to pacer
    if (now - this._lastSensorMoveTime > 0.85) {
      this._sensorBaseBeta = THREE.MathUtils.lerp(this._sensorBaseBeta, beta, 0.035);
      this._sensorBaseGamma = THREE.MathUtils.lerp(this._sensorBaseGamma, gamma, 0.035);
    }
  }

  exitCinematicOpening() {
    this.cinematicOpening = false;
  }

  warpToSplineS(targetS) {
    const frame = this.trailSpline.getFrameAt(targetS);
    this.s = targetS;
    this.lateralOffset = 0;
    this.yaw = Math.atan2(-frame.tangent.x, -frame.tangent.z);
    this.pitch = -0.04;
    const terrainY = this.trailSpline.getTerrainHeightAt(frame.position, targetS);
    this.cameraRig.position.set(frame.position.x, terrainY, frame.position.z);
    this._smoothedForwardXZ.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  setHapticsEnabled(flag) {
    this.hapticsEnabled = flag === true;
    return this.hapticsEnabled;
  }

  _pulseXRStep(now, isBridge) {
    if (!this.hapticsEnabled || !this.renderer.xr.isPresenting || now - this._lastHapticTime < 0.25) return;
    const session = this.renderer.xr.getSession?.();
    if (!session?.inputSources || (session.visibilityState && session.visibilityState !== 'visible')) return;
    let selected = null, selectedHand = '';
    for (const source of session.inputSources) {
      const gp = source.gamepad;
      if (!gp || gp.connected === false || source.hand) continue;
      const primary = gp.hapticActuators?.[0];
      const candidate = primary?.pulse && !this._failedActuators.has(primary) ? primary : gp.vibrationActuator;
      if ((!candidate?.pulse && !candidate?.playEffect) || this._failedActuators.has(candidate)) continue;
      if (!selected || source.handedness === this._nextHapticHand) {
        selected = candidate;
        selectedHand = source.handedness;
      }
    }
    if (!selected) return;
    this._lastHapticTime = now;
    this._nextHapticHand = selectedHand === 'left' ? 'right' : 'left';
    const strength = isBridge ? 0.16 : 0.10, duration = isBridge ? 18 : 12;
    try {
      // A single short pulse, alternate capable hands; no phone vibration
      // fallback and no repeated failures when an API is exposed but blocked.
      const result = typeof selected.pulse === 'function' ? selected.pulse(strength, duration)
        : selected.playEffect('dual-rumble', { duration, strongMagnitude: 0, weakMagnitude: strength });
      result?.catch?.(() => { this._failedActuators.add(selected); });
    } catch {
      this._failedActuators.add(selected);
    }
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
      this._pulseXRStep(now, isBridge);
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

  _computeMobileMotionSpeed(dt) {
    if (!this.mobileMotionEnabled) {
      this._mobileMotionEnergy = 0;
      this._mobileTargetSpeed = 0;
      return 0;
    }

    const cfg = CONFIG.LOCOMOTION;
    // Decay activity envelope when steps stop
    this._mobileMotionEnergy = Math.max(0, this._mobileMotionEnergy - dt * 0.85);
    this._mobileIntensity = Math.max(0, this._mobileIntensity - dt * 1.6);

    if (this._mobileMotionEnergy <= 0.06) {
      this._mobileTargetSpeed = 0;
      return 0;
    }

    // Map vertical acceleration potential difference (1.05..7.5 m/s^2) + cadence (1.1..3.4 Hz)
    // Walking (~1.4-2.4 m/s / 5-8.5 km/h) -> Jogging (~3.2-4.8 m/s) -> Running (~5.0-7.5 m/s)
    const ampNorm = THREE.MathUtils.clamp((this._mobileIntensity - 1.05) / 6.2, 0, 1);
    const hzNorm = THREE.MathUtils.clamp((this._mobileCadenceHz - 1.1) / 2.3, 0, 1);
    const paceMix = THREE.MathUtils.clamp(ampNorm * 0.62 + hzNorm * 0.38, 0, 1);

    const rawSpeed = THREE.MathUtils.lerp(1.45, cfg.maxSpeed, paceMix);
    const envelope = Math.min(1.0, this._mobileMotionEnergy * 1.65);
    this._mobileTargetSpeed = rawSpeed * envelope;
    return this._mobileTargetSpeed;
  }

  update(dt, pacerWorldPos = null) {
    const cfg = CONFIG.LOCOMOTION;
    const isVR = this.renderer.xr.isPresenting;

    const proj = this.trailSpline.projectToSpline(this.cameraRig.position, this.s);
    this.s = proj.s;
    this.lateralOffset = proj.lateralOffset;

    let targetSpeed = 0;
    let followTrailHeading = false;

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

      const isRunningKey = this._keys.has('KeyW') || this._keys.has('ArrowUp');
      const isSprint = this._keys.has('ShiftLeft') || this._keys.has('ShiftRight');

      this._spaceEnergy = Math.max(0, this._spaceEnergy - dt * 1.25);
      const mobileSpeed = this._computeMobileMotionSpeed(dt);

      if (this.cinematicOpening) {
        targetSpeed = 0;
      } else if (isRunningKey) {
        targetSpeed = isSprint ? cfg.desktopSprintSpeed : cfg.desktopRunSpeed;
      } else if (mobileSpeed > 0.05) {
        targetSpeed = mobileSpeed;
        followTrailHeading = true;
      } else if (this._spaceEnergy > 0.05) {
        targetSpeed = cfg.desktopRunSpeed * this._spaceEnergy;
      }

      // Smoothly restore gaze toward the pacer (only when pacer is AHEAD!) or trail horizon
      const nowSec = performance.now() * 0.001;
      const shouldRestoreGaze = this.autoFollow || this.mobileMotionEnabled || this.cinematicOpening;
      if (
        shouldRestoreGaze &&
        !this._isDragging &&
        !turningLeft &&
        !turningRight &&
        (this.cinematicOpening || nowSec - this._lastManualLookTime > 0.85)
      ) {
        let targetYaw = Math.atan2(-proj.tangent.x, -proj.tangent.z);
        let targetPitch = -0.04;

        if (pacerWorldPos) {
          const dx = pacerWorldPos.x - this.cameraRig.position.x;
          const dy = (pacerWorldPos.y + 1.15) - (this.cameraRig.position.y + cfg.eyeHeight);
          const dz = pacerWorldPos.z - this.cameraRig.position.z;
          const horizDist = Math.hypot(dx, dz);
          // Only lock onto pacer when she is clearly AHEAD along the trail (prevents 180-deg whip-around on intro pass!)
          const forwardDot = dx * proj.tangent.x + dz * proj.tangent.z;
          if (horizDist > 2.5 && forwardDot > 2.0) {
            targetYaw = Math.atan2(-dx, -dz);
            targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, horizDist), -0.45, 0.35);
          }
        }

        // Shortest-angle interpolation
        let diff = ((targetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 3.0);
        this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, Math.min(1, dt * 2.5));
      }

      // Smooth sensor look offset when in 'sensor' look mode
      if (this.lookMode === 'sensor') {
        this._sensorYawOffset = THREE.MathUtils.lerp(
          this._sensorYawOffset,
          this._sensorTargetYawOffset,
          Math.min(1, dt * 6.5)
        );
        this._sensorPitchOffset = THREE.MathUtils.lerp(
          this._sensorPitchOffset,
          this._sensorTargetPitchOffset,
          Math.min(1, dt * 6.5)
        );
      } else {
        this._sensorYawOffset = THREE.MathUtils.lerp(this._sensorYawOffset, 0, Math.min(1, dt * 8.0));
        this._sensorPitchOffset = THREE.MathUtils.lerp(this._sensorPitchOffset, 0, Math.min(1, dt * 8.0));
      }

      if (followTrailHeading) {
        this._smoothedForwardXZ
          .set(proj.tangent.x, 0, proj.tangent.z)
          .addScaledVector(proj.right, THREE.MathUtils.clamp(-proj.lateralOffset * 0.35, -0.5, 0.5))
          .normalize();
      } else {
        this._smoothedForwardXZ.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
      }

      // Cinematic opening gentle camera sway & low-angle framing, blending out smoothly on start
      this._openingTime += dt;
      const targetBlend = this.cinematicOpening ? 1.0 : 0.0;
      this._openingBlend = THREE.MathUtils.lerp(this._openingBlend, targetBlend, Math.min(1, dt * 2.6));
      const ob = this._openingBlend * this._openingBlend * (3 - 2 * this._openingBlend); // smoothstep

      const cineSwayX = Math.sin(this._openingTime * 0.34) * 0.24 * ob;
      const cineDropY = (-0.18 + Math.sin(this._openingTime * 0.52) * 0.03) * ob;
      const cineYaw = Math.sin(this._openingTime * 0.24) * 0.065 * ob;
      const cinePitch = 0.04 * ob;

      // Apply camera orientation (base pacer-centered yaw/pitch + optional sensor look + cinematic offset)
      const finalYaw = this.yaw + this._sensorYawOffset + cineYaw;
      const finalPitch = THREE.MathUtils.clamp(this.pitch + this._sensorPitchOffset + cinePitch, -1.2, 1.2);
      this._euler.set(finalPitch, finalYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(this._euler);
      const bob = this.speed > 0.4 ? Math.sin(performance.now() * 0.011) * 0.045 * (this.speed / 5.5) : 0;
      this.camera.position.set(cineSwayX, cfg.eyeHeight + bob + cineDropY, 0);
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

    // Unified desktop running cadence footsteps (W / Shift / R Auto-Run; mobile motion triggers on step peaks)
    if (!isVR && this.speed > 0.6 && !followTrailHeading) {
      const stepInterval = THREE.MathUtils.clamp(1.85 / Math.max(this.speed, 1.0), 0.22, 0.50);
      this._runStepTimer += dt;
      if (this._runStepTimer >= stepInterval) {
        this._runStepTimer = 0;
        if (this.onPlayerStep) {
          const speedNorm = THREE.MathUtils.clamp(this.speed / cfg.desktopSprintSpeed, 0.25, 1.0);
          this.onPlayerStep(proj.isBridge ? 'wood' : 'dirt', speedNorm);
        }
      }
    } else if (!followTrailHeading) {
      this._runStepTimer = 0.18;
    }

    // Advance rig along horizontal forward vector
    const moveDist = this.speed * dt;
    this.cameraRig.position.x += this._smoothedForwardXZ.x * moveDist;
    this.cameraRig.position.z += this._smoothedForwardXZ.z * moveDist;
    this.distanceKm += moveDist / 1000;

    // Soft trail-corridor guide outside ±2.3m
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
      mobileMotionEnabled: this.mobileMotionEnabled,
      lookMode: this.lookMode,
    };
  }
}
