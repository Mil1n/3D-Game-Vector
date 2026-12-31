import { ORNAMENT_CATALOG, DEFAULT_ORNAMENTS } from '../configs/ornamentConfigs.js';
import { RAID_REQUIRED_RESOURCES, RAID_REQUIRED_CACHES, RAID_TIME_LIMIT } from '../configs/raidConfig.js';

const escapeMap={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>escapeMap[c]);
const num=value=>Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;
const fmt=value=>new Intl.NumberFormat('ru-RU').format(num(value));
const safeColor=value=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value:'#8ad6e0';
const scopes=Object.freeze([['carbine','Карабин'],['scatter','Дробовик'],['rail','Рельсотрон'],['plasma','Плазма'],['nova','Сверхнова']]);
const difficulties={easy:'Синхронизация',normal:'Оперативная',hard:'Разрыв'};
const blankRaid=Object.freeze({banked:0,artifacts:[],history:[],runs:0,extractions:0});
const catalog=kind=>Array.isArray(ORNAMENT_CATALOG[kind])?ORNAMENT_CATALOG[kind]:[];
const valid=(kind,id)=>catalog(kind).some(item=>item.id===id);
const normalizeOrnaments=entry=>({emblem:valid('emblem',entry?.emblem)?entry.emblem:DEFAULT_ORNAMENTS.emblem,accent:valid('accent',entry?.accent)?entry.accent:DEFAULT_ORNAMENTS.accent});
const glyph={none:'—',rift:'◇',nova:'✧',crown:'♔',orbit:'◉',skin:'◐'};
export function parseRaidSeed(value){
 const t=String(value??'').trim();if(!t)return undefined;
 if(!/^\d{1,10}$/.test(t)||Number(t)>0xffffffff)throw Error('Код рейда: целое число от 0 до 4294967295.');
 return Number(t);
}
const raidTimeline=[
 ['01','Вход в мегаполис','Найдите тайники ресурсов и сюжетные находки в городе.'],
 ['02','Сбор ресурсов','Каждый тайник содержит 2–4 единицы. В одном рейде доступно не менее шести тайников.'],
 ['03','Открытие эвакуации',`Получите не менее ${RAID_REQUIRED_RESOURCES} единиц И откройте не менее ${RAID_REQUIRED_CACHES} тайников. После этого доступны два пути выхода.`],
 ['04','Эвакуация',`Доберитесь до выбранного выхода за ${RAID_TIME_LIMIT/60} минут. Ресурсы и находки сохраняются только после успешной эвакуации.`],
];
const validTab=tab=>['raid','inventory','customization'].includes(tab)?tab:'raid';

/** A pure presentation/controller. All permanent writes belong to Game/SaveManager. */
export class RebirthView{
 constructor({raidState=blankRaid,customizationState={ornaments:{}},onAction=()=>{},onBack=()=>{}}={}){
  this.raidState=raidState;this.customizationState=customizationState;this.onAction=onAction;this.onBack=onBack;
  this.tab='raid';this.difficulty='normal';this.seed='';this.scope='carbine';this.draft=this.getSaved();
  this.message='';this.pending=null;this.root=null;this.container=null;
 }
 getSaved(scope=this.scope){return normalizeOrnaments(this.customizationState?.ornaments?.[scope]);}
 setData({raidState,customizationState}={}){
  if(raidState!==undefined)this.raidState=raidState??blankRaid;
  if(customizationState!==undefined){this.customizationState=customizationState??{ornaments:{}};if(!this.pending)this.draft=this.getSaved();}
  return this;
 }
 setTab(tab){this.tab=validTab(tab);this.message='';return this;}
 setSelection({difficulty,raidSeed,scope}={}){
  if(Object.hasOwn(difficulties,difficulty))this.difficulty=difficulty;
  if(raidSeed!==undefined){try{this.seed=String(parseRaidSeed(raidSeed)??'');}catch{}}
  if(scopes.some(([id])=>id===scope)){this.scope=scope;this.draft=this.getSaved();}
  return this;
 }
 markup(){
  const s=this.raidState,artifacts=Array.isArray(s.artifacts)?s.artifacts:[];
  const saved=this.getSaved(),dirty=saved.emblem!==this.draft.emblem||saved.accent!==this.draft.accent,scopeName=scopes.find(([id])=>id===this.scope)?.[1];
  const tabs=[['raid','Рейд','Ночной город'],['inventory','Инвентарь',fmt(s.banked)+' ед. ресурсов'],['customization','Кастомизация','Знаки и подсветка']];
  return `<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="rebirth-title"><article class="archive-panel rebirth-panel"><header class="settings-header rebirth-header"><div><p class="eyebrow">VECTOR // REBIRTH</p><h1 id="rebirth-title">Новая территория</h1></div><div class="rebirth-resources" aria-label="Сохранённые ресурсы"><span aria-hidden="true">⬡</span><div><strong>${fmt(s.banked)}</strong><small>РЕСУРСОВ</small></div></div><button class="close-button" data-rebirth-action="back" aria-label="Закрыть">×</button></header>
   <div class="archive-content rebirth-content"><nav class="rebirth-tabs" aria-label="Разделы REBIRTH">${tabs.map(([id,label,detail])=>`<button type="button" class="rebirth-tab" data-rebirth-tab="${id}" aria-pressed="${this.tab===id}"><b>${label}</b><small>${detail}</small></button>`).join('')}</nav>
   ${this.tab==='raid'?this.raidMarkup():this.tab==='inventory'?this.inventoryMarkup():this.customMarkup()}
   </div><footer class="settings-footer rebirth-footer"><span>Локальный профиль · без реальных платежей</span>${this.tab==='raid'?'<button type="button" class="rebirth-primary rebirth-footer-launch" data-rebirth-action="raid-start">Начать рейд →</button>':this.tab==='customization'?`<button type="button" class="rebirth-primary rebirth-footer-launch" data-rebirth-action="ornament-save" ${!dirty||this.pending?'disabled':''}>${this.pending?'Сохранение…':dirty?'Сохранить · '+scopeName:'✓ Сохранено'}</button>`:''}<button type="button" class="button-compact" data-rebirth-action="back">Назад</button></footer></article></section>`;
 }
 raidMarkup(){
  return `<section class="rebirth-hero"><div class="rebirth-hero-copy"><span class="menu-kicker"><i></i> REBIRTH // РЕЙДОВЫЙ ПРОТОКОЛ</span><h2>Город<br><em>после полуночи.</em></h2><p>Новый сектор. Неизведанные тайники. Сохраните найденное, добравшись до эвакуации; при поражении или выходе до результата добыча текущего рейда теряется.</p><div class="rebirth-tags"><span>6+ ТАЙНИКОВ</span><span>2 ВЫХОДА</span><span>${RAID_TIME_LIMIT/60} МИНУТ</span><span>СЛУЧАЙНЫЙ КОД</span></div></div><div class="rebirth-hero-image"><img src="./rebirth-worlds/night-city.webp" width="1200" height="675" alt="Панорама ночного города из игрового движка" decoding="async" loading="eager"><div><small>РЕНДЕР ИГРОВОГО ДВИЖКА</small><b>NIGHT CITY // НОЧНОЙ ГОРОД</b></div></div></section>
  <div class="rebirth-conditions"><article><small>НЕОБХОДИМЫЙ РЕСУРС</small><strong>${RAID_REQUIRED_RESOURCES} <em>ед.</em></strong><span>Накопить в текущем рейде</span></article><article><small>НЕОБХОДИМЫЕ ТАЙНИКИ</small><strong>${RAID_REQUIRED_CACHES}</strong><span>Открыть в текущем рейде</span></article><article><small>ПУТИ ЭВАКУАЦИИ</small><strong>2</strong><span>Доступны после обоих условий</span></article></div>
  <header class="rebirth-section"><div><span>01 // БРИФИНГ</span><h3>Правила операции</h3></div><small>Найдите, соберите, сохраните.</small></header>
  <section class="rebirth-briefing"><div class="rebirth-timeline">${raidTimeline.map(([n,title,description])=>`<article><b>${n}</b><div><h4>${title}</h4><p>${description}</p></div></article>`).join('')}</div><aside class="rebirth-note"><span class="rebirth-mini-icon" aria-hidden="true">⬡</span><h4>Добыча не монеты.</h4><p>Ресурсы рейда хранятся отдельно. Они не обмениваются на монеты ARMORY, не дают дополнительных монет и не тратятся на кейсы.</p><h4>Рейд ≠ тренировка.</h4><p>Тренировка подходит для свободного осмотра города; в ней нет рейдовой добычи, сюжетных находок и сохранения ресурсов.</p><button class="rebirth-secondary" type="button" data-rebirth-action="practice-start">Осмотреть город без рейда</button></aside></section>
  <header class="rebirth-section"><div><span>02 // НАСТРОЙКА РЕЙДА</span><h3>Параметры входа</h3></div></header>
  <section class="rebirth-launch"><div><label>Сложность<select data-rebirth-difficulty>${Object.entries(difficulties).map(([id,name])=>`<option value="${id}" ${id===this.difficulty?'selected':''}>${name}</option>`).join('')}</select></label><label>Код рейда (необязательно)<input data-rebirth-seed inputmode="numeric" maxlength="10" value="${esc(this.seed)}" placeholder="Случайный при старте" autocomplete="off" aria-describedby="rebirth-seed-help"></label><button class="rebirth-secondary" type="button" data-rebirth-action="random-seed">Новый код</button></div><p id="rebirth-seed-help">Целое число 0–4294967295. Один код повторяет содержимое тайников, набор противников и исходный уровень угрозы.</p><button class="rebirth-primary" type="button" data-rebirth-action="raid-start">Начать рейд <b>→</b></button><p class="rebirth-message" role="status">${esc(this.message)}</p></section>`;
 }
 inventoryMarkup(){
  const s=this.raidState,artifacts=Array.isArray(s.artifacts)?s.artifacts:[],history=Array.isArray(s.history)?s.history:[];
  return `<section class="rebirth-inventory-hero"><div><span class="menu-kicker"><i></i> АРХИВ ПОЛЕВОГО СНАБЖЕНИЯ</span><h2>Добыча в<br>локальном архиве.</h2><p>Это только добыча из завершённых успешной эвакуацией рейдов. Отдельно хранятся сюжетные находки. Инвентарь локальный, без торговли и платежей.</p></div><div class="rebirth-bank"><span aria-hidden="true">⬡</span><strong>${fmt(s.banked)}</strong><small>ЕДИНИЦ РЕСУРСОВ</small></div></section>
  <div class="rebirth-conditions"><article><small>ЗАВЕРШЁННЫХ РЕЙДОВ</small><strong>${fmt(s.runs)}</strong></article><article><small>УСПЕШНЫХ ВЫХОДОВ</small><strong>${fmt(s.extractions)}</strong></article><article><small>СЮЖЕТНЫХ НАХОДОК</small><strong>${artifacts.length}</strong></article></div>
  <header class="rebirth-section"><div><span>01 // АРХИВ СИГНАЛОВ</span><h3>Сюжетные артефакты</h3></div><small>Найденное и эвакуированное</small></header>
  ${artifacts.length?`<div class="rebirth-artifact-grid">${artifacts.map(artifact=>`<article><div class="rebirth-artifact-icon" aria-hidden="true"><i></i><b>◇</b></div><div><span>СОХРАНЕНО В АРХИВЕ</span><h4>${esc(artifact.name??artifact.id)}</h4><p>${esc(artifact.description??'Сюжетная находка.')}</p></div></article>`).join('')}</div>`:'<div class="rebirth-empty"><span aria-hidden="true">◇</span><div><b>Архив пока пуст</b><p>Найдите сюжетную находку и успешно эвакуируйтесь, чтобы сохранить её.</p></div></div>'}
  <header class="rebirth-section"><div><span>02 // ПОСЛЕДНИЕ РЕЙДЫ</span><h3>Журнал эвакуации</h3></div></header>
  ${history.length?`<div class="rebirth-history">${history.map(row=>`<article><span class="rebirth-history-status ${row.extracted?'is-success':''}">${row.extracted?'✓ ЭВАКУАЦИЯ':'× БЕЗ ЭВАКУАЦИИ'}</span><div><strong>Код ${esc(row.seed??'—')}</strong><small>${esc(row.debrief??(row.extracted?'Ресурсы сохранены':'Ресурсы рейда не сохранены'))}${row.at&&Number.isFinite(Date.parse(row.at))?' · '+esc(new Date(row.at).toLocaleString('ru-RU')):''}</small></div><b>+${fmt(row.banked)} ед.</b></article>`).join('')}</div>`:'<div class="rebirth-empty"><span aria-hidden="true">≋</span><div><b>Рейдов ещё нет</b><p>Здесь появятся результаты завершённых операций.</p></div></div>'}
  <button type="button" class="rebirth-secondary rebirth-inventory-back" data-rebirth-tab="raid">Перейти к рейду →</button>`;
 }
 customMarkup(){
  const saved=this.getSaved(),dirty=saved.emblem!==this.draft.emblem||saved.accent!==this.draft.accent,scopeName=scopes.find(([id])=>id===this.scope)?.[1];
  const em=catalog('emblem').find(x=>x.id===this.draft.emblem),ac=catalog('accent').find(x=>x.id===this.draft.accent);
  const preview=encodeURIComponent(this.draft.emblem+'-'+this.draft.accent);
  return `<section class="rebirth-custom-hero"><div><span class="menu-kicker"><i></i> МАСТЕРСКАЯ // ВНЕШНИЙ ВИД</span><h2>Свой знак.<br>Свой свет.</h2><p>Добавьте эмблему и выберите цвет декоративной подсветки для каждой модели отдельно. Это только внешний вид: параметры игры остаются прежними. Изменения бесплатны.</p></div><div class="rebirth-custom-badge"><span aria-hidden="true">◇</span><b>5 МОДЕЛЕЙ</b><small>ПЕРСОНАЛЬНЫЕ НАСТРОЙКИ</small></div></section>
  <div class="rebirth-custom-layout"><aside class="rebirth-preview"><img src="./ornament-gallery/${preview}.webp" width="760" height="460" alt="Превью эмблемы и подсветки на карабине" decoding="async" loading="eager"><div class="rebirth-preview-label"><span>ПРЕВЬЮ · БАЗОВЫЙ КАРАБИН</span><strong>${esc(em?.name??'Стандарт')} / ${esc(ac?.name??'Стандарт')}</strong></div><p>Превью показывает сочетание на базовой модели. Выбранный облик ARMORY может менять основной материал; эмблема и подсветка применяются поверх него.</p></aside>
  <div class="rebirth-custom-options"><label>Настраиваемая модель<select data-rebirth-scope ${this.pending?'disabled':''}>${scopes.map(([id,name])=>`<option value="${id}" ${id===this.scope?'selected':''}>${name}</option>`).join('')}</select></label>
  <header class="rebirth-section"><div><span>01 // СИМВОЛ</span><h3>Эмблема</h3></div></header><div class="rebirth-option-grid" role="group" aria-label="Эмблема">${catalog('emblem').map(item=>this.customOption('emblem',item)).join('')}</div>
  <header class="rebirth-section"><div><span>02 // СВЕЧЕНИЕ</span><h3>Акцентный свет</h3></div></header><div class="rebirth-option-grid" role="group" aria-label="Цвет подсветки">${catalog('accent').map(item=>this.customOption('accent',item)).join('')}</div>
  <div class="rebirth-custom-actions"><button type="button" class="rebirth-secondary" data-rebirth-action="ornament-reset" ${this.pending?'disabled':''}>Выбрать стандарт</button></div><p class="rebirth-message" role="status">${esc(this.message|| (dirty?'Есть несохранённые изменения.':'Настройки модели сохранены.'))}</p></div></div>`;
 }
 customOption(kind,item){
  const selected=this.draft[kind]===item.id;
  return `<button type="button" class="rebirth-option" data-rebirth-kind="${kind}" data-rebirth-value="${esc(item.id)}" aria-pressed="${selected}" style="--option-color:${safeColor(item.color)}" ${this.pending?'disabled':''}><span aria-hidden="true">${kind==='emblem'?(glyph[item.id]??'◇'):'●'}</span><div><b>${esc(item.name)}</b><small>${esc(item.description??'')}</small></div></button>`;
 }
 bind(container){
  this.container=container;this.root=container.querySelector('.rebirth-panel');if(!this.root)return;
  this.root.addEventListener('click',event=>{
    const tab=event.target.closest('[data-rebirth-tab]'),opt=event.target.closest('[data-rebirth-kind]'),button=event.target.closest('[data-rebirth-action]');
    if(tab){this.setTab(tab.dataset.rebirthTab);this.render({top:true});return;}
    if(opt&&!opt.disabled&&['emblem','accent'].includes(opt.dataset.rebirthKind)&&valid(opt.dataset.rebirthKind,opt.dataset.rebirthValue)){this.draft={...this.draft,[opt.dataset.rebirthKind]:opt.dataset.rebirthValue};this.message='';this.render();return;}
    if(!button||button.disabled)return;const action=button.dataset.rebirthAction;
    if(action==='back'){this.onBack();return;}
    if(action==='random-seed'){try{const n=new Uint32Array(1);if(typeof globalThis.crypto?.getRandomValues!=='function')throw Error('Генератор кода недоступен.');globalThis.crypto.getRandomValues(n);this.seed=String(n[0]);this.message='Создан новый код рейда.';this.render();}catch(e){this.say(e.message);}return;}
    if(action==='raid-start'){this.startRaid();return;}
    if(action==='practice-start'){this.onAction({action:'practice-start',mode:'practice',mapId:'night-city',difficulty:this.difficulty});return;}
    if(action==='ornament-reset'){this.draft=normalizeOrnaments(DEFAULT_ORNAMENTS);this.message='Выбран стандартный вид. Сохраните изменения.';this.render();return;}
    if(action==='ornament-save')this.saveOrnaments();
  });
  this.root.addEventListener('input',event=>{if(event.target.matches('[data-rebirth-seed]')){this.seed=event.target.value;this.say('');}});
  this.root.addEventListener('change',event=>{
    if(event.target.matches('[data-rebirth-difficulty]')&&Object.hasOwn(difficulties,event.target.value))this.difficulty=event.target.value;
    if(event.target.matches('[data-rebirth-scope]')&&scopes.some(([id])=>id===event.target.value)&&!this.pending){this.scope=event.target.value;this.draft=this.getSaved();this.message='';this.render();}
  });
  this.root.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;img.parentElement?.classList.add('rebirth-image-fallback');},{once:true}));
 }
 say(message){this.message=message;const field=this.root?.querySelector('.rebirth-message');if(field)field.textContent=message;}
 startRaid(){
  try{const raidSeed=parseRaidSeed(this.seed);this.onAction({action:'raid-start',mode:'raid',mapId:'night-city',difficulty:this.difficulty,...(raidSeed===undefined?{}:{raidSeed})});return true;}
  catch(e){this.say(e.message||'Не удалось запустить рейд.');const input=this.root?.querySelector('[data-rebirth-seed]');input?.focus({preventScroll:true});input?.scrollIntoView({block:'center'});return false;}
 }
 saveOrnaments(){
  if(this.pending)return false;
  const saved=this.getSaved(),draft=normalizeOrnaments(this.draft);
  if(saved.emblem===draft.emblem&&saved.accent===draft.accent)return false;
  if(!scopes.some(([id])=>id===this.scope))return false;
  this.pending={scope:this.scope,...draft};this.message='Сохранение…';this.render();
  try{
    const result=this.onAction({action:'ornament-save',...this.pending});
    if(result&&typeof result.then==='function')result.then(r=>this.complete(r),()=>this.complete({ok:false}));
    else if(result&&typeof result==='object'&&Object.hasOwn(result,'ok'))this.complete(result);
  }catch{this.complete({ok:false});}
  return true;
 }
 complete(result={}){
  if(!this.pending)return;const request=this.pending;this.pending=null;
  const state=result.customizationState??result.state;
  if(state?.ornaments)this.customizationState=state;
  else if(result.ok)this.customizationState={...this.customizationState,ornaments:{...this.customizationState?.ornaments,[request.scope]:{emblem:request.emblem,accent:request.accent}}};
  if(result.ok){this.draft=this.getSaved();this.message='Облик сохранён для выбранной модели.';}else this.message=result.reason==='invalid-ornament'?'Недопустимый вариант оформления.':'Не удалось сохранить. Повторите попытку.';
  this.render();
 }
 render({top=false}={}){
  if(!this.root?.isConnected)return;const scroll=this.root.querySelector('.rebirth-content')?.scrollTop??0,focus=this.root.ownerDocument.activeElement,keys=['rebirthTab','rebirthAction','rebirthKind','rebirthValue'];
  this.container.innerHTML=this.markup();this.bind(this.container);const content=this.root.querySelector('.rebirth-content');if(content)content.scrollTop=top?0:scroll;
  const candidate=[...this.root.querySelectorAll('button')].find(el=>keys.every(k=>focus?.dataset?.[k]===el.dataset[k])&&keys.some(k=>focus?.dataset?.[k]));
  (candidate&&!candidate.disabled?candidate:this.root.querySelector('[data-rebirth-tab][aria-pressed="true"]')??this.root.querySelector('button:not([disabled])'))?.focus({preventScroll:true});
 }
}
