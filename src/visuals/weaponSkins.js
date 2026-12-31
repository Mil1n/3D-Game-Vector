import * as THREE from 'three';
import { DEFAULT_WEAPON_SKIN, ALL_SKIN_BY_ID } from '../configs/skinConfigs.js';

// Model-local surface pattern: no images, no external assets, no material or
// geometry duplication. All finishes share one bounded fragment-shader program.
// Materials retain the original vertex faceting, lighting and depth behaviour.
const snapshots = new WeakMap();
const shaderPattern = /* glsl */`
  uniform float vectorSkinPattern;
  uniform vec3 vectorSkinInk;
  uniform vec3 vectorSkinSecondary;
  uniform float vectorSkinStrength;
  varying vec3 vVectorSkinPosition;
  float vskinLine(float x,float width){return 1.0-smoothstep(width,width+0.035,abs(fract(x)-0.5));}
  float vskinRandom(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float vskinMask(vec3 p,float style){
    vec2 uv=vec2(p.z+p.x*0.47,p.y+p.x*0.61);
    float a=uv.x+uv.y, b=uv.x-uv.y;
    if(style<1.5){return mix(vskinLine(a*9.0,0.12),vskinLine(b*10.0,0.095),0.30)*0.45;}
    if(style<2.5){return smoothstep(0.47,0.55,fract(uv.x*2.7+uv.y*1.1))*0.52;}
    if(style<3.5){float n=sin(uv.x*22.0+sin(uv.y*13.0)*2.1)*sin(uv.y*19.0);return smoothstep(0.15,0.60,n)*0.48;}
    if(style<4.5){vec2 q=vec2(a,b)*3.2; return max(vskinLine(q.x,0.025),vskinLine(q.y,0.04))*0.66;}
    if(style<5.5){return max(vskinLine(uv.x*6.0,0.045),vskinLine(uv.y*5.0,0.045))*0.72;}
    if(style<6.5){float wave=fract(uv.x*3.0+uv.y*2.2);return smoothstep(0.48,0.53,wave)*0.68;}
    if(style<7.5){vec2 q=uv*7.0;float trace=max(vskinLine(q.x,0.035)*step(0.32,fract(q.y)),vskinLine(q.y,0.035)*step(0.55,fract(q.x)));float via=1.0-smoothstep(.08,.14,length(fract(q)-vec2(.5,.5)));return max(trace,via)*0.78;}
    if(style<8.5){float r=length(uv-vec2(.12,-.17));return max(vskinLine(r*5.5,.04),vskinLine(r*10.0,.02)*.32)*.65;}
    if(style<9.5){float shards=fract(a*2.0+floor(b*4.0)*.37);return smoothstep(.20,.82,shards)*.70;}
    if(style<10.5){float diamonds=max(vskinLine(a*5.0,.025),vskinLine(b*5.0,.025));float dots=1.0-smoothstep(.05,.13,length(fract(vec2(a,b)*5.0)-vec2(.5)));return max(diamonds,dots)*.83;}
    if(style<11.5){float r=length(uv*vec2(.80,1.4)-vec2(.2,-.18));float ring=vskinLine(r*7.0+sin(a*9.0)*.16,.045);return max(ring,smoothstep(.15,.83,sin(r*16.0))*.42)*.74;}
    if(style<12.5){float wave=.5+.5*sin(uv.x*16.0+sin(uv.y*11.0)*2.4);return smoothstep(.35,.91,wave)*.71;}
    if(style<13.5){vec2 d=uv-vec2(.1,-.28);float r=length(d);float rays=vskinLine(atan(d.y,d.x)*1.8,.07);return max(vskinLine(r*4.5,.04),rays*.62)*.78;}
    if(style<14.5){vec2 cell=uv*7.0;float dots=1.0-smoothstep(.04,.17,length(fract(cell)-vec2(.5,.5)));return max(dots,vskinLine((uv.x+uv.y)*3.1,.035)*.52)*.84;}
    if(style<15.5){float pulse=uv.y*7.0+sin(uv.x*9.0)*.35;return max(vskinLine(pulse,.065),vskinLine(pulse*2.0,.025)*.35)*.80;}
    if(style<16.5){float q=abs(fract(a*4.0)-.5)+abs(fract(b*4.0)-.5);return (1.0-smoothstep(.1,.18,abs(q-.45)))*.72;}
    if(style<17.5){float crown=abs(fract(uv.x*5.0)-.5);return max(vskinLine(uv.y*4.0+crown*1.1,.055),vskinLine(uv.y*4.0,.025)*.45)*.86;}
    if(style<18.5){vec2 q=vec2(uv.x*7.0+floor(uv.y*5.0)*.23,uv.y*5.0);return max(vskinLine(q.x,.045)*step(.25,fract(q.y)),vskinLine(q.y,.06))*.76;}
    if(style<19.5){float topology=sin(uv.x*11.0+cos(uv.y*9.0))+sin(uv.y*15.0+cos(uv.x*6.0));return vskinLine(topology*1.4,.04)*.84;}
    if(style<20.5){float drift=fract(a*2.7+sin(b*5.0)*.09);return smoothstep(.16,.21,drift)*(1.0-smoothstep(.57,.63,drift))*.93;}
    if(style<21.5){float ribbon=fract(uv.x*3.1+abs(fract(uv.y*2.2)-.5)*1.5);return smoothstep(.14,.20,ribbon)*(1.0-smoothstep(.51,.56,ribbon))*.95;}
    if(style<22.5){vec2 q=vec2(a*4.3,b*4.3);float facet=fract(q.x)+fract(q.y);return (step(.85,facet)*.70+step(1.43,facet)*.25)*(.55+.45*vskinRandom(floor(q)));}
    if(style<23.5){vec2 q=uv*vec2(4.0,5.0);q.x+=.5*mod(floor(q.y),2.0);float arc=fract(q.y)-.23*cos(fract(q.x)*6.2831853);return smoothstep(.12,.72,arc)*.81;}
    if(style<24.5){float lava=sin(uv.x*10.0+sin(uv.y*7.0)*2.1)*sin(uv.y*12.0+cos(uv.x*9.0)*1.3);return smoothstep(-.24,.63,lava)*.91;}
    if(style<25.5){float current=fract(uv.x*2.4+sin(uv.y*8.0+uv.x*5.0)*.22);return smoothstep(.12,.18,current)*(1.0-smoothstep(.53,.68,current))*.93;}
    if(style<26.5){vec2 d=uv*vec2(.90,1.25)-vec2(.10,-.18);float r=length(d);return max(vskinLine(r*4.5,.12),vskinLine(r*9.0,.045)*.68)*.94;}
    if(style<27.5){float aurora=.5+.5*sin(uv.x*14.0+sin(uv.y*8.0)*2.3);return smoothstep(.23,.89,aurora)*.87;}
    if(style<28.5){vec2 cell=uv*7.0;float constellation=1.0-smoothstep(.04,.18,length(fract(cell)-.5));return max(constellation,max(vskinLine(cell.x,.018),vskinLine(cell.y,.018))*.45)*.86;}
    if(style<29.5){vec2 q=vec2(a,b)*4.0;float node=length(fract(q)-.5);return max(vskinLine(q.x,.045)*step(.25,fract(q.y)),1.0-smoothstep(.12,.21,node))*.90;}
    if(style<30.5){float wave=sin(a*15.0+cos(b*8.0)*1.25);return smoothstep(-.28,.6,wave)*.85;}
    if(style<31.5){vec2 q=uv*vec2(4.0,6.0);return max(vskinLine(q.x,.028)*step(.25,fract(q.y)),vskinLine(q.y,.04)*step(.4,fract(q.x)))*.80;}
    if(style<32.5){vec2 d=vec2(a,b)*3.1;float x=abs(fract(d.x)-.5),y=abs(fract(d.y)-.5);return (1.0-smoothstep(.03,.08,abs(max(x,y)-.34)))*.91;}
    if(style<33.5){float bolt=fract(uv.x*2.7+abs(fract(uv.y*6.0)-.5)*.8);return (1.0-smoothstep(.12,.25,bolt))*step(.15,fract(uv.y*3.0))*.83;}
    vec2 d=uv*vec2(1.05,1.30)-vec2(.13,-.1);float r=length(d);return max(vskinLine(r*4.2,.09),vskinLine(atan(d.y,d.x)*1.8,.023)*step(.15,r))*.89;
  }
  float vskinSecond(vec3 p,float style){
    if(style<19.5)return 0.0;
    vec2 uv=vec2(p.z+p.x*0.47,p.y+p.x*0.61);
    float a=uv.x+uv.y,b=uv.x-uv.y;
    if(style<20.5){float drift=fract(a*2.7+sin(b*5.0)*.09);return max(vskinLine(drift+0.12,.025),vskinLine(drift+0.37,.018))*.88;}
    if(style<21.5){float ribbon=fract(uv.x*3.1+abs(fract(uv.y*2.2)-.5)*1.5);return vskinLine(ribbon+.28,.048)*.85;}
    if(style<22.5){vec2 q=vec2(a*4.3,b*4.3);return max(vskinLine(q.x+.5,.017),max(vskinLine(q.y+.5,.017),vskinLine(q.x+q.y+.5,.018)))*.95;}
    if(style<23.5){vec2 q=uv*vec2(4.0,5.0);q.x+=.5*mod(floor(q.y),2.0);float arc=fract(q.y)-.23*cos(fract(q.x)*6.2831853);return vskinLine(arc+.5,.028)*.83;}
    if(style<24.5){float lava=sin(uv.x*10.0+sin(uv.y*7.0)*2.1)*sin(uv.y*12.0+cos(uv.x*9.0)*1.3);return (1.0-smoothstep(.025,.105,abs(lava-.30)))*.96;}
    if(style<25.5){float current=fract(uv.x*2.4+sin(uv.y*8.0+uv.x*5.0)*.22);return max(vskinLine(current-.16,.026),vskinLine(current+.15,.018))*.91;}
    if(style<26.5){vec2 d=uv*vec2(.90,1.25)-vec2(.10,-.18);float r=length(d);float rays=vskinLine(atan(d.y,d.x)*1.91,.013);return max(vskinLine(r*4.5+.11,.026),rays*step(.18,r)*.58)*.96;}
    if(style<27.5){float ribbon=.5+.5*sin(uv.y*11.0+cos(uv.x*8.0)*2.5);return smoothstep(.45,.92,ribbon)*.80;}
    if(style<28.5){vec2 q=uv*12.0;return (1.0-smoothstep(.04,.09,length(fract(q)-.5)))*step(.7,vskinRandom(floor(q)))*.93;}
    if(style<29.5){vec2 q=vec2(a,b)*4.0;return max(vskinLine(q.y,.018),vskinLine(q.x,.018)*vskinLine(q.y,.09))*.91;}
    if(style<30.5){float pulse=cos(b*17.0+sin(a*8.0)*2.0);return (1.0-smoothstep(.05,.19,abs(pulse)))*.84;}
    if(style<31.5){vec2 q=uv*vec2(4.0,6.0);return max(vskinLine(q.x+.12,.013)*step(.6,fract(q.y)),vskinLine(q.y+.12,.013)*step(.6,fract(q.x)))*.88;}
    if(style<32.5){vec2 d=vec2(a,b)*3.1;return max(vskinLine(d.x,.015),vskinLine(d.y,.015))*.86;}
    if(style<33.5){float pulse=a*4.0+abs(fract(b*5.0)-.5);return vskinLine(pulse,.037)*.95;}
    vec2 d=uv*vec2(1.05,1.30)-vec2(.13,-.1);return vskinLine(length(d)*8.4+.22,.026)*.92;
  }
`;

function snapshot(material) {
  let original = snapshots.get(material);
  if (!original) {
    original = {
      color: material.color.clone(), emissive: material.emissive?.clone(),
      emissiveIntensity: material.emissiveIntensity, roughness: material.roughness, metalness: material.metalness,
      compile: material.onBeforeCompile, cache: material.customProgramCacheKey, uniforms:null,
    };
    snapshots.set(material, original);
  }
  return original;
}
function configurePattern(material, config, original, strength=1) {
  if (!original.uniforms) {
    const uniforms = { vectorSkinPattern:{value:config.pattern}, vectorSkinInk:{value:new THREE.Color(config.patternColor)}, vectorSkinSecondary:{value:new THREE.Color(config.secondaryColor??config.patternColor)}, vectorSkinStrength:{value:strength} };
    original.uniforms = uniforms;
    material.onBeforeCompile = function(shader,renderer) {
      original.compile.call(this,shader,renderer);
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vVectorSkinPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nvVectorSkinPosition = transformed;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>',`#include <common>\n${shaderPattern}`).replace('#include <color_fragment>','#include <color_fragment>\nfloat vectorSkinBlend=vskinMask(vVectorSkinPosition,vectorSkinPattern);\ndiffuseColor.rgb=mix(diffuseColor.rgb,vectorSkinInk,vectorSkinBlend*vectorSkinStrength);\ndiffuseColor.rgb=mix(diffuseColor.rgb,vectorSkinSecondary,vskinSecond(vVectorSkinPosition,vectorSkinPattern)*vectorSkinStrength);');
    };
    material.customProgramCacheKey = () => 'vector-armory-surface-v1';
    material.needsUpdate = true;
  } else {
    original.uniforms.vectorSkinPattern.value=config.pattern;
    original.uniforms.vectorSkinInk.value.set(config.patternColor);
    original.uniforms.vectorSkinSecondary.value.set(config.secondaryColor??config.patternColor);
    original.uniforms.vectorSkinStrength.value=strength;
  }
}
function restore(material, original) {
  material.color.copy(original.color);
  if (original.emissive) material.emissive.copy(original.emissive);
  for (const prop of ['emissiveIntensity','roughness','metalness']) if (original[prop] !== undefined) material[prop]=original[prop];
  if(original.uniforms) {
    material.onBeforeCompile=original.compile;
    material.customProgramCacheKey=original.cache;
    original.uniforms=null;
    material.needsUpdate=true;
  }
}
const roles=new Set(['weapon-shell','weapon-shell-light','weapon-dark','weapon-accent','weapon-glow']);

/** Apply only appearance. Returns false for missing model or invalid ID. */
export function applyWeaponSkin(model,skinId=DEFAULT_WEAPON_SKIN) {
  if(!model?.userData?.materials || (skinId!==DEFAULT_WEAPON_SKIN && !Object.hasOwn(ALL_SKIN_BY_ID,skinId)))return false;
  if(model.userData.skinId===skinId)return true;
  const config=ALL_SKIN_BY_ID[skinId];
  for(const material of model.userData.materials){
    if(!roles.has(material.name))continue;
    const original=snapshot(material);
    if(!config){restore(material,original);continue;}
    switch(material.name){
      case 'weapon-shell':
      case 'weapon-shell-light':
        material.color.set(material.name==='weapon-shell' ? config.color : config.plate);
        material.roughness=config.roughness;
        material.metalness=config.metalness;
        configurePattern(material,config,original);
        break;
      case 'weapon-dark':
        if(config.series==='detail'||config.series==='archive')configurePattern(material,config,original,.34);
        else if(original.uniforms)restore(material,original);
        material.color.set(config.dark);break;
      case 'weapon-accent': material.color.set(config.accent);material.emissive.set(config.accent);break;
      case 'weapon-glow': material.color.set(config.accent);break;
    }
  }
  model.userData.skinId=skinId;
  return true;
}
