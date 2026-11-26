import * as THREE from 'three';

/**
 * Gaze-down-only VR ground stats ring.
 * Completely invisible during normal forward running (pitch > -45 deg),
 * fading in gently near the user's feet only when looking steeply downward (pitch < -52 deg).
 */
export class VRGlanceHUD {
  constructor(cameraRig) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const geo = new THREE.PlaneGeometry(0.9, 0.45);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, 0.05, -0.68);
    this.mesh.visible = false;
    cameraRig.add(this.mesh);

    this._lastText = '';
    this._forward = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
  }

  _redraw(speedKmh, distanceKm) {
    const text = `${speedKmh.toFixed(1)} km/h  ·  ${distanceKm.toFixed(2)} km`;
    if (text === this._lastText) return;
    this._lastText = text;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 256);

    ctx.fillStyle = 'rgba(24, 14, 34, 0.72)';
    ctx.beginPath();
    ctx.roundRect(24, 64, 464, 128, 28);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 168, 108, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#fff3e8';
    ctx.font = '600 40px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 128);

    this.texture.needsUpdate = true;
  }

  update(dt, camera, stats) {
    const { speedKmh = 0, distanceKm = 0, isPresenting = false } = stats;

    if (!isPresenting) {
      this.material.opacity = 0;
      this.mesh.visible = false;
      return;
    }

    camera.getWorldQuaternion(this._quat);
    this._forward.set(0, 0, -1).applyQuaternion(this._quat);
    const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this._forward.y, -1, 1)));

    const targetOpacity = pitchDeg < -52 ? 0.88 : 0.0;
    this.material.opacity = THREE.MathUtils.lerp(this.material.opacity, targetOpacity, Math.min(1, dt * 6.0));
    this.mesh.visible = this.material.opacity > 0.02;

    if (this.mesh.visible) {
      this._redraw(speedKmh, distanceKm);
    }
  }
}
