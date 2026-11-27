import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * Companion Pacer AI:
 * 1. INTRO_PASS: Starts just behind/beside the player and sprints swiftly past into the sunlit forest ahead.
 * 2. DISTANT_RUN: Stays 14m-23m ahead as a crisp human guide silhouette and never closes back toward the user.
 * 3. BECKON: If user stays idle and distance exceeds beckonLead (or curve sightline), waits and waves from afar.
 */
export class PacerAI {
  constructor(character, trailSpline, callbacks = {}) {
    this.character = character;
    this.trailSpline = trailSpline;
    this.onStep = callbacks.onStep || null;
    this.onBeckonStart = callbacks.onBeckonStart || null;

    this.s = CONFIG.PACER.introStartS;
    this.lateralOffset = 0.85;
    this.speed = CONFIG.PACER.introSpeed;
    this.state = 'INTRO_PASS'; // 'INTRO_PASS' | 'DISTANT_RUN' | 'BECKON'

    this.turnBlend = 0;
    this.waveBlend = 0;
    this._beckonNotified = false;
  }

  resetNearPlayer(playerS) {
    this.s = playerS + CONFIG.PACER.idealLeadMin;
    this.lateralOffset = 0;
    this.speed = CONFIG.PACER.baseRunSpeed;
    this.state = 'DISTANT_RUN';
    this.turnBlend = 0;
    this.waveBlend = 0;
    this._beckonNotified = false;
  }

  resetIntroAt(playerS) {
    this.s = playerS + CONFIG.PACER.introStartS;
    this.lateralOffset = 0.85;
    this.speed = CONFIG.PACER.introSpeed;
    this.state = 'INTRO_PASS';
    this.turnBlend = 0;
    this.waveBlend = 0;
    this._beckonNotified = false;
  }

  update(dt, playerS, playerSpeed) {
    const cfg = CONFIG.PACER;
    const lead = this.s - playerS;

    // Inspect curvature ahead so she remains visible before sharp bends
    const aheadFrame = this.trailSpline.getFrameAt(Math.max(0, this.s + 6.0));
    const curveTightness = Math.abs(aheadFrame.curvature);
    const effectiveBeckonLead = THREE.MathUtils.clamp(
      cfg.beckonLead / (1.0 + curveTightness * 22.0 + Math.max(0, aheadFrame.pitch) * 3.0),
      15.5,
      cfg.beckonLead
    );

    // State machine
    if (this.state === 'INTRO_PASS') {
      if (lead >= cfg.idealLeadMin) {
        this.state = 'DISTANT_RUN';
      }
    } else if (this.state === 'BECKON') {
      if (playerSpeed > 1.35 || lead < cfg.resumeLead) {
        this.state = 'DISTANT_RUN';
        this._beckonNotified = false;
      }
    } else {
      if (lead >= effectiveBeckonLead && playerSpeed < 1.1) {
        this.state = 'BECKON';
        if (!this._beckonNotified) {
          this._beckonNotified = true;
          if (this.onBeckonStart) {
            this.onBeckonStart(this.character.group.position.clone());
          }
        }
      }
    }

    // Speed control
    let targetSpeed = cfg.baseRunSpeed;
    if (this.state === 'INTRO_PASS') {
      targetSpeed = Math.max(cfg.introSpeed, playerSpeed + 2.5);
    } else if (this.state === 'BECKON') {
      targetSpeed = 0;
    } else {
      if (lead < cfg.minLead) {
        targetSpeed = Math.max(cfg.baseRunSpeed, playerSpeed * 1.25 + 1.5);
      } else if (lead < cfg.idealLeadMin) {
        targetSpeed = Math.max(cfg.baseRunSpeed, playerSpeed * 1.08 + 0.6);
      } else if (lead > cfg.idealLeadMax) {
        targetSpeed = Math.max(3.4, playerSpeed * 0.94);
      } else {
        targetSpeed = Math.max(cfg.baseRunSpeed, playerSpeed * 1.03);
      }
      targetSpeed = THREE.MathUtils.clamp(targetSpeed, 0, cfg.maxRunSpeed);
    }

    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 4.0));
    this.s += this.speed * dt;

    // Once past intro, strictly prevent closing distance below minLead
    if (this.state !== 'INTRO_PASS' && this.s - playerS < cfg.minLead) {
      this.s = playerS + cfg.minLead;
    }

    // Smoothly merge lateral offset from right shoulder (+0.85m) to centerline (0)
    const targetLat = this.state === 'INTRO_PASS' && lead < 4.0 ? 0.85 : 0.0;
    this.lateralOffset = THREE.MathUtils.lerp(this.lateralOffset, targetLat, Math.min(1, dt * 2.2));

    const targetTurn = this.state === 'BECKON' ? 1.0 : 0.0;
    const targetWave = this.state === 'BECKON' ? 1.0 : 0.0;
    this.turnBlend = THREE.MathUtils.lerp(this.turnBlend, targetTurn, Math.min(1, dt * 4.5));
    this.waveBlend = THREE.MathUtils.lerp(this.waveBlend, targetWave, Math.min(1, dt * 5.0));

    // Place character on spline (clamped >= 0 for spline query, extrapolating behind s=0 if introStartS < 0)
    const sampleS = Math.max(0, this.s);
    const frame = this.trailSpline.getFrameAt(sampleS);
    const pos = frame.position.clone();
    if (this.s < 0) {
      pos.addScaledVector(frame.tangent, this.s);
    }
    pos.addScaledVector(frame.right, this.lateralOffset);

    const groundY = frame.isBridge
      ? frame.position.y + 0.08
      : frame.position.y + this.trailSpline.getTerrainHeightOffset(sampleS, this.lateralOffset, frame.biomeWeights);

    this.character.group.position.set(pos.x, groundY, pos.z);
    const yaw = Math.atan2(-frame.tangent.x, -frame.tangent.z);
    this.character.group.rotation.set(0, yaw, 0);

    const stepEvent = this.character.updateAnimation(dt, {
      speed: this.speed,
      turnBlend: this.turnBlend,
      waveBlend: this.waveBlend,
      slopePitch: frame.pitch,
      bankAngle: THREE.MathUtils.clamp(-frame.curvature * 3.5, -0.14, 0.14),
    });

    if (stepEvent.stepTriggered && this.onStep) {
      this.onStep(this.character.group.position);
    }

    return {
      s: this.s,
      lead: this.s - playerS,
      state: this.state,
      loaded: this.character.loaded,
      position: this.character.group.position,
    };
  }
}
