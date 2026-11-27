import * as THREE from 'three';

/**
 * WebXR Wrist Watch UI + Gaze-Down Ground Stats Fallback.
 * - Attaches a clean sports smartwatch panel to the user's left XR controller/hand.
 *   Looking at your raised wrist smoothly fades in speed, distance, zone, and track theme.
 * - Also preserves a subtle ground-level ring when looking steeply down (pitch < -52 deg)
 *   for controller-free headset sessions.
 */
export class VRGlanceHUD {
  constructor(cameraRig, renderer) {
    this.cameraRig = cameraRig;
    this.renderer = renderer;

    // 1. Canvas Texture shared by Wrist Watch & Floor Fallback
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 280;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    // 2. WebXR Left-Wrist Watch Mesh (mounted on controller 0 / left hand)
    this.wristMaterial = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.wristGroup = new THREE.Group();
    const watchFace = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.075), this.wristMaterial);
    // Subtle dark bezel behind watch face
    const bezelMat = new THREE.MeshBasicMaterial({
      color: 0x120d18,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this._bezelMat = bezelMat;
    const watchBezel = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.085), bezelMat);
    watchBezel.position.z = -0.002;

    this.wristGroup.add(watchBezel, watchFace);
    // Position on inner-top left wrist angled naturally toward viewer's eyes
    this.wristGroup.position.set(0.035, 0.042, 0.085);
    this.wristGroup.rotation.set(-Math.PI * 0.36, Math.PI * 0.14, 0);
    this.wristGroup.visible = false;

    this.leftController = null;
    if (this.renderer && this.renderer.xr) {
      this._attachToLeftController();
    }

    // 3. Gaze-down Floor Fallback Mesh (for controller-free VR)
    this.floorMaterial = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.46), this.floorMaterial);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, 0.05, -0.68);
    this.floorMesh.visible = false;
    cameraRig.add(this.floorMesh);

    this._lastKey = '';
    this._forward = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._watchPos = new THREE.Vector3();
    this._watchNormal = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._toEye = new THREE.Vector3();
    this._hasActiveWrist = false;
  }

  _attachToLeftController() {
    const c0 = this.renderer.xr.getController(0);
    const c1 = this.renderer.xr.getController(1);
    this.cameraRig.add(c0, c1);

    // Default attach to controller 0; dynamically re-parent to whichever reports handedness === 'left'
    c0.add(this.wristGroup);
    this.leftController = c0;

    const onConnected = (controller) => (e) => {
      const handedness = e.data?.handedness;
      if (handedness === 'left' || (!this._hasActiveWrist && handedness !== 'right')) {
        controller.add(this.wristGroup);
        this.leftController = controller;
        this._hasActiveWrist = true;
      }
    };

    const onDisconnected = (controller) => () => {
      if (controller === this.leftController) {
        this._hasActiveWrist = false;
      }
    };

    c0.addEventListener('connected', onConnected(c0));
    c1.addEventListener('connected', onConnected(c1));
    c0.addEventListener('disconnected', onDisconnected(c0));
    c1.addEventListener('disconnected', onDisconnected(c1));
  }

  _redraw(speedKmh, distanceKm, zoneName, themeLabel) {
    const key = `${speedKmh.toFixed(1)}|${distanceKm.toFixed(2)}|${zoneName}|${themeLabel}`;
    if (key === this._lastKey) return;
    this._lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 280);

    // Rounded smartwatch glass panel
    ctx.fillStyle = 'rgba(18, 12, 26, 0.84)';
    ctx.beginPath();
    ctx.roundRect(14, 14, 484, 252, 34);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 178, 114, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Top row: Zone & Music Theme
    ctx.fillStyle = '#ffba86';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(zoneName || 'Spruce Forest', 44, 66);

    ctx.fillStyle = 'rgba(255, 236, 220, 0.72)';
    ctx.font = '500 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(themeLabel || '1/10', 468, 66);

    // Primary metrics: Speed & Distance
    ctx.fillStyle = '#fff5ec';
    ctx.font = '700 58px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${speedKmh.toFixed(1)}`, 44, 152);

    ctx.fillStyle = 'rgba(255, 236, 220, 0.72)';
    ctx.font = '500 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('km/h', 186, 162);

    ctx.fillStyle = '#fff5ec';
    ctx.font = '700 52px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${distanceKm.toFixed(2)} km`, 468, 152);

    // Subtle divider bar
    ctx.fillStyle = 'rgba(255, 186, 134, 0.25)';
    ctx.fillRect(44, 206, 424, 2);

    // Bottom hint
    ctx.fillStyle = 'rgba(255, 236, 220, 0.64)';
    ctx.font = '500 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Jog in place · Look to steer', 256, 236);

    this.texture.needsUpdate = true;
  }

  update(dt, camera, stats) {
    const {
      speedKmh = 0,
      distanceKm = 0,
      zoneName = 'Spruce Forest',
      themeLabel = '1/10',
      isPresenting = false,
    } = stats;

    if (!isPresenting) {
      this.wristMaterial.opacity = 0;
      this._bezelMat.opacity = 0;
      this.wristGroup.visible = false;
      this.floorMaterial.opacity = 0;
      this.floorMesh.visible = false;
      return;
    }

    let needsRedraw = false;

    // 1. Wrist Watch gaze-activation check (fade in when user raises wrist toward eyes)
    if (this._hasActiveWrist && this.leftController) {
      this.wristGroup.getWorldPosition(this._watchPos);
      this.wristGroup.getWorldQuaternion(this._quat);
      this._watchNormal.set(0, 0, 1).applyQuaternion(this._quat).normalize();
      camera.getWorldPosition(this._camPos);
      this._toEye.subVectors(this._camPos, this._watchPos).normalize();

      const facingEye = this._watchNormal.dot(this._toEye);
      const dist = this._camPos.distanceTo(this._watchPos);
      const targetWristOpacity = facingEye > 0.42 && dist < 0.85 ? 0.94 : 0.0;

      this.wristMaterial.opacity = THREE.MathUtils.lerp(
        this.wristMaterial.opacity,
        targetWristOpacity,
        Math.min(1, dt * 8.0)
      );
      this._bezelMat.opacity = this.wristMaterial.opacity * 0.7;
      this.wristGroup.visible = this.wristMaterial.opacity > 0.02;
      if (this.wristGroup.visible) needsRedraw = true;
    } else {
      this.wristGroup.visible = false;
    }

    // 2. Floor glance-down fallback (active when no wrist watch is visible and user looks steeply down)
    camera.getWorldQuaternion(this._quat);
    this._forward.set(0, 0, -1).applyQuaternion(this._quat);
    const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this._forward.y, -1, 1)));
    const targetFloorOpacity = !this.wristGroup.visible && pitchDeg < -52 ? 0.88 : 0.0;

    this.floorMaterial.opacity = THREE.MathUtils.lerp(
      this.floorMaterial.opacity,
      targetFloorOpacity,
      Math.min(1, dt * 6.0)
    );
    this.floorMesh.visible = this.floorMaterial.opacity > 0.02;
    if (this.floorMesh.visible) needsRedraw = true;

    if (needsRedraw) {
      this._redraw(speedKmh, distanceKm, zoneName, themeLabel);
    }
  }
}
