import * as THREE from 'three';

export const GROUND_TILE_METRES=2.4;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;

function rng(seed){
  let s=seed>>>0;
  return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
}
// Quintic, periodic noise. The lattice shares its edge values and slopes;
// paint is deposited onto the same torus, never clipped at a canvas boundary.
function periodicNoise(n,size,random){
  const a=Float32Array.from({length:n*n},random);
  return (x,y)=>{
    const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v);
    let fx=u-i,fy=v-j;
    fx=fx*fx*fx*(fx*(6*fx-15)+10);
    fy=fy*fy*fy*(fy*(6*fy-15)+10);
    const row=(j%n)*n,next=((j+1)%n)*n,ix=i%n,right=(i+1)%n;
    return mix(mix(a[row+ix],a[row+right],fx),mix(a[next+ix],a[next+right],fx),fy);
  };
}
function texture(bytes,size,srgb){
  const t=new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
  t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;
  t.needsUpdate=true;
  return t;
}

// Generate a single registered relief field for both albedo and all material
// channels. DataTexture rows are in GL +v order; no hidden flip between maps.
export function generateGroundFields(size=768,seed=0x41301){
  const rand=rng(seed), pixels=size*size, col=new Uint8Array(pixels*4);
  const height=new Float32Array(pixels),rough=new Float32Array(pixels);
  const index=(x,y)=>((y+size)%size)*size+(x+size)%size;
  const broad=periodicNoise(5,size,rand),clod=periodicNoise(23,size,rand),
    grit=periodicNoise(83,size,rand),grain=periodicNoise(173,size,rand);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,k=i*4,a=broad(x+.5,y+.5),b=clod(x+.5,y+.5),g=grit(x+.5,y+.5),h=grain(x+.5,y+.5);
    // Low contrast dusty clay/subtle compacted pockets; no stamped large discs.
    const v=16*(a-.5)+16*(b-.5)+17*(g-.5)+11*(h-.5);
    const ochre=(a-.5)*6+(b-.5)*3;
    col[k]=Math.round(81+v+ochre);col[k+1]=Math.round(62+v*.86);col[k+2]=Math.round(44+v*.67-ochre*.30);col[k+3]=255;
    height[i]=.37+.052*a+.049*b+.026*g+.010*h;
    rough[i]=.91+.04*(g-.5)+.025*(a-.5);
  }

  // Jittered angular gravel, embedded in the same dirt, with a continuum of
  // sizes instead of white cookie-cutter dots. All deposits use toroidal indices.
  const diameterScale=size/768;
  const total=Math.round(3900*(size/768)**2);
  for(let k=0;k<total;k++){
    const x=rand()*size,y=rand()*size;
    const density=.32+.61*clod(x,y);
    if(rand()>density)continue;
    const choose=rand(),rx=(choose<.86?1.1+4.4*Math.pow(rand(),2):4.8+5.8*Math.pow(rand(),2))*diameterScale;
    const ry=rx*(.57+rand()*.43),ang=rand()*Math.PI*2,ca=Math.cos(ang),sa=Math.sin(ang);
    const r=Math.ceil(rx*1.25+1),t=rand(),lit=rand();
    const dirtTones=t<.19?[74,67,55]:t<.54?[107,92,71]:t<.82?[132,117,95]:[156,143,119];
    const tint=(lit-.5)*21,facets=3+Math.floor(rand()*4),phase=rand()*6.28318;
    const relief=(.032+.086*rand())*Math.min(1.35,rx/(2.6*diameterScale));
    const stoneRough=.77+.17*rand();
    for(let iy=Math.floor(y)-r;iy<=Math.floor(y)+r;iy++)for(let ix=Math.floor(x)-r;ix<=Math.floor(x)+r;ix++){
      const dx=ix+.5-x,dy=iy+.5-y,u=(ca*dx+sa*dy)/Math.max(.4,rx),v=(-sa*dx+ca*dy)/Math.max(.4,ry);
      const a=Math.atan2(v,u),rho=Math.hypot(u,v)*(1+.10*Math.cos(a*facets+phase)+.045*Math.sin(a*2+phase));
      const c=1-smooth(.78,1.07,rho);
      if(c<=0)continue;
      const i=index(ix,iy),j=i*4,hull=1-smooth(.17,1.05,rho);
      const facet=.83+.17*smooth(-.4,.35,Math.sin(a*2+phase))+.07*hull;
      for(let q=0;q<3;q++)col[j+q]=Math.round(mix(col[j+q],clamp((dirtTones[q]+tint)*facet,0,255),c*.91));
      height[i]+=relief*hull;
      rough[i]=mix(rough[i],stoneRough,c*.85);
    }
  }
  // Powdery grit / mica flecks: tiny, low-contrast, varying mineral fragments.
  for(let k=0;k<Math.round(18000*(size/768)**2);k++){
    const x=Math.floor(rand()*size),y=Math.floor(rand()*size),i=index(x,y),j=i*4;
    const v=(rand()-.43)*24;
    col[j]=clamp(col[j]+v,0,255);col[j+1]=clamp(col[j+1]+v*.9,0,255);col[j+2]=clamp(col[j+2]+v*.68,0,255);
    height[i]+=(v/24)*.010;
  }
  // Sparse fine twigs/needles, irregularly laid. A tapered swept capsule gives
  // registered albedo/height/roughness and wraps naturally around the tile.
  for(let k=0;k<Math.round(830*(size/768)**2);k++){
    const x=rand()*size,y=rand()*size,l=(2+rand()*6.5)*diameterScale,theta=rand()*6.28318,
      dx=Math.cos(theta)*l,dy=Math.sin(theta)*l,r=Math.ceil(l+1.3),light=rand()>.57;
    const target=light?[115,93,63]:[48,40,29],width=.50+rand()*.45;
    for(let iy=Math.floor(y)-r;iy<=Math.floor(y)+r;iy++)for(let ix=Math.floor(x)-r;ix<=Math.floor(x)+r;ix++){
      const px=ix+.5-x,py=iy+.5-y,t=clamp((px*dx+py*dy)/(l*l),-.5,.5),
        dist=Math.hypot(px-dx*t,py-dy*t),c=(1-smooth(.14,width,dist))*(1-smooth(.31,.54,Math.abs(t)));
      if(c<=0)continue;
      const i=index(ix,iy),j=i*4;
      for(let q=0;q<3;q++)col[j+q]=Math.round(mix(col[j+q],target[q],c*.74));
      height[i]+=.016*c;rough[i]=mix(rough[i],.94,c);
    }
  }
  // RG = tangent normal XY, B = roughness, A = normalized height. Mips share
  // one lookup and one registered transform. The derivative is periodic.
  const data=new Uint8Array(pixels*4),scale=.022*size/(2*GROUND_TILE_METRES);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=index(x,y),k=i*4;
    const dx=(height[index(x+1,y)]-height[index(x-1,y)])*scale;
    const dy=(height[index(x,y+1)]-height[index(x,y-1)])*scale;
    const inv=1/Math.hypot(dx,dy,1);
    data[k]=Math.round(127.5-127.5*dx*inv);data[k+1]=Math.round(127.5-127.5*dy*inv);
    data[k+2]=Math.round(255*clamp(rough[i]));data[k+3]=Math.round(255*clamp(height[i]));
  }
  return {color:col,surface:data,size};
}
export function createDirtTrailTextures(size=768){
  const f=generateGroundFields(size);
  return {map:texture(f.color,size,true),surfaceMap:texture(f.surface,size,false),tileMetres:GROUND_TILE_METRES};
}
