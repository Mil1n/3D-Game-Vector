import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const CITY_ID='night-city';
const DOOR_TIME=.62;
const RANGE=3.2;
const COLLISION_GROUP=2; // Arena raycast and ordinary world collision mask.
const BLOCK_MARGIN=.24;
const vector = values => Array.isArray(values)&&values.length===3&&values.every(Number.isFinite);
const finitePoint = p => p&&[p.x,p.y,p.z].every(Number.isFinite);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const smooth = t=>t*t*(3-2*t);
const overlap=(amin,amax,bmin,bmax)=>amin<bmax&&amax>bmin;
const horizontalDistance=(p,x,z,hx,hz)=>Math.hypot(Math.max(0,Math.abs(p.x-x)-hx),Math.max(0,Math.abs(p.z-z)-hz));

/**
 * Optional indoor-city doors and physical lift call controls.
 * Doors retain their real collision blocker while opening and only restore it
 * after the entire closing prism is clear. No visual/interactions alter arena
 * objectives, damage, loot or scoring; all clocks are fixed-step gameplay time.
 * Breakable city clutter uses the separate ExplosivePropSystem on rift.breakables.
 */
export class CityInteractionSystem {
  constructor({scene,world,arena,eventBus=null,player=null,enemySystem=null,mapConfig=arena?.mapConfig}={}) {
    if(!scene?.add||!world?.addBody)throw new TypeError('City interactions require a THREE scene and cannon world.');
    this.scene=scene;this.world=world;this.arena=arena;this.eventBus=eventBus;this.player=player;this.enemySystem=enemySystem;
    this.disposed=false;
    this.doors=[];
    this.group=new THREE.Group();this.group.name='CITY_INTERACTIONS';scene.add(this.group);
    this.geometry=new THREE.BoxGeometry(1,1,1);
    this.materials={
      shell:new THREE.MeshStandardMaterial({color:0x344c61,roughness:.5,metalness:.48}),
      inner:new THREE.MeshStandardMaterial({color:0x607a88,roughness:.64,metalness:.34}),
      strips:new THREE.MeshStandardMaterial({color:0x4effe6,emissive:0x0d8078,emissiveIntensity:1.45,roughness:.4,metalness:.22}),
      indicatorClosed:new THREE.MeshStandardMaterial({color:0xff9f64,emissive:0xdb5520,emissiveIntensity:1.65}),
      indicatorOpen:new THREE.MeshStandardMaterial({color:0x73ffe0,emissive:0x0aba93,emissiveIntensity:1.65}),
    };
    this.collisionMaterial=arena?.collisionMaterial??new CANNON.Material('city-door');
    this.direction=new THREE.Vector3();this.origin=new THREE.Vector3();this.target=new THREE.Vector3();
    this.setMap(mapConfig);
  }

  _emit(type,payload) {this.eventBus?.emit?.(type,payload);}

  setMap(mapConfig) {
    if(this.disposed)return false;
    this._clear();
    this.mapConfig=mapConfig;
    if(mapConfig?.id!==CITY_ID)return false;
    const ids=new Set();
    for(const entry of mapConfig.cityInteractions?.doors??[]){
      if(this.doors.length>=32)break;
      if(typeof entry?.id!=='string'||!entry.id||ids.has(entry.id)||!vector(entry.position)||!vector(entry.size)
        ||entry.size.some(n=>n<.1||n>16)||entry.axis&&entry.axis!=='y')continue;
      ids.add(entry.id);this._makeDoor(entry);
    }
    this.reset();
    return true;
  }

  _part(group,size,offset,material) {
    const mesh=new THREE.Mesh(this.geometry,material);
    mesh.scale.set(...size);mesh.position.set(...offset);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  }

  _makeDoor(entry) {
    const pos=new THREE.Vector3().fromArray(entry.position);
    const size=new THREE.Vector3().fromArray(entry.size);
    const doorMesh=new THREE.Group();doorMesh.name='CITY_DOOR_'+entry.id;
    doorMesh.userData.cityDoor=true;doorMesh.position.copy(pos);
    this._part(doorMesh,[size.x,size.y,size.z],[0,0,0],this.materials.shell);
    // Axis-aligned layered faceted sci-fi panel. Keep all protrusions inside
    // the collider envelope (including luminous lines and decorative braces).
    const xThin=size.x<size.z;
    for(const side of [-1,1]){
      const normal=(xThin?size.x:size.z)*.46*side;
      const panelSize=xThin?[size.x*.07,size.y*.75,size.z*.79]:[size.x*.79,size.y*.75,size.z*.07];
      const panelOffset=xThin?[normal,0,0]:[0,0,normal];
      this._part(doorMesh,panelSize,panelOffset,this.materials.inner);
      for(const sign of [-1,1]){
        const stripeSize=xThin?[size.x*.08,size.y*.065,size.z*.72]:[size.x*.72,size.y*.065,size.z*.08];
        this._part(doorMesh,stripeSize,[panelOffset[0],sign*size.y*.245,panelOffset[2]],this.materials.strips);
      }
    }
    const sign=new THREE.Group();sign.name='CITY_DOOR_SIGNAL_'+entry.id;sign.position.copy(pos);
    sign.position.y+=size.y/2+.065;
    const lamp=this._part(sign,xThin?[size.x*.8,.11,size.z*.84]:[size.x*.84,.11,size.z*.8],[0,0,0],this.materials.indicatorClosed);
    lamp.castShadow=false;lamp.userData.visualOnly=true;
    this.group.add(doorMesh,sign);
    const body=new CANNON.Body({
      mass:0,type:CANNON.Body.STATIC,material:this.collisionMaterial,
      shape:new CANNON.Box(new CANNON.Vec3(size.x/2,size.y/2,size.z/2)),
      position:new CANNON.Vec3(pos.x,pos.y,pos.z),collisionFilterGroup:COLLISION_GROUP,collisionFilterMask:-1,
    });
    body.name='CITY_DOOR_'+entry.id;
    body.userData={arena:true,arenaWall:true,blocksLineOfSight:true,cityDoor:true,doorId:entry.id};
    this.doors.push({id:entry.id,name:String(entry.name??'Городская дверь'),position:pos,size,body,mesh:doorMesh,sign,lamp,
      progress:0,targetOpen:false,initialOpen:entry.startOpen===true,state:'closed'});
  }

  _setCollider(door,solid) {
    if(solid&&door.body.world!==this.world){
      this.world.addBody(door.body);
      door.body.aabbNeedsUpdate=true;door.body.updateAABB();this.world.broadphase.dirty=true;
    }else if(!solid&&door.body.world===this.world){
      this.world.removeBody(door.body);this.world.broadphase.dirty=true;
    }
  }

  _syncDoor(door) {
    // Retract below the real existing floor, no protrusion onto the roof.
    door.mesh.position.y=door.position.y-(door.size.y+.22)*smooth(door.progress);
    door.mesh.visible=door.progress<1;
    door.lamp.material=door.targetOpen?this.materials.indicatorOpen:this.materials.indicatorClosed;
  }

  _occupied(door,position=null) {
    const {x,y,z}=door.position, hx=door.size.x/2+BLOCK_MARGIN, hy=door.size.y/2+BLOCK_MARGIN,hz=door.size.z/2+BLOCK_MARGIN;
    const within=(a,b,c,d,e,f)=>overlap(a,b,x-hx,x+hx)&&overlap(c,d,y-hy,y+hy)&&overlap(e,f,z-hz,z+hz);
    for(const actor of this.world.bodies){
      if(actor===door.body||actor.userData?.arena||actor.type===CANNON.Body.STATIC||!actor.collisionResponse)continue;
      // updateAABB regardless of dirty flag, since manually positioned actors
      // can be teleported before the next world step. Include the next .05s
      // movement envelope so fast dash entry cannot emerge inside the panel.
      actor.updateAABB();
      const a=actor.aabb,v=actor.velocity;const dx=(v?.x||0)*.05,dy=(v?.y||0)*.05,dz=(v?.z||0)*.05;
      if(within(a.lowerBound.x+Math.min(dx,0),a.upperBound.x+Math.max(dx,0),
        a.lowerBound.y+Math.min(dy,0),a.upperBound.y+Math.max(dy,0),
        a.lowerBound.z+Math.min(dz,0),a.upperBound.z+Math.max(dz,0)))return true;
    }
    // Robots use navigation roots rather than Cannon bodies. Check their
    // occupied footprint as well; include a small forward-motion allowance.
    for(const enemy of this.enemySystem?.enemies??[]){
      if(enemy.dead)continue;
      const p=enemy.root?.position;
      if(!finitePoint(p))continue;
      const r=clamp(Number(enemy.config?.radius)||.5,.25,5)+.2;
      const h=clamp(Number(enemy.config?.height)||1.8,.5,8);
      if(within(p.x-r,p.x+r,p.y,p.y+h,p.z-r,p.z+r))return true;
    }
    // Also cover a player-like position supplied by caller on isolated previews.
    if(!this.player?.body&&finitePoint(position)&&within(position.x-.5,position.x+.5,position.y-.9,position.y+.9,position.z-.5,position.z+.5))return true;
    return false;
  }

  _doorCandidate(door,position) {
    const pos=door.position,size=door.size;
    if(Math.abs(position.y-pos.y)>size.y/2+1.15)return null;
    const distance=horizontalDistance(position,pos.x,pos.z,size.x/2,size.z/2);
    if(distance>RANGE)return null;
    // Do not operate a hidden panel through the building's side wall.
    this.origin.set(position.x,position.y+.25,position.z);
    this.target.set(pos.x,clamp(this.origin.y,pos.y-size.y/2+.15,pos.y+size.y/2-.15),pos.z);
    this.direction.subVectors(this.target,this.origin);
    const length=this.direction.length();
    if(length>.06&&this.arena?.raycastWorld){
      const hit=this.arena.raycastWorld(this.origin,this.direction.normalize(),Math.max(0,length-.04));
      if(hit?.hit&&hit.body!==door.body)return null;
    }
    const closing=door.targetOpen;
    const blocked=closing&&this._occupied(door,position);
    return {id:door.id,kind:'door',key:'KeyG',distance,available:!blocked,
      label:door.name+' · '+(blocked?'проём занят':closing?'Закрыть':'Открыть'),door};
  }

  _liftCandidate(platform,position) {
    const {config,body}=platform;
    if(!config?.size||!body||!(config.topY>.2)||!(config.travelSeconds>0)||!(config.dwellSeconds>0))return null;
    const bottom=.05,top=config.topY;
    if(Math.min(Math.abs(position.y-bottom-1),Math.abs(position.y-top-1))>2.05)return null;
    const distance=horizontalDistance(position,body.position.x,body.position.z,config.size[0]/2,config.size[2]/2);
    if(distance>1.8)return null;
    const d=config.dwellSeconds,t=config.travelSeconds,cycle=2*(d+t),phase=((platform.clock%cycle)+cycle)%cycle;
    const atBottom=phase<d,atTop=phase>=d+t&&phase<2*d+t;
    const actual=body.position.y+config.size[1]/2;
    const ready=atBottom&&Math.abs(actual-bottom)<.12||atTop&&Math.abs(actual-top)<.12;
    const endpoint=atBottom?bottom:top;
    const nearLift=Math.abs(position.y-endpoint-1)<2.05;
    return {id:config.id,kind:'lift',distance,key:'KeyG',available:ready&&!platform.blocked,
      label:(config.name??'Подъёмник')+' · '+(platform.blocked?'Ожидает свободный проём':!ready?'В пути':nearLift?'Отправить':'Вызвать'),
      platform,advance:ready?(atBottom?d:2*d+t)-phase:0};
  }

  _nearest(position=this.player?.position) {
    if(this.disposed||this.mapConfig?.id!==CITY_ID||!finitePoint(position))return null;
    let best=null;
    const consider=c=>{if(c&&(!best||c.distance<best.distance||c.distance===best.distance&&c.id<best.id))best=c;};
    for(const door of this.doors)consider(this._doorCandidate(door,position));
    for(const platform of this.arena?.platforms??[])consider(this._liftCandidate(platform,position));
    return best;
  }

  getPrompt(position=this.player?.position) {
    const c=this._nearest(position);if(!c)return null;
    return {id:c.id,kind:c.kind,key:c.key,label:c.label,available:c.available};
  }

  interact(position=this.player?.position) {
    const c=this._nearest(position);
    if(!c)return false;
    if(!c.available){
      const result={ok:false,id:c.id,kind:c.kind,reason:'blocked',label:c.label,position:c.door?.position.clone()??new THREE.Vector3(c.platform.body.position.x,c.platform.body.position.y,c.platform.body.position.z)};
      this._emit('city:interaction-blocked',result);return result;
    }
    if(c.kind==='lift'){
      // End only the stationary dwell; Arena computes kinematic target
      // velocity and descender safety on the next real fixed step.
      c.platform.clock+=c.advance;
      const result={ok:true,id:c.id,kind:c.kind,label:c.label,position:new THREE.Vector3(c.platform.body.position.x,c.platform.body.position.y,c.platform.body.position.z)};
      this._emit('city:lift-called',result);return result;
    }
    const door=c.door;
    door.targetOpen=!door.targetOpen;
    door.state=door.targetOpen?(door.progress===1?'open':'opening'):(door.progress===0?'closed':'closing');
    this._syncDoor(door);
    const result={ok:true,id:door.id,kind:'door',open:door.targetOpen,label:c.label,position:door.position.clone()};
    this._emit('city:door-moving',result);return result;
  }

  fixedUpdate(deltaSeconds=1/60,position=this.player?.position) {
    if(this.disposed||this.mapConfig?.id!==CITY_ID)return;
    const dt=clamp(Number(deltaSeconds)||0,0,.05);
    if(!dt)return;
    for(const door of this.doors){
      if(!door.targetOpen&&door.progress>0&&this._occupied(door,position)){
        door.targetOpen=true;door.state=door.progress===1?'open':'opening';
        this._emit('city:interaction-blocked',{id:door.id,kind:'door',reason:'occupied',label:door.name+' · Проём занят, дверь открывается',position:door.position.clone()});
      }
      const target=door.targetOpen?1:0;
      if(door.progress!==target){
        door.progress=clamp(door.progress+Math.sign(target-door.progress)*dt/DOOR_TIME,0,1);
        // Keep a blocker for the entire opening transition; when closing,
        // restore it only after the fully clear closure. If reversed during
        // opening, the old blocker remains safe; a fully open door has none.
        if(door.progress>=1-1e-8){
          door.progress=1;door.state='open';this._setCollider(door,false);
          this._emit('city:door-settled',{id:door.id,open:true,position:door.position.clone()});
        }else if(door.progress<=1e-8&&!door.targetOpen){
          door.progress=0;door.state='closed';this._setCollider(door,true);
          this._emit('city:door-settled',{id:door.id,open:false,position:door.position.clone()});
        }
      }
      this._syncDoor(door);
    }
  }

  getState() {
    return {enabled:!this.disposed&&this.mapConfig?.id===CITY_ID,
      doors:this.doors.map(d=>({id:d.id,name:d.name,state:d.state,open:d.progress===1,progress:d.progress,solid:d.body.world===this.world})),
      lifts:(this.mapConfig?.id===CITY_ID?this.arena?.platforms??[]:[]).map(p=>({id:p.config.id,position:p.body.position.y+p.config.size[1]/2,blocked:Boolean(p.blocked)}))};
  }

  reset() {
    if(this.disposed)return;
    for(const door of this.doors){
      // A caller may reset while an actor still occupies the aperture. Keep
      // it open, but normal match reset after clearing actors is deterministic.
      const open=door.initialOpen||this._occupied(door,this.player?.position);
      door.targetOpen=open;door.progress=open?1:0;door.state=open?'open':'closed';
      this._setCollider(door,!open);this._syncDoor(door);
    }
  }

  _clear() {
    for(const door of this.doors)this._setCollider(door,false);
    this.doors.length=0;this.group.clear();
  }

  dispose() {
    if(this.disposed)return;
    this._clear();this.disposed=true;this.group.removeFromParent();
    this.geometry.dispose();for(const material of Object.values(this.materials))material.dispose();
  }
}
