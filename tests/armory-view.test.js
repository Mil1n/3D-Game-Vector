import test from 'node:test';
import assert from 'node:assert/strict';
import {ArmoryView} from '../src/ui/ArmoryView.js';
import {getArmoryState,applyArmoryAction} from '../src/core/armoryEconomy.js';
const profile=()=>({progression:{armory:{earned:400,spent:0,owned:[],equipped:{}}}});
test('shop pricing, exact odds, disclosure, and asset previews',()=>{
 const view=new ArmoryView({state:getArmoryState(profile())});
 const shop=view.markup();assert.match(shop,/400/);assert.match(shop,/Купить · 60 монет/);assert.match(shop,/Купить · 240 монет/);assert.match(shop,/skin-gallery\/carbon-vein.webp/);
 assert.match(shop,/Тренировка, чит-команды и выход до результата монет не дают/);assert.match(shop,/нет реальных платежей/);
 view.tab='case';const html=view.markup();assert.match(html,/точно 1\/20/);assert.match(html,/5%/);assert.match(html,/Открыть один кейс · 50 монет/);assert.doesNotMatch(html,/рулетка|джекпот|таймер/);
});
test('controller consumes transaction response, blocks duplicate in-flight, renders reveal and updated odds, equips with per-model scope and resets default',()=>{
 let saved=profile();const intents=[];
 const view=new ArmoryView({state:getArmoryState(saved),onAction:action=>intents.push(action)});
 view.tab='case';assert.equal(view.perform('open'),true);assert.equal(view.perform('open'),false);
 const first=applyArmoryAction(saved,{type:'case'},{drawIndex:()=>0});saved=first.profile;view.complete(first);
 assert.equal(view.state.coins,350);assert.match(view.markup(),/ПОЛУЧЕН ОБЛИК/);assert.match(view.markup(),/точно 1\/19/);
 const id=first.skin.id;view.tab='inventory';view.scope='rail';
 assert.match(view.markup(),/Стандартный облик/);
 assert.equal(view.perform('equip',id),true);assert.deepEqual(intents.at(-1),{action:'equip',id,scope:'rail'});
 let result=applyArmoryAction(saved,{type:'equip',skinId:id,scope:'rail'});saved=result.profile;view.complete(result);
 assert.equal(view.state.equipped.rail,id);assert.match(view.markup(),/✓ Экипировано/);
 assert.equal(view.perform('equip','default'),true);result=applyArmoryAction(saved,{type:'equip',skinId:'default',scope:'rail'});saved=result.profile;view.complete(result);
 assert.equal(view.state.equipped.rail,'default');assert.equal(view.state.coins,350);
});
test('purchase does not mutate coins while waiting and unavailable case is disabled',()=>{
 const s=getArmoryState(profile()), view=new ArmoryView({state:s,onAction:()=>undefined});
 view.perform('purchase','carbon-vein');assert.equal(view.state.coins,400);view.complete({ok:false,reason:'insufficient-coins',state:s});assert.equal(view.state.coins,400);assert.match(view.markup(),/Недостаточно монет/);
 const poor=new ArmoryView({state:getArmoryState({})});poor.tab='case';assert.equal(poor.perform('open'),false);assert.match(poor.markup(),/Не хватает монет · 50/);
 const complete={...s,collectionComplete:true,caseOdds:[]};poor.setState(complete);assert.equal(poor.perform('open'),false);assert.match(poor.markup(),/Все облики кейса собраны/);
});
test('unsafe text and asset ids are escaped and cannot create executable markup',()=>{
 const view=new ArmoryView({state:{coins:100,items:[{id:'"><script>',name:'<img onerror=alert(1)>',rarity:'legendary',color:'red;url(foo)',price:60,description:'<script>'}],equipped:{},caseOdds:[]}});
 const html=view.markup();assert.match(html,/&lt;img onerror/);assert.doesNotMatch(html,/<script>|<img onerror|url\(foo\)/);assert.doesNotMatch(html,/skin-gallery\//);
});
test('contract rewards have own catalog and unlock requirements, not purchase or case actions',()=>{
 const state=getArmoryState(profile()),view=new ArmoryView({state,onAction:()=>{throw Error('must not emit purchase');}});
 assert.equal(state.items.filter(x=>x.exclusive&&x.series!=='archive').length,7);assert.equal(state.items.filter(x=>x.series==='archive').length,7);
 const shop=view.markup();assert.doesNotMatch(shop,/data-armory-id="contract-/);assert.match(shop,/За контракты <b>0 \/ 7/);
 view.tab='rewards';const rewards=view.markup();assert.match(rewards,/3 ежедневные печати/);assert.match(rewards,/НАГРАДА ЗА КОНТРАКТ/);assert.doesNotMatch(rewards,/data-armory-action="purchase"/);assert.equal(view.perform('purchase','contract-daybreak'),false);
 view.tab='case';assert.match(view.markup(),/точно 1\/20/);assert.doesNotMatch(view.markup(),/Рассвет дозора/);
 const owned=getArmoryState({progression:{armory:{contracts:{seals:3}}}});view.setState(owned);view.tab='rewards';assert.match(view.markup(),/data-armory-action="equip" data-armory-id="contract-daybreak"/);
});
test('DETAIL new series are discoverable and only real catalog prices/odds are displayed',()=>{
 const state=getArmoryState(profile()),view=new ArmoryView({state});
 assert.equal(state.items.filter(x=>x.series==='detail').length,8);
 assert.match(view.markup(),/Новая серия <small>8<\/small>/);
 view.shopFilter='detail';let html=view.markup();assert.equal((html.match(/class="armory-card /g)||[]).length,8);assert.match(html,/skin-gallery\/neon-drift.webp/);assert.doesNotMatch(html,/skin-gallery\/carbon-vein.webp/);
 view.shopFilter='classic';html=view.markup();assert.equal((html.match(/class="armory-card /g)||[]).length,12);assert.doesNotMatch(html,/skin-gallery\/neon-drift.webp/);
 view.setTab('case');html=view.markup();assert.match(html,/точно 1\/20/);assert.match(html,/20 <em>обликов/);assert.doesNotMatch(html,/skin-gallery\//);
});
test('committed case receipt shows exact debit and new item, no automatic reroll, direct equip and explicit dismissal',()=>{
 let saved=profile(),calls=[];
 const view=new ArmoryView({state:getArmoryState(saved),onAction:action=>calls.push(action)});
 view.setTab('case');assert.equal(view.perform('open'),true);assert.equal(view.state.coins,400);assert.doesNotMatch(view.markup(),/ПОЛУЧЕН ОБЛИК/);
 let result=applyArmoryAction(saved,{type:'case'},{drawIndex:()=>12});saved=result.profile;view.complete(result);
 const html=view.markup();assert.match(html,/ПОЛУЧЕН ОБЛИК/);assert.match(html,/Стоимость открытия <b>50 монет/);assert.match(html,/Баланс после открытия <b>350 монет/);assert.match(html,/Закрыть результат/);
 assert.equal(view.perform('open'),false);assert.equal(calls.length,1);const id=result.skin.id;
 view.scope='rail';assert.equal(view.perform('equip',id),true);assert.deepEqual(calls.at(-1),{action:'equip',scope:'rail',id});
 result=applyArmoryAction(saved,{type:'equip',scope:'rail',skinId:id}); saved=result.profile;view.complete(result);
 assert.equal(view.state.coins,350);assert.match(view.markup(),/✓ Экипировано/);
 assert.equal(view.dismissReveal(),true);assert.equal(view.state.coins,350);assert.doesNotMatch(view.markup(),/ПОЛУЧЕН ОБЛИК/);assert.match(view.markup(),/точно 1\/19/);
 assert.equal(calls.length,2);
});
