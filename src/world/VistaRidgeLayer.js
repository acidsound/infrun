import * as THREE from 'three';
import { sharedUniforms } from '../shaders/SharedUniforms.js';

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function ridgeProfile(angle, seed, baseHeight, amp) {
  // Multi-octave ridged mountain profile along azimuth
  let h = 0;
  let a = 1.0;
  let freq = 3.0;
  let norm = 0;
  for (let o = 0; o < 5; o++) {
    const phase = seed * 17.3 + o * 4.71;
    const raw = Math.sin(angle * Math.round(freq) + phase) * 0.65 + Math.cos(angle * Math.round(freq * 1.37) - phase * 0.6) * 0.35;
    const ridged = 1.0 - Math.abs(raw);
    h += a * ridged * ridged;
    norm += a;
    freq *= 1.88;
    a *= 0.52;
  }
  // Macro saddle/peak modulation so the horizon has dramatic valleys and peaks
  const macro = 0.55 + 0.45 * Math.sin(angle * 2.0 + seed * 3.1);
  return baseHeight + (h / norm) * amp * macro;
}

function buildRidgeRingGeometry({ radius, segments, baseY, baseHeight, amp, seed }) {
  const cols = segments + 1;
  const rows = 5;
  const positions=new Float32Array(cols*rows*3), uvs=new Float32Array(cols*rows*2);
  const indices=[];
  for(let i=0;i<cols;i++){
    // Welded angular samples at 0/2π. Keep the duplicate only for the UV seam.
    const k=i%segments, frac=i/segments, a=2*Math.PI*k/segments;
    const ca=Math.cos(a), sa=Math.sin(a);
    const crest=baseY+ridgeProfile(a,seed,baseHeight,amp);
    const crag=radius*(1.+(hash1(k*1.7+seed)-.5)*.027);
    for(let j=0;j<rows;j++){
      const t=j/(rows-1), foot=baseY-26;
      const spur=Math.sin(7*a+seed)*.025+Math.cos(13*a-seed)*.017;
      const r=crag*(1.-(1.-t)*(.13+spur)); // actual layered inward-facing hillside
      const y=foot+(crest-foot)*t + Math.sin(t*Math.PI)*spur*amp;
      const n=i*rows+j;
      positions.set([ca*r,y,sa*r],n*3);
      uvs.set([frac,t],n*2);
      if (i<segments && j<rows-1) {
        const m=n+rows;
        // inward winding: tangent along azimuth cross upward points into ring.
        indices.push(n,m,n+1, m,m+1,n+1);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  geo.setIndex(indices); geo.computeVertexNormals();
  const normals=geo.attributes.normal, tmp=new THREE.Vector3(), other=new THREE.Vector3();
  for(let j=0;j<rows;j++){
    const last=segments*rows+j;
    tmp.fromBufferAttribute(normals,j).add(other.fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(j,tmp.x,tmp.y,tmp.z); normals.setXYZ(last,tmp.x,tmp.y,tmp.z);
  }
  return geo;
}

function createVistaMaterial({ baseColor, hazeAmount, rimStrength }) {
  return new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
    fog: false,
    uniforms: {
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uHazeColor: sharedUniforms.uHazeColor,
      uIsXR: sharedUniforms.uIsXR,
      uBaseColor: { value: new THREE.Color(baseColor) },
      uHazeAmount: { value: hazeAmount },
      uRimStrength: { value: rimStrength },
      uVistaRank: {value:1},
      uHazeDensity: sharedUniforms.uHazeDensity,
      uMeadowWeight: sharedUniforms.uMeadowWeight,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHazeColor;
      uniform float uIsXR;
      uniform vec3 uBaseColor;
      uniform float uHazeAmount;
      uniform float uRimStrength;
      uniform float uVistaRank,uHazeDensity,uMeadowWeight;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        vec3 sunDir = normalize(uSunDir);

        // Periodic coordinates avoid the east/west discontinuity in the old planar noise.
        float a=vUv.x*6.2831853;
        vec2 ring=vec2(cos(a),sin(a));
        float slopeNoise=noise2(ring*9. + vec2(vUv.y*2.5,-vUv.y*3.));
        if(uVistaRank>=2.) slopeNoise=.72*slopeNoise+.28*noise2(ring*23.+vUv.y*7.);
        float crest=smoothstep(.53,.96,vUv.y);
        float valley=1.-smoothstep(.20,.74,vUv.y);
        float ndl=max(0.,dot(normalize(vWorldNormal),sunDir));
        float forward=pow(max(0.,dot(viewDir,sunDir)),5.);
        vec3 base=mix(uBaseColor*1.08, uBaseColor*vec3(.94,1.25,1.09),uMeadowWeight);
        vec3 col=base*(.84+.34*slopeNoise)+uSunColor*ndl*(.055+.09*crest);
        col+=uSunColor*forward*crest*uRimStrength*.31;
        // Integrate an exponential vertical density profile from camera to fragment.
        // For a level ray the density integral reduces continuously to distance.
        float rayLen=length(vWorldPos-cameraPosition);
        float dy=(vWorldPos.y-cameraPosition.y)*.022;
        float meanDensity=abs(dy)<.001 ? 1. : (1.-exp(-clamp(dy,-3.,8.)))/dy;
        float opticalDepth=uHazeDensity*rayLen*max(.05,meanDensity)*uHazeAmount*.72;
        float aerial=clamp(1.-exp(-opticalDepth),.08,.91);
        vec3 mist=mix(uHazeColor*.76+vec3(.05,.072,.083),vec3(.57,.63,.61),uMeadowWeight*.76);
        col=mix(col,mist,clamp(aerial+valley*.075,0.,.93));

        if (uIsXR > 0.5) {
          vec3 x = col * 1.04;
          col = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          col = pow(col, vec3(1.0 / 2.2));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 3D Mid-Far Parallax Vista Ridges (Foreground / Midground / Vista Layering).
 * Two concentric ridged mountain rings beyond the 44m active terrain ribbon
 * that shift gently with world position for true depth parallax and aerial perspective.
 */
export class VistaRidgeLayer {
  constructor(scene) {
    this.group = new THREE.Group();

    // Mid-distance forested foothill ridge (~210m radius)
    const nearGeo = buildRidgeRingGeometry({
      radius: 215,
      segments: 128,
      baseY: -6,
      baseHeight: 16,
      amp: 26,
      seed: 1.7,
    });
    const nearMat = createVistaMaterial({
      baseColor: '#2c2e28',
      hazeAmount: 0.44,
      rimStrength: 0.24,
    });
    this.nearRing = new THREE.Mesh(nearGeo, nearMat);
    this.nearRing.frustumCulled = false;
    this.nearRing.renderOrder = -6;

    // Far alpine peak range (~390m radius)
    const farGeo = buildRidgeRingGeometry({
      radius: 390,
      segments: 144,
      baseY: -10,
      baseHeight: 36,
      amp: 58,
      seed: 4.3,
    });
    const farMat = createVistaMaterial({
      baseColor: '#3f3632',
      hazeAmount: 0.64,
      rimStrength: 0.32,
    });
    this.farRing = new THREE.Mesh(farGeo, farMat);
    this.farRing.frustumCulled = false;
    this.farRing.renderOrder = -7;

    this.group.add(this.farRing);
    this.group.add(this.nearRing);
    scene.add(this.group);
  }

  setQuality(profile) {
    const rank=THREE.MathUtils.clamp(profile?.rank??1,0,3);
    this.nearRing.material.uniforms.uVistaRank.value=rank;
    this.farRing.material.uniforms.uVistaRank.value=rank;
    this.farRing.visible=rank>=1;
  }

  update(cameraWorldPos) {
    if (!cameraWorldPos) return;
    // A bounded translation gives the near range a larger screen displacement.
    // Do not steadily spin a rigid mountain wall around an endless trail.
    const {x,y,z}=cameraWorldPos, dx=Math.sin(x*.0011), dz=Math.sin(z*.0009);
    this.nearRing.position.set(x-dx*16,y*.55-2,z-dz*16);
    this.farRing.position.set(x-dx*7,y*.35-4,z-dz*7);
  }
}
