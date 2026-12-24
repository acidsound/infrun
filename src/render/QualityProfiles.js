// Quality changes alter render cost, not the spline, the player's speed or the headset pose.
// Budgets are control targets; neither these values nor a desktop GPU time certify XR refresh.
const row = (id, rank, dpr, scaleFloor, shadowSize, particles, xrScale, foveation) =>
  Object.freeze({ id, rank, dpr, scaleFloor, shadowSize, particles, xrScale, foveation });
export const PROFILES = Object.freeze({
  low:    row('low',    0, 1,    0.70,  512,  72, 0.85, 0.8),
  medium: row('medium', 1, 1.25, 0.75, 1024, 180, 0.95, 0.65),
  high:   row('high',   2, 1.6,  0.78, 2048, 320, 1.0,  0.5),
  ultra:  row('ultra',  3, 2,    0.82, 2048, 460, 1.05, 0.4),
});
export const isTier = id => Object.prototype.hasOwnProperty.call(PROFILES, id);
export function selectInitialTier({ search = '', saved = null, coarse = false } = {}) {
  const url = new URLSearchParams(search).get('quality')?.toLowerCase();
  return isTier(url) ? url : isTier(saved) ? saved : coarse ? 'medium' : 'high';
}
// Stereo cannot consume screen-space shading from a single non-stereo camera.
// In stereo all levels skip desktop post, with conservative scene/shadow cost.
export function sceneProfile(requested, immersive) {
  return immersive && requested.rank > 1 ? PROFILES.medium : requested;
}

// Non-blocking EXT timer query sampled infrequently. Unavailable and disjoint are NOT zero ms.
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = []; this.open = null; this.frame = 0; this.ms = null;
  }
  begin() {
    const { gl, ext } = this;
    if (!ext || gl.isContextLost()) return;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const q of this.pending) gl.deleteQuery(q);
      this.pending.length = 0; this.ms = null; return;
    }
    while (this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift();
      this.ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
    }
    if (++this.frame % 24 !== 0 || this.pending.length >= 2 || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    const q = gl.createQuery();
    if (q) { gl.beginQuery(ext.TIME_ELAPSED_EXT, q); this.open = q; }
  }
  end() {
    if (!this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.open); this.open = null;
  }
}

// Hysteresis in long windows avoids reallocating depth/HDR targets every time a chunk loads.
export class FrameBudget {
  constructor() { this.targetMs = 1000/60; this.reset(); }
  reset() {
    this.scale = 1; this.count = 0; this.slow = 0; this.fast = 0; this.p90 = null;
    this.samples = new Array(64);
  }
  observe(frameMs, floor, gpuMs = null, adjust = true) {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 1000) return false;
    this.samples[this.count++] = frameMs;
    if (this.count < this.samples.length) return false;
    this.count = 0;
    this.p90 = this.samples.slice().sort((a,b) => a-b)[Math.floor(this.samples.length*0.90)];
    if (!adjust) { this.slow=0; this.fast=0; return false; }
    this.slow = this.p90 > this.targetMs*1.30 && (gpuMs == null || gpuMs > this.targetMs*0.72)
      ? this.slow+1 : 0;
    this.fast = this.p90 < this.targetMs*1.09 && (gpuMs == null || gpuMs < this.targetMs*0.72)
      ? this.fast+1 : 0;
    const prior = this.scale;
    if (this.slow >= 2) { this.scale = Math.max(floor, +(this.scale-0.08).toFixed(2)); this.slow=0; }
    if (this.fast >= 4) { this.scale = Math.min(1, +(this.scale+0.04).toFixed(2)); this.fast=0; }
    return this.scale !== prior;
  }
}
