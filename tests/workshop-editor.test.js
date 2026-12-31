import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {Arena} from '../src/world/Arena.js';
import {resolveMapConfig,resolveMapId,MAP_ORDER} from '../src/configs/mapConfigs.js';
import {LevelEditor} from '../src/ui/LevelEditor.js';
import {WIDTH,HEIGHT,START,FINISH,sampleTrack,encodeTrack} from '../src/ui/TrackWorkshop.js';
import {WORKSHOP_ID,WORKSHOP_KEY,blankWorkshopLevel,formatWorkshopLevel,validateWorkshopLevel,encodeWorkshopLevel,decodeWorkshopLevel,workshopAudit,workshopLink,readWorkshopHash,compileWorkshopMap,registerWorkshopMap} from '../src/world/workshopMap.js';

test('strict workshop validation rejects arbitrary geometry, markup controls, invalid or huge imports',()=>{
 const level=blankWorkshopLevel();assert.equal(level.cells.length,WIDTH*HEIGHT);
 for(const input of [{...level,geometryBoxes:[]},{...level,version:2},{...level,name:'bad\nname'},{...level,cells:[...level.cells,0]},{...level,cells:level.cells.map((v,i)=>i===START?1:v)},{...level,cells:level.cells.map((v,i)=>i>0&&i<14?2:v)},{...level,cells:level.cells.map((v,i)=>i===FINISH?3:v)}])assert.throws(()=>validateWorkshopLevel(input));
 assert.throws(()=>decodeWorkshopLevel('a'.repeat(2049)));
 assert.throws(()=>decodeWorkshopLevel('{"version":1,"name":"x","cells":[]}'));
 assert.equal(decodeWorkshopLevel(encodeTrack(sampleTrack())).cells.length,96);
});
test('route audit, export and URL round-trip, invalid route rejected before map creation',()=>{
 const level=formatWorkshopLevel(sampleTrack(),'Кибер · <Lab>');assert.equal(workshopAudit(level).ok,true);
 const code=encodeWorkshopLevel(level);assert.deepEqual(decodeWorkshopLevel(code),level);
 const link=workshopLink(level,new URL('https://example.test/vector/'));assert.deepEqual(readWorkshopHash(new URL(link).hash),level);
 const invalid=blankWorkshopLevel();invalid.cells[1]=1;invalid.cells[WIDTH]=3;assert.equal(workshopAudit(invalid).ok,false);assert.throws(()=>compileWorkshopMap(invalid));
 assert.throws(()=>readWorkshopHash('#workshop='+ '%'.repeat(6500)));
});
test('editable model supports reversible draft changes and independent explicit save',()=>{
 const stored=new Map();const storage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)};
 const editor=new LevelEditor({storage});const old=editor.level.cells[1];editor.paint(1);assert.equal(editor.level.cells[1],1);
 editor.action('undo');assert.equal(editor.level.cells[1],old);editor.action('redo');assert.equal(editor.level.cells[1],1);
 assert.equal(stored.size,0);editor.action('save');assert.ok(stored.has(WORKSHOP_KEY));
 assert.equal(new LevelEditor({storage}).level.cells[1],1);
 let played;editor.onPlay=level=>played=level;editor.action('play');assert.equal(played.cells[1],1);
});
test('custom world creates actual colliders and ordered non-solid markers and rebuilds edited layout',()=>{
 const level=blankWorkshopLevel();level.cells[17]=1;level.cells[25]=2;level.cells[28]=3;
 const map=registerWorkshopMap(level);assert.ok(Object.isFrozen(map));assert.equal(map.workshop.checkpointCount,2);assert.equal(resolveMapId(WORKSHOP_ID),WORKSHOP_ID);assert.equal(resolveMapConfig(WORKSHOP_ID),map);assert.ok(!MAP_ORDER.includes(WORKSHOP_ID));
 const scene=new THREE.Scene(),world=new CANNON.World(), arena=new Arena({scene,mapId:'null-grid'});
 arena.build(world);arena.setMap(WORKSHOP_ID,{rebuild:true});assert.equal(arena.mapConfig,map);
 assert.deepEqual(arena.getSafePlayerSpawn().toArray(),map.spawns.player[0]);assert.equal(arena.objectivePoints.length,2);
 assert.equal(arena.objectivePoints.at(-1).type,'finish');assert.ok(arena.root.getObjectByName('WORKSHOP_WALL_17'));assert.ok(arena.root.getObjectByName('WORKSHOP_COVER_28'));
 const bodyBefore=arena.staticBodies.length;
 const next=registerWorkshopMap({...level,cells:level.cells.map((v,i)=>i===17?0:v)});arena.setMap(WORKSHOP_ID,{rebuild:true});assert.equal(arena.mapConfig,next);assert.ok(!arena.root.getObjectByName('WORKSHOP_WALL_17'));assert.equal(arena.staticBodies.length,bodyBefore-1);
 arena.setMap('null-grid',{rebuild:true});assert.equal(arena.mapId,'null-grid');assert.ok(!arena.root.getObjectByName('WORKSHOP_MARKER'));arena.dispose();
});
test('workshop HTML escapes all imported names and renders all 96 cells',()=>{
 const editor=new LevelEditor({storage:null});editor.level={...editor.level,name:'<img onerror=alert(1)>'};const html=editor.markup();assert.equal((html.match(/data-workshop-cell=/g)||[]).length,96);assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img onerror='));
});
