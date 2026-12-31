import * as THREE from 'three';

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
  constructor({scene,player,eventBus,onModifier,onReward,canDiscover}){
    this.scene=scene;this.player=player;this.eventBus=eventBus;this.onModifier=onModifier;this.onReward=onReward;this.canDiscover=canDiscover;
    this.markerGroup=new THREE.Group();this.markerGroup.name='rift-secrets';scene?.add(this.markerGroup);
    this.markerGeometry=new THREE.OctahedronGeometry(.17);
    this.markerMaterial=new THREE.MeshBasicMaterial({color:0x85e6d9});
    this.markers=[];
    this.reset();
  }

  reset({mapConfig=null,combat=false,random=Math.random}={}){
    this.profile=mapConfig&&RIFT_PROFILES[mapConfig.id]||null;
    this.random=random;this.combat=combat;this.time=0;this.next=18;this.current=null;this.last=-1;
    this.suspended=false;this.discovered=new Set();this.actions=new Map();this.sequenceCooldown=0;this.comboCount=0;
    this.secrets=(this.profile && Array.isArray(mapConfig?.rift?.secrets)?mapConfig.rift.secrets:[]).filter(s=>s&&typeof s.id==='string'&&finitePosition(s.position)).map(s=>({...s,point:new THREE.Vector3(...s.position)}));
    this.districts=(this.profile && Array.isArray(mapConfig?.rift?.districts)?mapConfig.rift.districts:[]).filter(d=>d&&finitePosition(d.position));
    this.markerGroup.clear();this.markers=[];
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
    const choices=this.profile.events.map((_,i)=>i).filter(i=>i!==this.last);
    const index=choices[Math.min(choices.length-1,Math.max(0,Math.floor(this.random()*choices.length)))];
    this.last=index;const event=this.profile.events[index];this.current={...event,remaining:event.duration};
    this.onModifier?.(this.current);
    if(event.reward)this.onReward?.(event.reward);
    this.announce(event.name,event.detail,4);
  }

  update(dt){
    if(!this.profile||this.suspended||!Number.isFinite(dt)||dt<=0)return;
    this.time+=dt;
    if(this.current){
      this.current.remaining-=dt;
      if(this.current.remaining<=0){this.current=null;this.onModifier?.(null);this.next=this.time+20+this.random()*8;}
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
    if(!this.profile||!this.combat||this.suspended||this.time<this.sequenceCooldown)return;
    this.actions.set(action,this.time);
    if(this.actions.size>=3){
      this.actions.clear();this.sequenceCooldown=this.time+15;this.comboCount++;
      this.onReward?.('combo');
      this.announce('ПАРКУР // СВЯЗКА','Три разных манёвра · фазовый бонус',2.5);
    }
  }

  suspend(){if(!this.profile)return;this.suspended=true;this.onModifier?.(null);}
  resume(){if(!this.profile)return;this.suspended=false;this.onModifier?.(this.current);}
  stop(){this.suspend();this.current=null;this.markers.forEach(m=>{m.visible=false});}
  snapshot(){
    if(!this.profile)return null;
    const p=this.player?.position;let district=null;let distance=Infinity;
    if(p)for(const d of this.districts){const ds=Math.hypot(p.x-d.position[0],p.z-d.position[2]);if(ds<distance){distance=ds;district=d.name;}}
    return {eventName:this.current?.name??null,remaining:Math.max(0,Math.ceil(this.current?.remaining??0)),detail:this.current?.detail??'',discovered:this.discovered.size,total:this.secrets.length,district,combo:this.comboCount};
  }
  dispose(){this.stop();this.markerGroup.removeFromParent();this.markerGroup.clear();this.markerGeometry.dispose();this.markerMaterial.dispose();}
}
