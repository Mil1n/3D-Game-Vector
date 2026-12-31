import * as THREE from 'three';

/**
 * Small, deterministic texture-only lighting probe. It describes soft
 * environment colour, not a live reflection or a second camera pass.
 * The renderer prefilters this equirectangular map once per arena.
 */
export function makeEnvironmentProbe(theme) {
  const width=128,height=64,data=new Uint8Array(width*height*4);
  const a=new THREE.Color(theme.haze),b=new THREE.Color(theme.zenith),c=new THREE.Color(theme.trim);
  for(let y=0;y<height;y++) {
    // DataTexture is bottom-up; equirectangular north is at v=1.
    const latitude=(y/(height-1)-.5)*Math.PI;
    const elevation=Math.sin(latitude);
    for(let x=0;x<width;x++) {
      const azimuth=x/width*Math.PI*2;
      const horizon=Math.exp(-((elevation-.12)**2)*9);
      const key=Math.pow(Math.max(0,Math.cos(azimuth-.75)*Math.cos(latitude-.85)),17);
      const opposite=Math.pow(Math.max(0,Math.cos(azimuth-3.85)*Math.cos(latitude-.30)),12);
      const i=(y*width+x)*4;
      for(const [k,ch] of ['r','g','b'].entries()) {
        // Retain broad neutral highlights so a metal surface is legible even
        // without reflections from nearby geometry.
        const v=.07+.30*b[ch]+(.12+.63*a[ch])*horizon+.85*key+c[ch]*opposite*.6;
        data[i+k]=Math.round(255*Math.min(1,Math.sqrt(Math.max(0,v))));
      }
      data[i+3]=255;
    }
  }
  const map=new THREE.DataTexture(data,width,height);
  map.name='OVERDRIVE_SOFT_REFLECTION_PROBE';
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

/** Derivative normals and finish mask from the same existing panel atlas. */
export function makeSurfaceDetail(surface) {
  const {data:source,width:w,height:h}=surface.image;
  const normalData=new Uint8Array(w*h*4),roughData=new Uint8Array(w*h*4);
  const value=(x,y)=>source[4*((y+h)%h*w+(x+w)%w)]/255;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const dx=(value(x+1,y)-value(x-1,y))*.62;
    const dy=(value(x,y+1)-value(x,y-1))*.62;
    const length=Math.hypot(dx,dy,1),i=(y*w+x)*4;
    normalData[i]=Math.round(127.5*(1-dx/length));
    normalData[i+1]=Math.round(127.5*(1-dy/length));
    normalData[i+2]=Math.round(127.5*(1+1/length));
    normalData[i+3]=255;
    const r=Math.round(255*(.72+(1-value(x,y))*.22));
    roughData[i]=roughData[i+1]=roughData[i+2]=r;
    roughData[i+3]=255;
  }
  const make=(data,name)=>{
    const map=new THREE.DataTexture(data,w,h);
    map.name=name;map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.repeat.copy(surface.repeat);
    map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
    map.needsUpdate=true;return map;
  };
  return {normalMap:make(normalData,'OVERDRIVE_PANEL_NORMAL'),roughnessMap:make(roughData,'OVERDRIVE_PANEL_ROUGHNESS')};
}
