import * as THREE from 'three';

// Diffuse fill from a small, world-oriented SH field. Six art-directed sky/ground
// radiance distributions, projected once at startup. This is not scene-traced GI:
// moving actors cannot inject light and neither geometry nor visibility is baked.
const FIELDS = [
  ['#c7d8e4','#b48d65',0.48], // trees close over the horizon
  ['#cbdce7','#b8a084',0.82],
  ['#bfd4de','#98a08a',0.60],
  ['#cfdee5','#c1ab8a',0.84],
  ['#adc4d4','#a58e79',0.42],
  ['#c6e0ee','#abb584',0.92],
];
function project([skyHex,groundHex,openness],sun) {
  const sky=new THREE.Color(skyHex),ground=new THREE.Color(groundHex);
  const light=new THREE.Color(),dir=new THREE.Vector3(),basis=new Array(9);
  const sh=new THREE.SphericalHarmonics3();
  const count=96,weight=4*Math.PI/count;
  for(let i=0;i<count;i++){
    const y=1-2*(i+0.5)/count,r=Math.sqrt(1-y*y),a=i*2.3999632297;
    dir.set(r*Math.cos(a),y,r*Math.sin(a));
    const t=THREE.MathUtils.smoothstep(y,-0.23,0.35);
    light.copy(ground).lerp(sky,t);
    const open=openness+(1-openness)*Math.max(0,y);
    light.multiplyScalar((0.48+0.52*t)*open);
    const warm=Math.max(0,dir.dot(sun))**5*(1-Math.abs(y))*0.11;
    light.r+=warm;light.g+=warm*0.55;light.b+=warm*0.16;
    THREE.SphericalHarmonics3.getBasisAt(dir,basis);
    for(let k=0;k<9;k++){
      const v=sh.coefficients[k],a=weight*basis[k];v.x+=light.r*a;v.y+=light.g*a;v.z+=light.b*a;
    }
  }
  return sh;
}
export class TrailIrradiance {
  constructor(scene,sun) {
    this.fields=FIELDS.map(field=>project(field,sun));
    this.probe=new THREE.LightProbe(new THREE.SphericalHarmonics3(),0.58);
    this.probe.sh.copy(this.fields[0]);scene.add(this.probe);
    this.weights=new Float32Array(6);this.weights.fill(-1);
  }
  update(b) {
    const w=b.weights;
    if(!w)return;
    let dirty=false;
    for(let i=0;i<6;i++)if(Math.abs((w[i]||0)-this.weights[i])>0.003){dirty=true;break;}
    if(!dirty)return;
    const out=this.probe.sh.coefficients;
    for(let k=0;k<9;k++)out[k].set(0,0,0);
    for(let i=0;i<6;i++){
      const a=w[i]||0;this.weights[i]=a;
      if(a>0)for(let k=0;k<9;k++)out[k].addScaledVector(this.fields[i].coefficients[k],a);
    }
  }
}
