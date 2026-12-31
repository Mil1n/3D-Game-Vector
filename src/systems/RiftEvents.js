import * as THREE from 'three';
import { WORLD_EVENT_PROFILES, getWorldWeather } from '../configs/worldEventProfiles.js';

export const RIFT_PROFILES = Object.freeze({
  'night-district': {
    boss: 'night-overseer', bossName: 'Ночной Архонт', regular: ['sentinel','skitter'],
    requiredAnomaly: 'kineticSurge', escalation: 'collect',
    events: [
      {name:'НЕОНОВЫЙ ПОТОК', detail:'Уличные энергоканалы ускоряют движение и восстановление рывка.', duration:15, speedScale:1.16,dashScale:.80},
      {name:'ТЕНЕВОЙ ТАЙНИК', detail:'Архив городских контуров открывает временный ресурсный импульс.', duration:12,reward:'ammo'},
    ],
  },
  'iron-foundry': {
    boss: 'foundry-titan',bossName:'Литейный Титан', regular:['sentinel','trooper'],
    requiredAnomaly:'supply',escalation:'hold',
    events:[
      {name:'ОХЛАЖДЕНИЕ РЕАКТОРА',detail:'Цикл охлаждения восстанавливает часть брони.',duration:14,reward:'armor'},
      {name:'КИНЕТИЧЕСКАЯ ПЕРЕДАЧА',detail:'Промышленная сеть ускоряет перемещение и рывок.',duration:18,speedScale:1.12,dashScale:.72},
    ],
  },
  'frost-station':{
    boss:'frost-archon',bossName:'Криоархонт',regular:['skitter','hunter'],
    requiredAnomaly:'lowGravity',escalation:'collect',
    events:[
      {name:'ТЕПЛОВОЙ КОНТУР',detail:'Тепло лаборатории восстанавливает запас здоровья.',duration:14,reward:'health'},
      {name:'ПОЛЯРНОЕ СИЯНИЕ',detail:'Фазовое поле позволяет легче преодолевать подъёмы.',duration:18,gravityScale:.78,speedScale:1.08},
    ],
  },
  'orbital-rift':{
    boss:'orbital-leviathan',bossName:'Орбитальный Левиафан',regular:['sentinel','skitter'],
    requiredAnomaly:'lowGravity',escalation:'hold',
    events:[
      {name:'ОРБИТАЛЬНОЕ ОКНО',detail:'Пониженная гравитация облегчает вертикальный паркур.',duration:16,gravityScale:.68},
      {name:'ИМПУЛЬСНОЕ ПОЛЕ',detail:'Станция на короткое время ускоряет оператора.',duration:14,dashScale:.72,speedScale:1.12},
    ],
  },
});
const finitePosition=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);

export class RiftEvents {
  constructor({scene,player,eventBus,onModifier,onReward,canDiscover,getEventTargets,canReachEventTarget}){
    this.scene=scene;this.player=player;this.eventBus=eventBus;this.onModifier=onModifier;this.onReward=onReward;this.canDiscover=canDiscover;
    this.getEventTargets=getEventTargets;this.canReachEventTarget=canReachEventTarget;
    this.markerGroup=new THREE.Group();this.markerGroup.name='rift-secrets';scene?.add(this.markerGroup);
    this.markerGeometry=new THREE.OctahedronGeometry(.17);
    this.markerMaterial=new THREE.MeshBasicMaterial({color:0x85e6d9});
    this.markers=[];
    this.goalGeometry=new THREE.OctahedronGeometry(.42);
    this.goalMaterial=new THREE.MeshBasicMaterial({color:0x69ffd0});
    this.goalMarker=new THREE.Mesh(this.goalGeometry,this.goalMaterial);
    this.goalMarker.name='breach-world-cache';this.goalMarker.userData.visualOnly=true;this.goalMarker.raycast=()=>{};this.goalMarker.visible=false;
    this.goalRingGeometry=new THREE.RingGeometry(.48,.62,24);
    const ring=new THREE.Mesh(this.goalRingGeometry,this.goalMaterial);ring.rotation.x=-Math.PI/2;ring.position.y=-1.24;ring.userData.visualOnly=true;ring.raycast=()=>{};this.goalMarker.add(ring);
    this.goalBeamGeometry=new THREE.CylinderGeometry(.028,.028,1.3,6);
    this.goalBeamMaterial=new THREE.MeshBasicMaterial({color:0x69ffd0,transparent:true,opacity:.45,depthWrite:false});
    const beam=new THREE.Mesh(this.goalBeamGeometry,this.goalBeamMaterial);beam.position.y=-.66;beam.userData.visualOnly=true;beam.raycast=()=>{};this.goalMarker.add(beam);
    this.reset();
  }

  reset({mapConfig=null,combat=false,random=Math.random,worldEvents=false,weatherSeed=0}={}){
    this.legacyProfile=mapConfig&&RIFT_PROFILES[mapConfig.id]||null;
    this.worldProfile=worldEvents&&mapConfig?WORLD_EVENT_PROFILES[mapConfig.id]??null:null;
    this.mapId=mapConfig?.id;this.weatherSeed=Number(weatherSeed)>>>0;
    this.profile=this.legacyProfile||this.worldProfile;
    this.eventPool=[...(this.legacyProfile?.events??[]),...(this.worldProfile?.events??[])];
    this.random=random;this.combat=combat;this.time=0;this.next=18;this.current=null;this.last=-1;
    this.suspended=false;this.completedEvents=0;this.lastPosition=null;this.discovered=new Set();this.actions=new Map();this.sequenceCooldown=0;this.comboCount=0;
    this.secrets=(this.profile && Array.isArray(mapConfig?.rift?.secrets)?mapConfig.rift.secrets:[]).filter(s=>s&&typeof s.id==='string'&&finitePosition(s.position)).map(s=>({...s,point:new THREE.Vector3(...s.position)}));
    this.districts=(this.profile && Array.isArray(mapConfig?.rift?.districts)?mapConfig.rift.districts:[]).filter(d=>d&&finitePosition(d.position));
    this.markerGroup.clear();this.markers=[];this.goalMarker.visible=false;this.markerGroup.add(this.goalMarker);
    for(const secret of this.secrets){
      const marker=new THREE.Mesh(this.markerGeometry,this.markerMaterial);marker.name='secret-'+secret.id;
      marker.position.copy(secret.point);marker.position.y+=.36;marker.visible=false;marker.userData.visualOnly=true;marker.raycast=()=>{};this.markerGroup.add(marker);this.markers.push(marker);
    }
    this.onModifier?.(null);
  }

  announce(title,detail,duration=3){
    this.eventBus?.emit?.('director:announcement',{title,detail,duration});
  }

  startEvent(){
    const choices=this.eventPool.map((_,i)=>i).filter(i=>i!==this.last);
    if(!choices.length)return;
    const value=Number(this.random());
    const index=choices[Math.min(choices.length-1,Math.max(0,Math.floor((Number.isFinite(value)?value:0)*choices.length)))];
    this.last=index;const event=this.eventPool[index];this.current={...event,remaining:event.duration};
    this.lastPosition=this.player?.position?.clone?.()??null;
    if(event.goal){
      const goal={...event.goal,progress:0,complete:false};
      if(goal.type==='route'){
        const targets=(this.getEventTargets?.(this.player?.position)??[]).filter(p=>p?.isVector3&&[p.x,p.y,p.z].every(Number.isFinite));
        const sample=Number(this.random());
        if(targets.length){
          goal.point=targets[Math.min(targets.length-1,Math.max(0,Math.floor((Number.isFinite(sample)?sample:0)*targets.length)))].clone();
          this.goalMarker.position.copy(goal.point);
          this.goalMarker.position.y+=.35;
          this.goalMarker.visible=true;
        }else{
          // No reachable safe target nearby: never generate a marker inside
          // an obstacle or behind a closed gate. Use measured movement instead.
          goal.type='motion';goal.target=35;
        }
      }
      if(goal.type==='actions')goal.actions=new Set();
      this.current.goal=goal;
    }
    this.onModifier?.(this.current);
    if(event.reward&&!event.goal)this.onReward?.(event.reward);
    this.announce(event.name,event.goal ? event.detail+' '+this.goalText() : event.detail,4);
  }

  goalText(){
    const goal=this.current?.goal;if(!goal)return '';
    if(goal.complete)return 'Событие выполнено · награда получена';
    if(goal.type==='motion')return `Маршрут: ${Math.floor(goal.progress)}/${goal.target} м`;
    if(goal.type==='actions')return `Разные паркур-манёвры: ${goal.progress}/${goal.target}`;
    const p=this.player?.position;
    const dist=p&&goal.point?Math.ceil(p.distanceTo(goal.point)):null;
    return 'Мятный маркер связи'+(Number.isFinite(dist)?` · ${dist} м`:'');
  }

  completeGoal(){
    const goal=this.current?.goal;
    if(!goal||goal.complete||!this.combat||this.suspended)return;
    goal.complete=true;goal.progress=goal.target;this.goalMarker.visible=false;
    this.completedEvents++;
    if(this.current.reward)this.onReward?.(this.current.reward);
    this.announce('КОНТУР ВЫПОЛНЕН','Ресурсный бонус получен · '+this.current.name,3);
  }

  updateGoal(dt){
    const goal=this.current?.goal,p=this.player?.position;
    if(!goal||goal.complete||!p)return;
    if(goal.type==='route'&&goal.point){
      if(p.distanceTo(goal.point)<=1.8&&(this.canReachEventTarget?.(goal.point,p)??true))this.completeGoal();
    }
    if(goal.type==='motion'){
      const distance=this.lastPosition?Math.hypot(p.x-this.lastPosition.x,p.z-this.lastPosition.z):0;
      // Do not reward teleports/reset or exceptional debug frame jumps.
      const plausible=Math.min(3,dt*22);
      if(Number.isFinite(distance)&&distance<=plausible+.02)goal.progress=Math.min(goal.target,goal.progress+distance);
      if(goal.progress>=goal.target)this.completeGoal();
    }
    if(this.lastPosition)this.lastPosition.copy(p);else this.lastPosition=p.clone();
  }

  update(dt){
    if(!this.profile||this.suspended||!Number.isFinite(dt)||dt<=0)return;
    this.time+=dt;
    if(this.current){
      this.current.remaining-=dt;
      if(this.current.remaining<=0){this.current=null;this.goalMarker.visible=false;this.lastPosition=null;this.onModifier?.(null);this.next=this.time+20+this.random()*8;}
      else this.updateGoal(dt);
    } else if(this.combat&&this.time>=this.next)this.startEvent();
    const p=this.player?.position;
    if(!p)return;
    this.secrets.forEach((s,i)=>{
      const close=Math.hypot(s.point.x-p.x,s.point.z-p.z);
      const vertical=Math.abs(s.point.y+1-p.y);
      const found=this.discovered.has(s.id);
      const available=(!found&&close<=6&&vertical<2.8) && (this.canDiscover?.(s,p)??true);
      this.markers[i].visible=available;
      if(available&&close<1.6&&vertical<1.8){
        this.discovered.add(s.id);this.markers[i].visible=false;
        if(this.combat)this.onReward?.('secret');
        this.announce('ТАЙНИК ОБНАРУЖЕН',String(s.name??s.id)+' · '+this.discovered.size+'/'+this.secrets.length,3);
      }
    });
    for(const [key,t] of this.actions)if(this.time-t>4.5)this.actions.delete(key);
  }

  traversal(action){
    if(!this.profile||!this.combat||this.suspended)return;
    const goal=this.current?.goal;
    if(goal?.type==='actions'&&!goal.complete&&typeof action==='string'&&action){
      goal.actions.add(action);goal.progress=goal.actions.size;
      if(goal.progress>=goal.target)this.completeGoal();
    }
    if(!this.legacyProfile||this.time<this.sequenceCooldown)return;
    this.actions.set(action,this.time);
    if(this.actions.size>=3){
      this.actions.clear();this.sequenceCooldown=this.time+15;this.comboCount++;
      this.onReward?.('combo');
      this.announce('ПАРКУР // СВЯЗКА','Три разных манёвра · фазовый бонус',2.5);
    }
  }

  suspend(){if(!this.profile)return;this.suspended=true;this.goalMarker.visible=false;this.onModifier?.(null);}
  resume(){if(!this.profile)return;this.suspended=false;this.lastPosition=this.player?.position?.clone?.()??null;this.goalMarker.visible=!!(this.current?.goal?.point&&!this.current.goal.complete);this.onModifier?.(this.current);}
  stop(){this.suspend();this.current=null;this.goalMarker.visible=false;this.markers.forEach(m=>{m.visible=false});}
  snapshot(){
    if(!this.profile)return null;
    const p=this.player?.position;let district=null;let distance=Infinity;
    if(p)for(const d of this.districts){const ds=Math.hypot(p.x-d.position[0],p.z-d.position[2]);if(ds<distance){distance=ds;district=d.name;}}
    return {eventName:this.current?.name??null,remaining:Math.max(0,Math.ceil(this.current?.remaining??0)),detail:this.current?.detail??'',discovered:this.discovered.size,total:this.secrets.length,district,combo:this.comboCount,
      ...(this.worldProfile?{weather:getWorldWeather(this.mapId,this.time,this.weatherSeed),eventGoal:this.goalText(),completedEvents:this.completedEvents}:{}),
    };
  }
  dispose(){this.stop();this.markerGroup.removeFromParent();this.markerGroup.clear();this.markerGeometry.dispose();this.markerMaterial.dispose();this.goalGeometry.dispose();this.goalMaterial.dispose();this.goalRingGeometry.dispose();this.goalBeamGeometry.dispose();this.goalBeamMaterial.dispose();}
}
