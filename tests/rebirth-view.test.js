import test from 'node:test';
import assert from 'node:assert/strict';
import {RebirthView,parseRaidSeed} from '../src/ui/RebirthView.js';
import {ORNAMENT_CATALOG} from '../src/configs/ornamentConfigs.js';

test('raid briefing discloses both extraction thresholds, losses, separate resources and real launch parameters',()=>{
 const actions=[];const view=new RebirthView({onAction:p=>actions.push(p)});
 const html=view.markup();assert.match(html,/8 единиц И откройте не менее 3 тайников/);assert.match(html,/два пути выхода/);
 assert.match(html,/не обмениваются на монеты ARMORY/);assert.match(html,/добыча текущего рейда теряется/);assert.match(html,/Осмотреть город без рейда/);
 assert.match(html,/rebirth-worlds\/night-city.webp/);
 view.setSelection({difficulty:'hard',raidSeed:0});assert.equal(view.startRaid(),true);
 assert.deepEqual(actions[0],{action:'raid-start',mode:'raid',mapId:'night-city',difficulty:'hard',raidSeed:0});
 view.seed='4294967295';assert.equal(view.startRaid(),true);assert.equal(actions[1].raidSeed,0xffffffff);
 view.seed='4294967296';assert.equal(view.startRaid(),false);assert.equal(actions.length,2);
 for(const invalid of ['x','-1','1e2','3.5'])assert.throws(()=>parseRaidSeed(invalid));
 view.seed='';assert.equal(view.startRaid(),true);assert.equal(Object.hasOwn(actions[2],'raidSeed'),false);
});
test('raid inventory renders actual banked history, extracted artifacts and escaped imported text',()=>{
 const state={banked:17,runs:3,extractions:1,artifacts:[{id:'fragment',name:'<img onerror=alert(1)>',description:'<script>'}],history:[{seed:42,banked:17,extracted:true,debrief:'Saved'},{seed:79,banked:0,extracted:false}]};
 const view=new RebirthView({raidState:state});view.setTab('inventory');const html=view.markup();
 assert.match(html,/17/);assert.match(html,/✓ ЭВАКУАЦИЯ/);assert.match(html,/× БЕЗ ЭВАКУАЦИИ/);assert.match(html,/Код 42/);assert.match(html,/&lt;img onerror/);assert.doesNotMatch(html,/<img onerror|<script>/);
 const empty=new RebirthView();empty.setTab('inventory');assert.match(empty.markup(),/Архив пока пуст/);assert.match(empty.markup(),/Рейдов ещё нет/);
});
test('ornament selection previews real combinations, requires explicit save, rejects double/save-default and scoped state update',()=>{
 const actions=[];const view=new RebirthView({customizationState:{ornaments:{rail:{emblem:'rift',accent:'ice'}}},onAction:p=>actions.push(p)});
 view.setTab('customization');view.setSelection({scope:'rail'});
 assert.match(view.markup(),/ornament-gallery\/rift-ice.webp/);
 assert.equal((view.markup().match(/data-rebirth-kind="emblem"/g)||[]).length,ORNAMENT_CATALOG.emblem.length);
 assert.equal(view.saveOrnaments(),false);view.draft={emblem:'nova',accent:'amber'};
 assert.match(view.markup(),/ornament-gallery\/nova-amber.webp/);assert.equal(view.saveOrnaments(),true);assert.equal(view.saveOrnaments(),false);
 assert.deepEqual(actions[0],{action:'ornament-save',scope:'rail',emblem:'nova',accent:'amber'});
 assert.deepEqual(view.getSaved(),{emblem:'rift',accent:'ice'});
 view.complete({ok:false,reason:'invalid-ornament'});assert.deepEqual(view.getSaved(),{emblem:'rift',accent:'ice'});assert.match(view.markup(),/Недопустимый вариант/);
 view.saveOrnaments();view.complete({ok:true,customizationState:{ornaments:{rail:{emblem:'nova',accent:'amber'}}}});
 assert.deepEqual(view.getSaved(),{emblem:'nova',accent:'amber'});assert.match(view.markup(),/✓ Сохранено/);
 view.setSelection({scope:'carbine'});assert.deepEqual(view.getSaved(),{emblem:'none',accent:'skin'});
 assert.match(view.markup(),/ornament-gallery\/none-skin.webp/);
});
