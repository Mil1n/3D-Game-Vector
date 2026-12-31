import test from 'node:test';
import assert from 'node:assert/strict';
import {EvolutionView,EXPEDITION_MAPS,parseExpeditionSeed} from '../src/ui/EvolutionView.js';
import {getContractState} from '../src/core/contracts.js';
import {getAchievementCatalog} from '../src/core/runProgression.js';

test('expedition map, difficulty and valid seed are explicit; no fake fixed guardian or mandatory boss',()=>{
 const calls=[];const view=new EvolutionView({onAction:p=>calls.push(p)});
 view.setSelection({mapId:'orbital-rift',difficulty:'hard',expeditionSeed:'4294967295'});
 const html=view.markup();assert.equal((html.match(/data-evo-map=/g)||[]).length,4);assert.match(html,/data-evo-map="orbital-rift" aria-pressed="true"/);
 assert.match(html,/Без Стража/);assert.match(html,/\+950 очков/);assert.match(html,/\+1800 очков/);assert.match(html,/Страж выбирается кодом задания/);
 assert.equal(view.start(),true);assert.deepEqual(calls[0],{action:'expedition-start',mode:'expedition',mapId:'orbital-rift',difficulty:'hard',expeditionSeed:4294967295});
 view.seed='';assert.equal(view.start(),true);assert.equal(Object.hasOwn(calls[1],'expeditionSeed'),false);
 view.seed='4294967296';assert.equal(view.start(),false);assert.equal(calls.length,2);
 for(const invalid of ['-1','1e4','0.5','x','12345678901'])assert.throws(()=>parseExpeditionSeed(invalid));
 assert.equal(parseExpeditionSeed('0'),0);
});
test('contract panel reflects actual daily progress and rewards with no claim buttons',()=>{
 const contract=getContractState({progression:{armory:{contracts:{seals:3,stats:{kills:120,runs:15,wins:5,modes:['run','daily','expedition','story','survival']}}}}},{now:'2026-12-31'});
 const view=new EvolutionView({contractState:contract});view.setTab('contracts');const html=view.markup();
 assert.equal((html.match(/role="progressbar"/g)||[]).length,10);assert.match(html,/2026-12-31/);assert.match(html,/НАГРАДА ПОЛУЧЕНА/);assert.match(html,/contract-daybreak.webp/);
 assert.doesNotMatch(html,/data-evo-action="claim"/);assert.match(html,/Печати не тратятся/);
 view.setData({contractState:{...contract,clockBlocked:true}});assert.match(view.markup(),/изменение даты устройства назад/);
});
test('achievements display actual unlocked status and safely escape imported text',()=>{
 const achievements=getAchievementCatalog({achievements:['journal_started']});
 const view=new EvolutionView({achievementState:achievements});view.setTab('achievements');const html=view.markup();
 assert.match(html,/1 \/ \d+/);assert.match(html,/ЕЩЁ НЕ ОТКРЫТО/);assert.match(html,/ОТКРЫТО/);
 view.setData({achievementState:[{name:'<img onerror=alert(1)>',description:'<script>',unlocked:false}]});assert.match(view.markup(),/&lt;img/);assert.doesNotMatch(view.markup(),/<img onerror|<script>/);
});
