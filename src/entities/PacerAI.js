import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * Companion Pacer AI:
 * 1. Opening / BECKON: Starts ahead on the trail, half-turned looking back over her shoulder
 *    and beckoning the runner forward (zero jarring teleport when clicking Start).
 * 2. DISTANT_RUN: Once the user starts moving, smoothly turns forward and stays 11.5m-17.5m ahead.
 * 3. BECKON (mid-run): If the user pauses and distance exceeds effectiveBeckonLead, waits and waves again.
 */
export class PacerAI {
  constructor(character, trailSpline, callbacks = {}) {
    this.character = character;
    this.trailSpline = trailSpline;
    this.onStep = callbacks.onStep || null;
    this.onBeckonStart = callbacks.onBeckonStart || null;

    this.s = 13.5;
    this.lateralOffset = 0.25;
    this.speed = 0;
    this.state = 'BECKON'; // 'DISTANT_RUN' | 'BECKON'

    this.turnBlend = 1;
    this.waveBlend = 1;
    this._beckonNotified = true;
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

  /**
   * Places the pacer already ahead on the sunlit trail in an inviting over-the-shoulder
   * beckoning pose so the opening screen and start transition are completely seamless.
   */
  resetWaitingAheadAt(playerS) {
    this.s = playerS + 13.5;
    this.lateralOffset = 0.22;
    this.speed = 0;
    this.state = 'BECKON';
    this.turnBlend = 1;
    this.waveBlend = 1;
    this._beckonNotified = true;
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
    if (this.state === 'BECKON') {
      if (playerSpeed > 1.15 || lead < cfg.minLead + 1.0) {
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
    if (this.state === 'BECKON') {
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

    // Strictly prevent closing distance below minLead while running
    if (this.state === 'DISTANT_RUN' && this.s - playerS < cfg.minLead) {
      this.s = playerS + cfg.minLead;
    }

    // Center smoothly on the trail when running; slight natural shoulder offset while beckoning
    const targetLat = this.state === 'BECKON' ? 0.22 : 0.0;
    this.lateralOffset = THREE.MathUtils.lerp(this.lateralOffset, targetLat, Math.min(1, dt * 2.2));

    const targetTurn = this.state === 'BECKON' ? 1.0 : 0.0;
    const targetWave = this.state === 'BECKON' ? 1.0 : 0.0;
    this.turnBlend = THREE.MathUtils.lerp(this.turnBlend, targetTurn, Math.min(1, dt * 4.5));
    this.waveBlend = THREE.MathUtils.lerp(this.waveBlend, targetWave, Math.min(1, dt * 5.0));

    const sampleS = Math.max(0, this.s);
    const frame = this.trailSpline.getFrameAt(sampleS);
    const pos = frame.position.clone();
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
