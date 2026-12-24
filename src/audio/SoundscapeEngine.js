import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * 10 strictly diatonic, zero-dissonance Major-key themes mixing Chillout, Synthwave, and Future Bass.
 * Every chord explicitly defines its own bass, pad voicing, arp tones, and uplifting lead tones.
 */
const THEMES = [
  {
    name: 'Golden Horizon',
    genre: 'Chillout',
    style: 'chill',
    wobbleRate: 0,
    delaySend: 0.42,
    chords: [
      { bass: 38, pad: [62, 66, 69, 73, 76], arp: [62, 66, 69, 73, 74, 73, 69, 66], lead: [74, 76, 78, 81] }, // Dmaj9
      { bass: 37, pad: [61, 64, 69, 71, 76], arp: [61, 64, 69, 71, 73, 71, 69, 64], lead: [73, 76, 81, 76] }, // Aadd9/C#
      { bass: 35, pad: [59, 62, 66, 69, 74], arp: [59, 62, 66, 69, 71, 69, 66, 62], lead: [74, 73, 71, 69] }, // Bm7
      { bass: 43, pad: [55, 62, 66, 69, 71], arp: [55, 59, 62, 66, 67, 66, 62, 59], lead: [71, 74, 78, 74] }, // Gmaj7
    ],
  },
  {
    name: 'Neon Trail Drive',
    genre: 'Synthwave',
    style: 'synthwave',
    wobbleRate: 0,
    delaySend: 0.55,
    chords: [
      { bass: 45, pad: [57, 61, 64, 68, 71], arp: [57, 61, 64, 68, 69, 68, 64, 61], lead: [73, 76, 80, 81] }, // Amaj9
      { bass: 42, pad: [54, 57, 61, 64, 69], arp: [54, 57, 61, 64, 66, 64, 61, 57], lead: [76, 73, 71, 69] }, // F#m7
      { bass: 38, pad: [62, 66, 69, 73, 76], arp: [62, 66, 69, 73, 74, 73, 69, 66], lead: [74, 76, 78, 81] }, // Dmaj9
      { bass: 40, pad: [59, 64, 66, 68, 71], arp: [59, 64, 66, 68, 71, 68, 66, 64], lead: [76, 78, 80, 76] }, // Eadd9
    ],
  },
  {
    name: 'Prism Bloom',
    genre: 'Future Bass',
    style: 'future_bass',
    wobbleRate: 3, // Triplet wobble!
    delaySend: 0.52,
    chords: [
      { bass: 41, pad: [60, 65, 69, 72, 74], arp: [65, 69, 72, 74, 77, 74, 72, 69], lead: [77, 79, 81, 84] }, // Fmaj9
      { bass: 43, pad: [62, 67, 71, 74, 76], arp: [67, 71, 74, 76, 79, 76, 74, 71], lead: [79, 81, 83, 79] }, // G6
      { bass: 45, pad: [60, 64, 69, 72, 76], arp: [64, 69, 72, 76, 77, 76, 72, 69], lead: [81, 79, 76, 72] }, // Am7
      { bass: 36, pad: [60, 64, 67, 71, 74], arp: [60, 64, 67, 71, 72, 71, 67, 64], lead: [76, 79, 83, 79] }, // Cmaj9
    ],
  },
  {
    name: 'Alpine Breeze',
    genre: 'Chillout',
    style: 'chill',
    wobbleRate: 0,
    delaySend: 0.62,
    chords: [
      { bass: 43, pad: [59, 62, 66, 67, 71], arp: [62, 66, 67, 71, 74, 71, 67, 66], lead: [74, 78, 79, 83] }, // Gmaj7
      { bass: 40, pad: [59, 62, 64, 67, 71], arp: [59, 62, 64, 67, 71, 67, 64, 62], lead: [76, 74, 71, 67] }, // Em7
      { bass: 36, pad: [60, 64, 67, 71, 74], arp: [60, 64, 67, 71, 72, 71, 67, 64], lead: [72, 76, 79, 76] }, // Cmaj9
      { bass: 38, pad: [62, 66, 69, 71, 74], arp: [62, 66, 69, 71, 74, 71, 69, 66], lead: [74, 76, 78, 74] }, // D6
    ],
  },
  {
    name: 'Starlight Velocity',
    genre: 'Uplifting Synthwave',
    style: 'uplifting',
    wobbleRate: 2,
    delaySend: 0.58,
    chords: [
      { bass: 36, pad: [60, 64, 67, 71, 74], arp: [60, 64, 67, 71, 72, 76, 79, 76], lead: [76, 79, 83, 84] }, // Cmaj9
      { bass: 43, pad: [59, 62, 67, 71, 74], arp: [59, 62, 67, 71, 74, 79, 74, 71], lead: [79, 83, 86, 83] }, // Gmaj7
      { bass: 45, pad: [60, 64, 67, 69, 72], arp: [60, 64, 67, 69, 72, 76, 72, 69], lead: [81, 79, 76, 72] }, // Am7
      { bass: 41, pad: [60, 65, 69, 72, 76], arp: [60, 65, 69, 72, 76, 77, 76, 72], lead: [77, 81, 84, 81] }, // Fmaj7
    ],
  },
  {
    name: 'Velvet Wobble',
    genre: 'Future Bass',
    style: 'future_bass',
    wobbleRate: 4, // Fast 16th wobble!
    delaySend: 0.50,
    chords: [
      { bass: 39, pad: [63, 67, 70, 74, 77], arp: [63, 67, 70, 74, 75, 74, 70, 67], lead: [75, 77, 79, 82] }, // Ebmaj9
      { bass: 46, pad: [62, 65, 70, 72, 77], arp: [62, 65, 70, 72, 74, 72, 70, 65], lead: [77, 79, 82, 77] }, // Bbadd9
      { bass: 36, pad: [60, 63, 67, 70, 74], arp: [60, 63, 67, 70, 72, 70, 67, 63], lead: [75, 74, 72, 70] }, // Cm9
      { bass: 44, pad: [60, 63, 68, 72, 75], arp: [60, 63, 68, 72, 75, 72, 68, 63], lead: [75, 79, 80, 79] }, // Abmaj7
    ],
  },
  {
    name: 'Amber Afterglow',
    genre: 'Chillwave',
    style: 'chill',
    wobbleRate: 1.5,
    delaySend: 0.64,
    chords: [
      { bass: 46, pad: [58, 62, 65, 69, 72], arp: [58, 62, 65, 69, 70, 69, 65, 62], lead: [74, 77, 81, 82] }, // Bbmaj9
      { bass: 43, pad: [58, 62, 65, 67, 70], arp: [58, 62, 65, 67, 70, 67, 65, 62], lead: [77, 74, 72, 70] }, // Gm7
      { bass: 39, pad: [63, 67, 70, 74, 77], arp: [63, 67, 70, 74, 75, 74, 70, 67], lead: [75, 77, 79, 75] }, // Ebmaj9
      { bass: 41, pad: [60, 65, 69, 72, 74], arp: [60, 65, 69, 72, 74, 72, 69, 65], lead: [77, 79, 81, 77] }, // F6
    ],
  },
  {
    name: 'Solaris Surge',
    genre: 'Uplifting Future Bass',
    style: 'uplifting',
    wobbleRate: 3,
    delaySend: 0.56,
    chords: [
      { bass: 40, pad: [64, 68, 71, 75, 78], arp: [64, 68, 71, 75, 76, 75, 71, 68], lead: [76, 78, 80, 83] }, // Emaj9
      { bass: 47, pad: [63, 66, 71, 73, 78], arp: [63, 66, 71, 73, 75, 73, 71, 66], lead: [78, 80, 83, 78] }, // Badd9
      { bass: 37, pad: [61, 64, 68, 71, 75], arp: [61, 64, 68, 71, 73, 71, 68, 64], lead: [76, 75, 73, 71] }, // C#m9
      { bass: 45, pad: [61, 64, 69, 73, 76], arp: [61, 64, 69, 73, 76, 73, 69, 64], lead: [76, 80, 81, 80] }, // Amaj7
    ],
  },
  {
    name: 'Mist & Pine',
    genre: 'Ambient Chill',
    style: 'chill',
    wobbleRate: 0,
    delaySend: 0.70,
    chords: [
      { bass: 38, pad: [62, 66, 69, 71, 74], arp: [62, 66, 69, 71, 74, 78, 74, 71], lead: [78, 76, 74, 71] }, // D6
      { bass: 42, pad: [57, 61, 64, 66, 69], arp: [57, 61, 64, 66, 69, 73, 69, 66], lead: [73, 76, 78, 76] }, // F#m7
      { bass: 43, pad: [59, 62, 66, 69, 71], arp: [59, 62, 66, 69, 71, 74, 71, 69], lead: [74, 78, 81, 78] }, // Gmaj7
      { bass: 45, pad: [61, 64, 66, 69, 73], arp: [61, 64, 66, 69, 73, 76, 73, 69], lead: [76, 78, 81, 76] }, // A6
    ],
  },
  {
    name: 'Horizon Finale',
    genre: 'Synthwave / Future Bass',
    style: 'uplifting',
    wobbleRate: 2.5,
    delaySend: 0.60,
    chords: [
      { bass: 43, pad: [62, 66, 67, 71, 74], arp: [62, 66, 67, 71, 74, 78, 79, 74], lead: [79, 81, 83, 86] }, // Gmaj9
      { bass: 38, pad: [62, 66, 69, 73, 76], arp: [62, 66, 69, 73, 74, 78, 74, 73], lead: [81, 79, 78, 74] }, // Dmaj9
      { bass: 40, pad: [59, 62, 64, 67, 71], arp: [59, 62, 64, 67, 71, 74, 71, 67], lead: [76, 79, 83, 79] }, // Em7
      { bass: 36, pad: [60, 64, 67, 71, 74], arp: [60, 64, 67, 71, 72, 76, 72, 71], lead: [79, 81, 83, 79] }, // Cmaj9
    ],
  },
];

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeSaturationCurve(amount = 18) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * 10-Theme Multi-Genre Procedural Audio Engine (Chillout + Synthwave + Future Bass):
 * - Zero-dissonance diatonic Major-key themes with smooth DJ-style filter/gain crossfades
 * - Bold LFO Wobble Future Bass supersaws, Uplifting leads, and Stereo Ping-Pong Delay
 * - Hard-hitting TR-909 Kick & Driving Electric Bass
 * - Independent realistic running footsteps bus (footstepBus) + Nature soundscape
 */
export class SoundscapeEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.musicEnabled = true;
    this.customAudioActive = false;

    this.bpm = CONFIG.AUDIO.bpm;
    this._stepIndex = 0;
    this._barInTheme = 0;
    this._barsPerTheme = 56; // ~2 minutes (120s) per theme at 112 BPM
    this._themeIndex = 0;
    this._currentChord = THEMES[0].chords[0];

    this._nextNoteTime = 0;
    this._timerId = null;
    this._enableRequest = 0;

    this._speedNorm = 0;
    this._beatPulse = 0;
    this._bassEnergy = 0;
    this._stepSideToggle = 1;

    // Share one spatializer across all events from the single moving pacer.
    this._audioRank = 0;
    this._ear = new THREE.Vector3();
    this._source = new THREE.Vector3();
    this._relative = new THREE.Vector3();
    this._sample = new THREE.Vector3();
    this._inverseHead = new THREE.Quaternion();
    this._nextSpatialAt = -1;
    this._nextOcclusionAt = -1;
    this._nextNatureAt = -1;
    this._riverSource = new THREE.Vector3();
    this._riverRelative = new THREE.Vector3();
    this._blocked = 0;

    this._customAudioEl = null;
    this._customSource = null;
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    // Leave headroom for overlapping footsteps, ambience and the music tail.
    // A compressor reduces short peaks, not a true brick-wall limiter.
    this._peakGuard = this.ctx.createDynamicsCompressor();
    this._peakGuard.threshold.value = -6;
    this._peakGuard.knee.value = 6;
    this._peakGuard.ratio.value = 10;
    this._peakGuard.attack.value = 0.003;
    this._peakGuard.release.value = 0.14;
    this.masterGain.connect(this._peakGuard).connect(this.ctx.destination);

    // Music master bus with transition low-pass filter for silky crossfades between themes
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.78; // Existing theme-transition envelope.

    this.transitionFilter = this.ctx.createBiquadFilter();
    this.transitionFilter.type = 'lowpass';
    this.transitionFilter.frequency.value = 18000;
    this.transitionFilter.Q.value = 1.1;

    // A scheduled theme sweep must never undo a user's music mute.
    this._proceduralGate = this.ctx.createGain();
    this._proceduralGate.gain.value = this.musicEnabled && !this.customAudioActive ? 1 : 0;
    this.musicBus.connect(this.transitionFilter).connect(this._proceduralGate).connect(this.masterGain);

    this.padSidechainBus = this.ctx.createGain();
    this.padSidechainBus.gain.value = 1.0;
    this.padSidechainBus.connect(this.musicBus);

    // Stereo Ping-Pong Delay Send Bus (dotted-8th stereo echo!)
    this._setupPingPongDelay();

    this.customBus = this.ctx.createGain();
    this.customBus.gain.value = 0.0;
    this.customBus.connect(this.masterGain);

    // Dedicated footstep bus (independent from music!)
    this.footstepBus = this.ctx.createGain();
    this.footstepBus.gain.value = 0.95;
    this.footstepBus.connect(this.masterGain);
    // Keep the bridge (wood) sound unchanged. Color the existing dirt sample
    // by the visible loose/soft ground; no new footsteps are synthesized.
    this._dirtStepEQ = this.ctx.createBiquadFilter();
    this._dirtStepEQ.type = 'highshelf';
    this._dirtStepEQ.frequency.value = 1650;
    this._dirtStepEQ.gain.value = 0;
    this._dirtStepEQ.connect(this.footstepBus);

    // Nature ambience bus
    this.natureBus = this.ctx.createGain();
    this.natureBus.gain.value = 0.55;
    this.natureBus.connect(this.masterGain);

    this._setupPacerRoute();
    this._satCurve = makeSaturationCurve(22);
    this._buildNoiseBuffer();
    this._setupNatureLayers();
  }

  _setupPingPongDelay() {
    const beatSec = 60 / this.bpm;
    const dottedEighth = beatSec * 0.75;

    this.delaySendBus = this.ctx.createGain();
    this.delaySendBus.gain.value = 0.52;

    const delayL = this.ctx.createDelay(2.0);
    const delayR = this.ctx.createDelay(2.0);
    delayL.delayTime.value = dottedEighth;
    delayR.delayTime.value = dottedEighth;

    const fbL = this.ctx.createGain();
    const fbR = this.ctx.createGain();
    fbL.gain.value = 0.44;
    fbR.gain.value = 0.44;

    const dampFilter = this.ctx.createBiquadFilter();
    dampFilter.type = 'lowpass';
    dampFilter.frequency.value = 2600;

    const merger = this.ctx.createChannelMerger(2);
    const delayOut = this.ctx.createGain();
    delayOut.gain.value = 0.65;

    // Ping-Pong routing: send -> delayL -> delayR -> dampFilter -> delayL
    this.delaySendBus.connect(delayL);
    delayL.connect(delayR);
    delayR.connect(dampFilter);
    dampFilter.connect(fbL).connect(delayL);
    delayL.connect(fbR).connect(delayR);

    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);
    merger.connect(delayOut).connect(this.musicBus);
  }

  _buildNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    this._noiseBuffer = this.ctx.createBuffer(1, len, sr);
    const data = this._noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
    }
  }

  _setupNatureLayers() {
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this._noiseBuffer;
    windSrc.loop = true;
    this._windFilter = this.ctx.createBiquadFilter();
    this._windFilter.type = 'bandpass';
    this._windFilter.frequency.value = 380;
    this._windFilter.Q.value = 0.7;
    this._windGain = this.ctx.createGain();
    this._windGain.gain.value = 0.16;
    windSrc.connect(this._windFilter).connect(this._windGain).connect(this.natureBus);
    windSrc.start();

    const creekSrc = this.ctx.createBufferSource();
    creekSrc.buffer = this._noiseBuffer;
    creekSrc.loop = true;
    const creekFilter = this.ctx.createBiquadFilter();
    creekFilter.type = 'bandpass';
    creekFilter.frequency.value = 1150;
    creekFilter.Q.value = 1.2;
    this._creekGain = this.ctx.createGain();
    this._creekGain.gain.value = 0.0;
    const ctx = this.ctx;
    this._riverPanner = ctx.createPanner?.() || ctx.createStereoPanner?.() || ctx.createGain();
    this._riverNative3d = 'distanceModel' in this._riverPanner;
    if (this._riverNative3d) {
      this._riverPanner.distanceModel = 'inverse';
      this._riverPanner.refDistance = 8;
      this._riverPanner.maxDistance = 64;
      this._riverPanner.rolloffFactor = 0.3;
    }
    this._riverDistance = ctx.createGain();
    creekSrc.connect(creekFilter).connect(this._creekGain).connect(this._riverPanner)
      .connect(this._riverDistance).connect(this.natureBus);
    this._selectSpatialModel();
    // Different read heads over the existing shared sample prevent synchronized
    // wind/river texture. Wind remains a diffuse, listener-centered bed.
    creekSrc.start(0, Math.min(0.73, Math.max(0, this._noiseBuffer.duration - 0.01)));
  }

  isEnabled() {
    return this.enabled;
  }

  isMusicEnabled() {
    return this.musicEnabled;
  }

  getCurrentTheme() {
    const t = THEMES[this._themeIndex];
    return { index: this._themeIndex, name: t.name, genre: t.genre, total: THEMES.length };
  }

  nextTheme() {
    this._themeIndex = (this._themeIndex + 1) % THEMES.length;
    this._barInTheme = 0;
    this._currentChord = THEMES[this._themeIndex].chords[0];
    if (this.ctx && this.enabled && this.musicEnabled && !this.customAudioActive) {
      this._triggerThemeCrossfadeSweep(this.ctx.currentTime);
    }
    return this.getCurrentTheme();
  }

  _triggerThemeCrossfadeSweep(time) {
    // Smooth DJ-style low-pass filter sweep + gain crossfade into the ping-pong delay tail (zero key clash!)
    this.transitionFilter.frequency.cancelScheduledValues(time);
    this.transitionFilter.frequency.setValueAtTime(14000, time);
    this.transitionFilter.frequency.exponentialRampToValueAtTime(650, time + 0.55);
    this.transitionFilter.frequency.exponentialRampToValueAtTime(16000, time + 2.2);

    this.musicBus.gain.cancelScheduledValues(time);
    this.musicBus.gain.setValueAtTime(0.78, time);
    this.musicBus.gain.linearRampToValueAtTime(0.32, time + 0.55);
    this.musicBus.gain.linearRampToValueAtTime(0.78, time + 2.1);
  }

  /**
   * Silently prime and resume AudioContext inside a user gesture so
   * later accelerometer/jogging auto-start is never blocked by autoplay policy.
   */
  unlock() {
    try {
      this._ensureContext();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore if called before a valid user gesture
    }
  }

  async toggle() {
    await this.setEnabled(!this.enabled);
    return this.enabled;
  }

  async setEnabled(flag, fadeTimeSec = 0.08) {
    this._ensureContext();
    const request = ++this._enableRequest;
    if (flag && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (request !== this._enableRequest) return;
    this.enabled = flag;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(flag ? CONFIG.AUDIO.masterVolume : 0, now, fadeTimeSec);

    if (flag) {
      // Gentle low-pass bloom when fading in naturally on run start
      if (fadeTimeSec >= 0.4 && this.transitionFilter) {
        this.transitionFilter.frequency.cancelScheduledValues(now);
        this.transitionFilter.frequency.setValueAtTime(750, now);
        this.transitionFilter.frequency.exponentialRampToValueAtTime(18000, now + 1.8);
      }
      if (this.musicEnabled && this.customAudioActive && this._customAudioEl) {
        this._customAudioEl.play().catch(() => {});
      }
    } else if (this._customAudioEl) {
      this._customAudioEl.pause();
    }
    this._syncScheduler();
  }

  _syncScheduler() {
    const shouldRun = this.enabled && this.musicEnabled && !this.customAudioActive;
    if (!shouldRun) {
      if (this._timerId !== null) clearInterval(this._timerId);
      this._timerId = null;
      this._beatPulse = this._bassEnergy = 0;
    } else if (this._timerId === null) {
      this._nextNoteTime = this.ctx.currentTime + 0.05;
      this._timerId = setInterval(() => this._scheduler(), 25);
    }
  }

  _setMusicGate(active) {
    const now = this.ctx.currentTime;
    this._proceduralGate.gain.cancelScheduledValues(now);
    this._proceduralGate.gain.setTargetAtTime(active ? 1 : 0, now, 0.12);
  }

  toggleMusic() {
    this.setMusicEnabled(!this.musicEnabled);
    return this.musicEnabled;
  }

  setMusicEnabled(flag) {
    this.musicEnabled = flag;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.customAudioActive) {
      this.customBus.gain.setTargetAtTime(flag ? 0.85 : 0.0, now, 0.12);
      if (this._customAudioEl) {
        if (flag && this.enabled) this._customAudioEl.play().catch(() => {});
        else this._customAudioEl.pause();
      }
    }
    this._setMusicGate(flag && !this.customAudioActive);
    this._syncScheduler();
  }

  async loadCustomAudioFile(file) {
    this._ensureContext();
    if (this._customAudioEl) {
      this._customAudioEl.pause();
      URL.revokeObjectURL(this._customAudioEl.src);
    } else {
      this._customAudioEl = new Audio();
      this._customAudioEl.loop = true;
      this._customAudioEl.crossOrigin = 'anonymous';
      this._customSource = this.ctx.createMediaElementSource(this._customAudioEl);
      this._customSource.connect(this.customBus);
    }

    this._customAudioEl.src = URL.createObjectURL(file);
    this.customAudioActive = true;
    const now = this.ctx.currentTime;
    this._setMusicGate(false);
    this.customBus.gain.setTargetAtTime(this.musicEnabled ? 0.85 : 0.0, now, 0.25);
    this._syncScheduler();

    if (!this.enabled) {
      await this.setEnabled(true);
    } else if (this.musicEnabled) {
      await this._customAudioEl.play().catch(() => {});
    }
  }

  useProceduralMusic() {
    if (!this.ctx) return;
    this.customAudioActive = false;
    if (this._customAudioEl) this._customAudioEl.pause();
    const now = this.ctx.currentTime;
    this.customBus.gain.setTargetAtTime(0.0, now, 0.25);
    this._setMusicGate(this.musicEnabled);
    this._syncScheduler();
  }

  _scheduler() {
    if (!this.enabled || !this.musicEnabled || this.customAudioActive ||
      !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const secPer16th = 60 / this.bpm / 4;
    if (!Number.isFinite(secPer16th) || secPer16th <= 0) return;
    // Background-tab throttling or a suspended context can make the next
    // event stale. Re-anchor the existing sequence instead of playing a
    // backlog of missed notes/automation all at once.
    if (!Number.isFinite(this._nextNoteTime) || this._nextNoteTime < now) {
      this._nextNoteTime = now + 0.05;
    }
    // Fixed work budget even at an invalidly high caller-provided tempo.
    for (let n = 0; n < 8 && this._nextNoteTime < now + 0.14; n++) {
      this._scheduleStep(this._stepIndex, this._nextNoteTime);
      this._nextNoteTime += secPer16th;
      this._stepIndex = (this._stepIndex + 1) % 16;
    }
  }

  _scheduleStep(stepInBar, time) {
    if (this.customAudioActive || !this.musicEnabled) return;

    // Bar boundary: advance bar & smoothly crossfade to next theme every 8 bars
    if (stepInBar === 0) {
      this._barInTheme++;
      if (this._barInTheme > this._barsPerTheme) {
        this._barInTheme = 1;
        this._themeIndex = (this._themeIndex + 1) % THEMES.length;
        this._triggerThemeCrossfadeSweep(time);
      } else if (this._barInTheme === this._barsPerTheme) {
        // Pre-transition gentle filter swell on the final bar before crossfade
        this.transitionFilter.frequency.setTargetAtTime(4200, time, 0.45);
      }
    }

    const theme = THEMES[this._themeIndex];
    const barIdx = Math.max(0, this._barInTheme - 1);
    const chord = theme.chords[barIdx % theme.chords.length];
    this._currentChord = chord;
    const beatSec = 60 / this.bpm;
    this.delaySendBus.gain.setTargetAtTime(theme.delaySend, time, 0.2);

    // 1. Hard-hitting TR-909 Kick (4-on-floor for synthwave/uplifting, syncopated punch for Future Bass)
    let playKick = stepInBar % 4 === 0;
    if (theme.style === 'future_bass') {
      playKick = stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14;
    } else if (theme.style === 'chill' && barIdx % 4 === 3) {
      playKick = stepInBar === 0 || stepInBar === 8 || stepInBar === 12;
    }

    if (playKick) {
      this._trigger909Kick(time);
      this._beatPulse = 1.0;

      // Real kick-triggered sidechain pumping
      this.padSidechainBus.gain.cancelScheduledValues(time);
      this.padSidechainBus.gain.setValueAtTime(theme.style === 'future_bass' ? 0.18 : 0.32, time);
      this.padSidechainBus.gain.exponentialRampToValueAtTime(1.0, time + 0.28);
    }

    // 2. Chords: Warm Pads OR Future Bass LFO Wobble Supersaws!
    if (stepInBar === 0) {
      if (theme.wobbleRate > 0) {
        this._triggerWobbleSupersaw(chord.pad, time, beatSec * 3.9, theme.wobbleRate);
      } else {
        this._triggerWarmPad(chord.pad, time, beatSec * 3.9);
      }
    }

    // 3. Driving Electric Bass (tailored per genre!)
    let bassPattern;
    if (theme.style === 'synthwave' || theme.style === 'uplifting') {
      bassPattern = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0];
    } else if (theme.style === 'future_bass') {
      bassPattern = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
    } else {
      bassPattern = [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0];
    }

    if (bassPattern[stepInBar]) {
      const octaveJump = stepInBar === 6 || stepInBar === 14 ? 12 : 0;
      const dur = theme.style === 'future_bass' ? 0.42 : 0.18;
      this._triggerElectricBass(midiToFreq(chord.bass + octaveJump), time, dur);
      this._bassEnergy = 1.0;
    }

    // 4. Chord-Locked Shimmering Arpeggios into Stereo Ping-Pong Delay
    const playArp =
      theme.style === 'synthwave' || theme.style === 'uplifting'
        ? stepInBar % 2 === 0 || (barIdx >= 4 && stepInBar % 4 === 3)
        : stepInBar % 2 === 0;
    if (playArp) {
      const note = chord.arp[stepInBar % chord.arp.length];
      this._triggerSynthArp(midiToFreq(note), time, 0.068 + this._speedNorm * 0.055, theme.delaySend);
    }

    // 5. Uplifting Delayed Melody Lead (natural song arc across the 56-bar ~2-minute theme)
    const inLeadSection = (barIdx >= 16 && barIdx < 28) || (barIdx >= 36 && barIdx < 52);
    if ((inLeadSection || theme.style === 'uplifting') && barIdx >= 8 && stepInBar % 4 === 2) {
      const leadIdx = Math.floor(stepInBar / 4) % chord.lead.length;
      const leadMidi = chord.lead[leadIdx];
      this._triggerUpliftingLead(midiToFreq(leadMidi), time, beatSec * 0.85, theme.delaySend);
    }

    // 6. 909 Snare / Clap & Rolling Hats
    if (theme.style === 'future_bass') {
      if (stepInBar === 8) this._trigger909Snare(time, 0.24); // Half-time Future Bass snare
      if (stepInBar % 2 === 1 || stepInBar >= 12) {
        this._trigger909Hat(time, stepInBar >= 12 ? 0.048 : 0.032); // Snappy trap hat roll
      }
    } else {
      if (stepInBar === 4 || stepInBar === 12) this._trigger909Snare(time, 0.18);
      if (stepInBar % 2 === 1) this._trigger909Hat(time, stepInBar % 4 === 2 ? 0.065 : 0.035);
    }
  }

  _trigger909Kick(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._satCurve;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(185, time);
    osc.frequency.exponentialRampToValueAtTime(54, time + 0.045);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.34);

    gain.gain.setValueAtTime(0.95, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.38);

    osc.connect(shaper).connect(gain).connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.4);

    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1800, time);
    clickOsc.frequency.exponentialRampToValueAtTime(220, time + 0.018);
    clickGain.gain.setValueAtTime(0.30, time);
    clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.022);
    clickOsc.connect(clickGain).connect(this.musicBus);
    clickOsc.start(time);
    clickOsc.stop(time + 0.025);
  }

  _triggerElectricBass(freq, time, dur) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const shaper = this.ctx.createWaveShaper();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.0, time);

    filter.type = 'lowpass';
    filter.Q.value = 3.4;
    const peakCut = 1150 + this._speedNorm * 900;
    filter.frequency.setValueAtTime(peakCut, time);
    filter.frequency.exponentialRampToValueAtTime(180, time + dur);

    shaper.curve = this._satCurve;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.42, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(shaper).connect(gain).connect(this.musicBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  _triggerWarmPad(midiNotes, time, dur) {
    for (const midi of midiNotes) {
      const freq = midiToFreq(midi);
      for (const detune of [-7, 7]) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.value = detune;

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(980 + this._speedNorm * 650, time);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.034, time + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

        osc.connect(filter).connect(gain).connect(this.padSidechainBus);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    }
  }

  /**
   * Future Bass LFO-modulated Wobble Supersaw Chords!
   */
  _triggerWobbleSupersaw(midiNotes, time, dur, wobbleRate) {
    const chordFilter = this.ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.Q.value = 3.8;
    chordFilter.frequency.setValueAtTime(1450, time);

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime((this.bpm / 60) * wobbleRate, time);
    lfoGain.gain.setValueAtTime(1150, time);
    lfo.connect(lfoGain).connect(chordFilter.frequency);
    lfo.start(time);
    lfo.stop(time + dur + 0.05);

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, time);
    chordGain.gain.linearRampToValueAtTime(0.24, time + 0.08);
    chordGain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    chordFilter.connect(chordGain);
    chordGain.connect(this.padSidechainBus);
    chordGain.connect(this.delaySendBus);

    for (const midi of midiNotes) {
      const freq = midiToFreq(midi);
      for (const detune of [-14, 0, 14]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.value = detune;
        const voiceGain = this.ctx.createGain();
        voiceGain.gain.value = 0.075;
        osc.connect(voiceGain).connect(chordFilter);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    }
  }

  _triggerSynthArp(freq, time, amp, delayAmount = 0.5) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400 + this._speedNorm * 1500, time);
    filter.frequency.exponentialRampToValueAtTime(620, time + 0.16);

    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

    osc.connect(filter).connect(gain);
    gain.connect(this.padSidechainBus);

    const dSend = this.ctx.createGain();
    dSend.gain.value = delayAmount;
    gain.connect(dSend).connect(this.delaySendBus);

    osc.start(time);
    osc.stop(time + 0.2);
  }

  _triggerUpliftingLead(freq, time, dur, delayAmount = 0.65) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.value = -9;
    osc2.detune.value = 9;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, time);
    filter.frequency.exponentialRampToValueAtTime(3400, time + 0.12);
    filter.frequency.exponentialRampToValueAtTime(950, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.058, time + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.padSidechainBus);

    const dSend = this.ctx.createGain();
    dSend.gain.value = delayAmount;
    gain.connect(dSend).connect(this.delaySendBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.04);
    osc2.stop(time + dur + 0.04);
  }

  _trigger909Snare(time, amp = 0.18) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1100;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    src.connect(filter).connect(gain).connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.18);
  }

  _trigger909Hat(time, amp) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
    src.connect(filter).connect(gain).connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.06);
  }

  triggerPlayerStep(surfaceType = 'dirt', speedNorm = 0.65) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const intensity = THREE.MathUtils.clamp(0.45 + speedNorm * 0.55, 0.4, 1.0);
    const pitchJitter = 0.92 + Math.random() * 0.16;

    this._stepSideToggle *= -1;
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = this._stepSideToggle * 0.16;
    panner.connect(surfaceType === 'wood' ? this.footstepBus : this._dirtStepEQ);

    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'sine';
    const startHz = (surfaceType === 'wood' ? 165 : 115) * pitchJitter;
    const endHz = (surfaceType === 'wood' ? 72 : 44) * pitchJitter;
    thudOsc.frequency.setValueAtTime(startHz, now);
    thudOsc.frequency.exponentialRampToValueAtTime(endHz, now + 0.065);

    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime((surfaceType === 'wood' ? 0.36 : 0.28) * intensity, now + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    thudOsc.connect(thudGain).connect(panner);
    thudOsc.start(now);
    thudOsc.stop(now + 0.09);

    const scuffSrc = this.ctx.createBufferSource();
    scuffSrc.buffer = this._noiseBuffer;
    scuffSrc.playbackRate.value = pitchJitter;

    const scuffFilter = this.ctx.createBiquadFilter();
    scuffFilter.type = 'bandpass';
    scuffFilter.frequency.value = (surfaceType === 'wood' ? 680 : 1450) * pitchJitter;
    scuffFilter.Q.value = surfaceType === 'wood' ? 2.2 : 0.95;

    const scuffGain = this.ctx.createGain();
    scuffGain.gain.setValueAtTime(0.001, now);
    scuffGain.gain.linearRampToValueAtTime((surfaceType === 'wood' ? 0.22 : 0.26) * intensity, now + 0.012);
    scuffGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    scuffSrc.connect(scuffFilter).connect(scuffGain).connect(panner);
    scuffSrc.start(now, Math.random() * 0.8, 0.11);
  }

  setQuality(profile) {
    this._audioRank = THREE.MathUtils.clamp(profile?.rank ?? 0, 0, 3);
    this._nextSpatialAt = this._nextOcclusionAt = this._nextNatureAt = -1;
    this._blocked = 0;
    if (!this._pacerPanner) return;
    this._selectSpatialModel();
    if (this._audioRank >= 2) this._ensureReflectionReturn();
    else if (this._reflectionSend) this._reflectionSend.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
  }

  _setupPacerRoute() {
    const ctx = this.ctx;
    this._pacerEQ = ctx.createBiquadFilter();
    this._pacerEQ.type = 'lowpass';
    this._pacerEQ.frequency.value = Math.min(18000, ctx.sampleRate * 0.47);
    this._pacerEQ.Q.value = 0.707;
    // Default AudioListener stays at the origin facing -Z. Transform into
    // head space instead of changing the listener for other buses or apps.
    this._pacerPanner = ctx.createPanner?.() || ctx.createStereoPanner?.() || ctx.createGain();
    this._native3d = 'distanceModel' in this._pacerPanner;
    if (this._native3d) {
      this._pacerPanner.distanceModel = 'inverse';
      this._pacerPanner.refDistance = 4;
      this._pacerPanner.maxDistance = 80;
      this._pacerPanner.rolloffFactor = 0.58;
    }
    this._distanceGain = ctx.createGain(); // attenuation only when native 3D is unavailable
    this._pacerEQ.connect(this._pacerPanner).connect(this._distanceGain).connect(this.footstepBus);
    this._beckonLevel = ctx.createGain();
    this._beckonLevel.gain.value = this.natureBus.gain.value / this.footstepBus.gain.value;
    this._beckonLevel.connect(this._pacerEQ);
    this._selectSpatialModel();
    if (this._audioRank >= 2) this._ensureReflectionReturn();
  }

  _selectSpatialModel() {
    for (const [node, native3d, hrtf] of [
      [this._pacerPanner, this._native3d, this._audioRank >= 1],
      [this._riverPanner, this._riverNative3d, this._audioRank >= 2],
    ]) {
      if (!native3d || !node) continue;
      try {
        node.panningModel = hrtf ? 'HRTF' : 'equalpower';
      } catch {
        // Older implementations may expose a PannerNode but no HRTF dataset.
        node.panningModel = 'equalpower';
      }
    }
  }

  _ensureReflectionReturn() {
    // Sparse early reflections of the existing footstep signal. Not a new
    // source or a measured convolution IR. The custom music stays dry.
    if (this._reflectionSend) return;
    const ctx = this.ctx;
    const send = this._reflectionSend = ctx.createGain();
    send.gain.value = 0;
    const absorb = ctx.createBiquadFilter();
    absorb.type = 'lowpass'; absorb.frequency.value = 2850; absorb.Q.value = 0.58;
    const first = ctx.createDelay(0.2), second = ctx.createDelay(0.2);
    first.delayTime.value = 0.043; second.delayTime.value = 0.071;
    const firstLevel = ctx.createGain(), secondLevel = ctx.createGain(), feedback = ctx.createGain();
    firstLevel.gain.value = 0.54; secondLevel.gain.value = 0.29; feedback.gain.value = 0.17;
    this.footstepBus.connect(send).connect(absorb).connect(first);
    first.connect(firstLevel).connect(this.masterGain);
    first.connect(second).connect(secondLevel).connect(this.masterGain);
    second.connect(feedback).connect(absorb);
  }

  _updatePacerRoute(now, state) {
    if (!state?.camera || !state.pacerPosition || !this._pacerEQ || now < this._nextSpatialAt) return;
    this._nextSpatialAt = now + 1 / 30;
    state.camera.getWorldPosition(this._ear);
    state.camera.getWorldQuaternion(this._inverseHead).invert();
    this._source.copy(state.pacerPosition);
    this._source.y += 0.30; // one emitter near the runner's feet
    this._relative.subVectors(this._source, this._ear).applyQuaternion(this._inverseHead);
    const { x, y, z } = this._relative;
    const d = Math.hypot(x, y, z);
    const pan = this._pacerPanner;
    if (this._native3d) {
      if (pan.positionX) {
        pan.positionX.setTargetAtTime(x, now, 0.018);
        pan.positionY.setTargetAtTime(y, now, 0.018);
        pan.positionZ.setTargetAtTime(z, now, 0.018);
      } else {
        pan.setPosition(x, y, z);
      }
    } else {
      pan.pan?.setTargetAtTime(x / Math.max(0.01, Math.hypot(x, z)), now, 0.018);
      const inverseDistance = 4 / (4 + 0.58 * (Math.min(80, Math.max(4, d)) - 4));
      this._distanceGain.gain.setTargetAtTime(inverseDistance, now, 0.05);
    }

    if (now < this._nextOcclusionAt) return;
    this._nextOcclusionAt = now + 0.20;
    this._blocked = 0;
    // Bound terrain queries; the spline projector's local search covers this
    // distance. These checks model ground/bridge obstructions, not trees.
    if (this._audioRank >= 2 && d > 2 && d <= 22 && state.trailSpline?.getTerrainHeightAt) {
      const count = this._audioRank === 3 ? 6 : 3;
      for (let i = 1; i <= count; i++) {
        this._sample.lerpVectors(this._ear, this._source, i / (count + 1));
        const terrainY = state.trailSpline.getTerrainHeightAt(this._sample, state.trailS || 0);
        this._blocked = Math.max(this._blocked, THREE.MathUtils.clamp((terrainY - this._sample.y) / 0.5, 0, 1));
      }
    }
    const upper = Math.min(18000, this.ctx.sampleRate * 0.47);
    const open = Math.min(upper, this._audioRank < 2 ? upper : Math.max(5500, upper - d * 95));
    this._pacerEQ.frequency.setTargetAtTime(open * Math.pow(1250 / open, this._blocked), now, 0.08);
    if (this._reflectionSend) {
      const w = state.biomeWeights || {};
      const mix = THREE.MathUtils.clamp((w.gorge || 0) * 0.26 + (w.z || 0) * 0.065, 0, 0.26);
      this._reflectionSend.gain.setTargetAtTime(this._audioRank >= 2 ? mix : 0, now, 0.25);
    }
  }

  triggerPacerStep(pacerPos, playerPos, playerForward) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 780;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    src.connect(filter).connect(gain).connect(this._pacerEQ);
    src.start(now, Math.random() * 0.8, 0.08);
  }

  triggerPacerBeckon(pacerPos, playerPos, playerForward) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const arp = this._currentChord?.arp || [62, 66, 69];
    const chimeNotes = [arp[0] + 12, arp[1] + 12, arp[2] + 12];
    chimeNotes.forEach((midi, i) => {
      const freq = midiToFreq(midi);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.linearRampToValueAtTime(0.075, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.45);
      osc.connect(gain).connect(this._beckonLevel);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.5);
    });
  }

  getBeatEnvelope() {
    return {
      beatPulse: this._beatPulse,
      bassEnergy: this._bassEnergy,
    };
  }

  _updateNatureMix(now, state) {
    if (now < this._nextNatureAt) return;
    this._nextNatureAt = now + 0.10; // 10Hz is enough for slow ambience changes.
    const w = state?.biomeWeights || {};
    const forest = w.x || 0, ridge = w.y || 0, creek = w.z || 0;
    const barrens = w.barrens || 0, gorge = w.gorge || 0, meadow = w.meadow || 0;
    const total = forest + ridge + creek + barrens + gorge + meadow;
    const exposure = total > 0.01 ?
      (forest * 0.68 + ridge * 1.18 + creek * 0.79 + barrens * 1.14 + gorge * 0.78 + meadow) / total : 1;
    const wind = THREE.MathUtils.clamp(state?.windStrength ?? 1, 0, 2);
    const windLevel = (0.12 + this._speedNorm * 0.12) * exposure * (0.75 + wind * 0.25);
    this._windFilter.frequency.setTargetAtTime(300 + wind * 140 + this._speedNorm * 280 + (exposure - 1) * 120, now, 0.15);
    this._windGain.gain.setTargetAtTime(Math.min(0.28, windLevel), now, 0.22);

    // The path's material family is reflected in EQ, but the existing footstep
    // event's bridge flag still selects the wood voice and bypasses dirt EQ.
    const stepTint = total > 0.01 ?
      (forest * -1.1 + ridge + creek * -2.5 + barrens * 2.5 + gorge * 0.7 - meadow * 1.8) / total : 0;
    this._dirtStepEQ.gain.setTargetAtTime(stepTint, now, 0.18);

    const isGorge = gorge > creek && gorge > 0.22;
    const riverWeight = isGorge ? gorge : creek > 0.12 ? creek : 0;
    this._creekGain.gain.setTargetAtTime(riverWeight * (isGorge ? 0.20 : 0.24), now, 0.32);

    if (!state?.camera || !state.trailSpline?.getFrameAt || !Number.isFinite(state.trailS) || !this._riverPanner) return;
    // Nearest river cross-section, using the same lateral bounds/heights as
    // TerrainChunkManager's water strip; not a point attached to the player.
    const frame = state.trailSpline.getFrameAt(state.trailS);
    const lateral = isGorge ? (frame.isBridge ? -6.0 : -12.0) : (frame.isBridge ? 3.5 : 9.7);
    this._riverSource.copy(frame.position).addScaledVector(frame.right, lateral);
    this._riverSource.y = frame.position.y - (isGorge ? 11.4 : 0.48);
    state.camera.getWorldPosition(this._ear);
    state.camera.getWorldQuaternion(this._inverseHead).invert();
    const { x, y, z } = this._riverRelative.subVectors(this._riverSource, this._ear).applyQuaternion(this._inverseHead);
    const pan = this._riverPanner;
    if (this._riverNative3d) {
      if (pan.positionX) {
        pan.positionX.setTargetAtTime(x, now, 0.08);
        pan.positionY.setTargetAtTime(y, now, 0.08);
        pan.positionZ.setTargetAtTime(z, now, 0.08);
      } else pan.setPosition(x, y, z);
    } else {
      pan.pan?.setTargetAtTime(x / Math.max(0.01, Math.hypot(x, z)), now, 0.08);
      const d = Math.min(64, Math.max(8, Math.hypot(x, y, z)));
      this._riverDistance.gain.setTargetAtTime(8 / (8 + 0.3 * (d - 8)), now, 0.08);
    }
  }

  update(dt, state) {
    const { speed = 0 } = state || {};
    const targetSpeed = THREE.MathUtils.clamp(speed / CONFIG.LOCOMOTION.maxSpeed, 0, 1);
    const mixDt = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
    this._speedNorm = THREE.MathUtils.lerp(this._speedNorm, targetSpeed, 1 - Math.exp(-mixDt / 0.22));

    this._beatPulse = Math.max(0, this._beatPulse - dt * 3.4);
    this._bassEnergy = Math.max(0, this._bassEnergy - dt * 4.0);

    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    this._updatePacerRoute(now, state);
    this._updateNatureMix(now, state);
  }
}
