import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {Arena} from '../src/world/Arena.js';
import {MAP_ORDER} from '../src/configs/mapConfigs.js';

test('seven old maps have bounded, visible detail in pre-existing batches with deterministic material finish',()=>{
  const textures=new Set();
  for(const id of MAP_ORDER.filter(id=>id!=='night-city')){
    const world=new CANNON.World(),arena=new Arena({mapId:id,quality:'high'}).build(world);
    const s=arena.scenery,stats=s.worldDetailStats;
    assert.ok(stats.added>=160,id+' adds meaningful surface details');
    assert.ok(stats.floor>=90&&stats.base>=60&&stats.detail>=30,id+' authored street/floor inlays remain visible at low quality');
    assert.ok(stats.cover+stats.facade>=20,id+' physical cover or facade dressings');
    assert.equal(stats.added,stats.floor+stats.facade+stats.cover);
    let calls=0,instances=0;
    s.root.traverse(m=>{if(m.isMesh){calls++;instances+=m.isInstancedMesh?m.count:1;}});
    assert.ok(calls<=25&&instances<=3000,id+' cap');
    assert.equal(s.worldDetailFinish.bindings.length,2);
    assert.ok(arena.materials.cover.map.name.startsWith('WORLD_DETAIL_COVER'));
    assert.equal(arena.materials.cover.map.image.width,128);
    textures.add(arena.materials.cover.map.name);
    const material=arena.materials.cover,physicalCount=world.bodies.length;
    let disposed=0;
    for(const {finish} of s.worldDetailFinish.bindings)finish.addEventListener('dispose',()=>disposed++);
    arena.applyVisualSettings({quality:'low',reducedMotion:true});
    assert.equal(s.layers.detail.visible,false);assert.equal(s.layers.base.visible,true);
    assert.equal(world.bodies.length,physicalCount);
    arena.dispose();assert.equal(disposed,2);assert.equal(material.map,null);assert.equal(world.bodies.length,0);
  }
  assert.ok(textures.size>=6,'distinct geographic equipment finishes');
});

test('all 126 physical prop clusters preserve both-phase nav, spawn, hazard, and original collider clearance',()=>{
  let clusters=0;
  const pointSegment=(x,z,a,b)=>{
    const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
  };
  for(const id of MAP_ORDER.filter(id=>id!=='night-city')){
    const world=new CANNON.World(),arena=new Arena({mapId:id,scenery:false}).build(world),map=arena.mapConfig;
    const props=map.worldProps.filter(p=>!p.district);
    const groups=new Map();
    for(const p of props){if(!groups.has(p.group))groups.set(p.group,[]);groups.get(p.group).push(p);}
    assert.equal(groups.size,18);clusters+=groups.size;
    const physical=arena.staticBodies.filter(b=>b.userData.role==='world-prop'&&!b.name.startsWith('world_prop_district_'));
    assert.equal(physical.length,props.length);
    assert.equal(arena.root.children.filter(c=>c.name.startsWith('WORLD_PROPS_')).length,3);
    const floor=map.foundation.y+map.foundation.depth/2,nodes=new Map(arena.waypoints.map(n=>[n.id,n.position]));
    const targets=[...arena.spawnPoints,...arena.enemySpawnPoints,...arena.objectivePoints.map(p=>p.position)];
    for(let phase=0;phase<2;phase++){
      for(const [key,parts] of groups){
        const minX=Math.min(...parts.map(p=>p.position[0])),maxX=Math.max(...parts.map(p=>p.position[0]));
        const minZ=Math.min(...parts.map(p=>p.position[2])),maxZ=Math.max(...parts.map(p=>p.position[2]));
        const x=(minX+maxX)/2,z=(minZ+maxZ)/2;
        assert.ok(targets.every(p=>p.y>floor+4||Math.hypot(p.x-x,p.z-z)>4.4),key+' target clearance');
        for(const {a,b} of arena.navigationEdges){
          const p=nodes.get(a),q=nodes.get(b);
          if(Math.min(p.y,q.y)<floor+3.3)assert.ok(pointSegment(x,z,p,q)>=2.45,id+' '+key+' clear nav segment');
        }
        for(const p of parts){
          const body=physical.find(b=>b.name===p.name.toLowerCase());assert.ok(body);
          if(body.aabbNeedsUpdate)body.updateAABB();
          const a=body.aabb;
          for(const collider of arena.staticBodies){
            if(collider===body||collider.name.includes('foundation')||parts.some(part=>part.name.toLowerCase()===collider.name))continue;
            if(collider.aabbNeedsUpdate)collider.updateAABB();
            const b=collider.aabb;
            const overlap=['x','y','z'].every(axis=>a.upperBound[axis]>b.lowerBound[axis]+.04&&a.lowerBound[axis]<b.upperBound[axis]-.04);
            assert.ok(!overlap,id+' '+body.name+' intersects '+collider.name);
          }
        }
        const excluded=[...(map.hazards.zones??[]).map(d=>({...d,r:d.radius+3})),...map.traversal.launchPads.map(d=>({...d,r:12})),...map.traversal.speedBoosters.map(d=>({...d,r:12})),...(map.rift?.breakables??[]).map(d=>({...d,r:4})),...(map.rift?.platforms??[]).map(d=>({...d,r:5})),...(map.rift?.secrets??[]).map(d=>({...d,r:10})),...(map.explosives??[]).map(d=>({...d,r:4}))];
        for(const p of excluded)assert.ok(Math.hypot(p.position[0]-x,p.position[2]-z)>=p.r-.05,id+' '+key+' clearance around '+p.id);
      }
      arena.applyShift('all');
    }
    arena.dispose();assert.equal(world.bodies.length,0);
  }
  assert.equal(clusters,126);
});


test('196 architectural modules preserve exact collider geometry, supporting surfaces and both-phase navigation clearance',()=>{
  let total=0;
  for(const id of MAP_ORDER.filter(id=>id!=='night-city')){
    const world=new CANNON.World(),arena=new Arena({mapId:id,quality:'low'}).build(world),map=arena.mapConfig;
    const props=map.worldProps.filter(p=>p.district),groups=new Set(props.map(p=>p.group));total+=groups.size;
    assert.equal(groups.size,28,id);assert.ok(new Set(props.map(p=>p.kind)).size>=4,id);
    const bodies=new Map(arena.staticBodies.map(b=>[b.name,b]));
    const targets=[...arena.spawnPoints,...arena.enemySpawnPoints,...arena.objectivePoints.map(p=>p.position)];
    const nodes=new Map(arena.waypoints.map(n=>[n.id,n.position]));
    const routes=[];
    for(const {a,b} of arena.navigationEdges){
      const p=nodes.get(a),q=nodes.get(b),count=Math.max(1,Math.ceil(p.distanceTo(q)/.6));
      for(let i=0;i<=count;i++)routes.push(p.clone().lerp(q,i/count));
    }
    const finish=arena.scenery.districtArchitecture;
    assert.ok(finish.mesh.userData.visualOnly);assert.equal(finish.props.length,props.length);
    assert.ok(finish.mesh.visible);const hits=[];finish.mesh.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);
    const member=new Map(props.map(p=>[p.name.toLowerCase(),p.group]));
    const ground=new Map();for(const p of props)ground.set(p.group,Math.min(ground.get(p.group)??Infinity,p.position[1]-p.size[1]/2));
    for(let phase=0;phase<2;phase++){
      for(const p of props){
        const body=bodies.get(p.name.toLowerCase());assert.ok(body,p.name);
        assert.deepEqual(body.position.toArray(),p.position);assert.deepEqual(body.shapes[0].halfExtents.toArray(),p.size.map(v=>v/2));
        if(body.aabbNeedsUpdate)body.updateAABB();const q=body.aabb;
        const near=(n,m,ym)=>n.x>q.lowerBound.x-m&&n.x<q.upperBound.x+m&&n.z>q.lowerBound.z-m&&n.z<q.upperBound.z+m&&n.y>q.lowerBound.y-ym&&n.y<q.upperBound.y+ym;
        assert.ok(!routes.some(n=>near(n,.78,.85)),id+' route '+p.name);
        assert.ok(!targets.some(n=>near(n,2.4,1.4)),id+' target '+p.name);
        for(const other of arena.staticBodies){
          if(other===body||other.name.includes('foundation')||member.get(other.name)===p.group)continue;
          if(other.aabbNeedsUpdate)other.updateAABB();const b=other.aabb;
          assert.ok(!['x','y','z'].every(axis=>q.upperBound[axis]>b.lowerBound[axis]+.04&&q.lowerBound[axis]<b.upperBound[axis]-.04),id+' overlap '+p.name+' '+other.name);
        }
        const y=ground.get(p.group);
        if(Math.abs(q.lowerBound.y-y)<.025){
          for(const x of [q.lowerBound.x+.04,p.position[0],q.upperBound.x-.04])for(const z of [q.lowerBound.z+.04,p.position[2],q.upperBound.z-.04]){
            const h=arena.getSurfaceHeight(new THREE.Vector3(x,y+.15,z),{currentY:y+.15,above:.25,below:.45});
            assert.ok(h!==null&&Math.abs(h-y)<.06,id+' unsupported '+p.name);
          }
        }
      }
      arena.applyShift('all');
    }
    let disposed=0;finish.maps.map.addEventListener('dispose',()=>disposed++);
    arena.dispose();assert.equal(disposed,1);assert.equal(world.bodies.length,0);
  }
  assert.equal(total,196);
});
