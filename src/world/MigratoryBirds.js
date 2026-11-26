import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

/**
 * Builds a sleek silhouetted bird geometry with wings extending along ±X
 * so the vertex shader can flap them organically by |position.x|.
 */
function buildBirdGeometry() {
  const geo = new THREE.BufferGeometry();
  // Body + left wing + right wing triangles (low-poly clean silhouette)
  const verts = new Float32Array([
    // Central sleek body (along -Z forward)
    0.0, 0.0, -0.42,   -0.06, 0.02, 0.12,    0.06, 0.02, 0.12,
    0.0, 0.0,  0.34,    0.06, 0.02, 0.12,   -0.06, 0.02, 0.12,
    // Left inner wing
   -0.05, 0.01, -0.14, -0.52, 0.04, 0.02,   -0.05, 0.01, 0.12,
    // Left outer wing tip
   -0.52, 0.04,  0.02, -0.92, 0.02, 0.16,   -0.36, 0.02, 0.14,
    // Right inner wing
    0.05, 0.01, -0.14,  0.05, 0.01, 0.12,    0.52, 0.04, 0.02,
    // Right outer wing tip
    0.52, 0.04,  0.02,  0.36, 0.02, 0.14,    0.92, 0.02, 0.16,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Migratory birds flying across the sunset sky in natural V-formations.
 * Uses a single InstancedMesh + GPU wing-flapping shader for zero CPU overhead.
 */
export class MigratoryBirds {
  constructor(scene) {
    this.scene = scene;
    this.flocks = [
      { count: 13, offsetZ: -58, offsetX: 24, altitude: 18, speed: 6.5, dirX: -0.82, dirZ: -0.57, cycle: 12 },
      { count: 11, offsetZ: -78, offsetX: -30, altitude: 25, speed: 5.8, dirX: 0.78, dirZ: -0.62, cycle: 26 },
    ];
    this.totalBirds = this.flocks.reduce((sum, f) => sum + f.count, 0);

    const geo = buildBirdGeometry();
    const phases = new Float32Array(this.totalBirds);
    for (let i = 0; i < this.totalBirds; i++) {
      phases[i] = i * 0.75 + Math.random() * 0.6;
    }
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uSunColor: sharedUniforms.uSunColor,
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vWing;
        void main() {
          vec3 p = position;
          float wingSpan = abs(p.x);
          float flap = sin(uTime * 6.4 + aPhase) * 0.52 + 0.12;
          p.y += wingSpan * wingSpan * flap;
          vWing = wingSpan;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        varying float vWing;
        void main() {
          // Dark natural bird silhouette with subtle warm sunset rim on wingtips
          vec3 bodyCol = vec3(0.08, 0.08, 0.10);
          vec3 col = mix(bodyCol, uSunColor * 0.42, smoothstep(0.55, 0.95, vWing) * 0.55);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.totalBirds);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this._dummy = new THREE.Object3D();
  }

  update(elapsed, playerPos) {
    if (!playerPos) return;
    const dummy = this._dummy;
    let idx = 0;

    for (const flock of this.flocks) {
      // Smoothly loop each V-flock across the sky every ~34 seconds
      const t = (elapsed + flock.cycle) % 34.0;
      const progress = t - 15.0; // -15s to +19s across the sky

      const leadX = playerPos.x + flock.offsetX + flock.dirX * progress * flock.speed;
      const leadY = playerPos.y + flock.altitude + Math.sin(elapsed * 0.35 + flock.cycle) * 2.5;
      const leadZ = playerPos.z + flock.offsetZ + flock.dirZ * progress * flock.speed;

      const yaw = Math.atan2(-flock.dirX, -flock.dirZ);
      const rightX = -flock.dirZ;
      const rightZ = flock.dirX;

      for (let b = 0; b < flock.count; b++) {
        // Classic V-formation echelon spacing (leader at b=0, alternating left/right wings)
        const rank = Math.ceil(b / 2);
        const side = b === 0 ? 0 : (b % 2 === 1 ? -1 : 1);
        const backDist = rank * 2.6 + (b % 3) * 0.35;
        const sideDist = side * rank * 2.15 + Math.sin(elapsed * 0.8 + b) * 0.35;
        const vertOff = Math.cos(elapsed * 0.7 + b * 1.3) * 0.45 + rank * 0.12;

        dummy.position.set(
          leadX - flock.dirX * backDist + rightX * sideDist,
          leadY + vertOff,
          leadZ - flock.dirZ * backDist + rightZ * sideDist
        );
        dummy.rotation.set(0, yaw, side * 0.06);
        dummy.scale.setScalar(1.65 + (b === 0 ? 0.22 : 0));
        dummy.updateMatrix();
        this.mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
