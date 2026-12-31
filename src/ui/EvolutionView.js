const ESCAPE={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>ESCAPE[char]);
const fmt=value=>new Intl.NumberFormat('ru-RU').format(Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0);
const finite=value=>Number.isFinite(Number(value))?Math.max(0,Number(value)):0;
const ratio=(p,t)=>Math.min(100,t>0?100*finite(p)/t:0);
export const EXPEDITION_MAPS=Object.freeze([
  {id:'night-district',title:'Ночной район',code:'RW-01',accent:'#cba3ff',glow:'#9b52e6',terrain:'Мегаполис · неоновые крыши',guardian:'Ночной надзиратель',render:'night-overseer',description:'Сигнал отражается от неоновых высоток. Выйдите в район, найдите разведывательную точку и выберите новый путь через город.'},
  {id:'iron-foundry',title:'Стальная литейная',code:'RW-02',accent:'#f2bb82',glow:'#b46732',terrain:'Промзона · производственные площадки',guardian:'Титан литейной',render:'foundry-titan',description:'Промышленные секции скрывают неизвестный контур. Пройдите разведку среди эстакад и выберите, какой сигнал исследовать первым.'},
  {id:'frost-station',title:'Полярная станция',code:'RW-03',accent:'#a6e9ff',glow:'#5e9fbc',terrain:'Ледяная станция · лаборатории',guardian:'Ледяной архонт',render:'frost-archon',description:'Снег и замёрзшие лаборатории оставили лишь фрагменты данных. Определите маршрут, завершите задачу и откройте путь к эвакуации.'},
  {id:'orbital-rift',title:'Орбитальный разлом',code:'RW-04',accent:'#c3b4ff',glow:'#7055c7',terrain:'Орбитальная станция · фазовые мосты',guardian:'Орбитальный левиафан',render:'orbital-leviathan',description:'Орбитальные секции держатся на нестабильных фазовых мостах. Изучите точку сигнала и выберите маршрут к источнику разлома.'},
]);
const difficulties={easy:'Синхронизация',normal:'Оперативная',hard:'Разрыв'};
const contractEmpty={day:'—',seals:0,daily:[],milestones:[],stats:{},clockBlocked:false};
export function parseExpeditionSeed(value){
  const text=String(value??'').trim();
  if(text==='')return undefined;
  if(!/^\d{1,10}$/.test(text)||Number(text)>0xffffffff)throw Error('Код экспедиции: целое число от 0 до 4294967295.');
  return Number(text);
}
// Native illustrative schematics, clearly not a screenshot or guaranteed path.
function mapGraphic(id){
 const shapes={
   'night-district':'<g fill="currentColor" fill-opacity=".09" stroke="currentColor"><path d="M25 51v-26l22-12 21 10v27L47 63Z"/><path d="M47 36v27m-22-38 22 11 21-13M80 60V20l23-12 23 12v41l-23 13Z"/><path d="m80 20 23 13 23-13m-23 13v41M137 67V37l27-14 18 10v30l-18 10-27-6Z"/></g><g stroke="currentColor" stroke-width="1.5"><path d="m27 34 19 10m35-8 22 12m0 12 23-13m14 3 24 11"/></g>',
   'iron-foundry':'<g fill="currentColor" fill-opacity=".1" stroke="currentColor"><path d="M29 66 64 48 146 48 175 66 145 79 64 79Z"/><path d="M46 59V21l20-10 20 10v36m-20-26v30M46 21l20 10 20-10M116 57V24l21-10 21 10v38m-21-26v29m-21-41 21 12 21-12"/></g><path d="M30 43h146M30 47h146m-80-4v18m18-18v18" stroke="currentColor" stroke-dasharray="4 2" fill="none"/>',
   'frost-station':'<g fill="currentColor" fill-opacity=".11" stroke="currentColor"><path d="M31 70V45l43-22 44 22v25L75 91Z"/><path d="m31 45 44 22 43-22M75 67v24M128 51V34l25-13 30 14v16l-30 14Z"/><path d="m128 34 25 13 30-12m-30 12v18M52 56 74 45 95 56 75 66Z"/></g><g stroke="currentColor"><path d="M54 9v14m-7-7h14M139 8v12m-6-6h12M181 74v12m-6-6h12"/></g>',
   'orbital-rift':'<g fill="currentColor" fill-opacity=".09" stroke="currentColor"><path d="M24 50 54 34 84 50 54 67Z"/><path d="M24 50v7l30 17 30-17v-7m-30 17v7M127 58l30-16 30 16-30 16Z"/><path d="M127 58v7l30 16 30-16v-7m-30 16v7M83 29l22-12 23 12-23 12Z"/><path d="M83 29v7l22 12 23-12v-7m-23 12v7"/></g><circle cx="106" cy="59" r="13" stroke="currentColor" opacity=".8"/><path d="M84 53l12 5m23 2 8-2M70 43l18-9m40 0 18 13" stroke="currentColor" stroke-dasharray="4 3"/>',
 };
 return `<svg viewBox="0 0 210 96" class="evo-map-graphic" fill="none" aria-hidden="true"><path d="M105 4 201 48 105 93 9 48Z" fill="#0b1c2a" stroke="currentColor" opacity=".5"/><path d="M9 48h192M105 4v89M33 37l96 45m-72-56 96 45m-72-56 96 45M33 59l96-45m-72 56 96-45m-72 56 96-45" stroke="currentColor" opacity=".13"/>${shapes[id]??''}<path d="M12 12H5v7m193-7h7v7M12 84H5v-7m193 7h7v-7" stroke="currentColor" opacity=".65"/></svg>`;
}
const timeline=[
 ['01','Разведка','Найдите точку сигнала и активируйте разведывательный узел.'],
 ['02','Выбор пути','Выберите один из двух физических маркеров на полигоне.'],
 ['03','Задание','Соберите три осколка или удержите резонатор и победите хранителя.'],
 ['04','Эвакуация','Доберитесь до канала выхода и удержите его до завершения.'],
];

/** Independent views; only explicit launch sends an intent to the game. */
export class EvolutionView {
 constructor({expeditionState=null,contractState=contractEmpty,achievementState=[],onAction=()=>{},onBack=()=>{}}={}){
  this.expeditionState=expeditionState;this.contractState=contractState;this.achievementState=achievementState;this.onAction=onAction;this.onBack=onBack;
  this.tab='expedition';this.mapId=EXPEDITION_MAPS[0].id;this.difficulty='normal';this.seed='';this.message='';this.root=null;this.container=null;
 }
 setData({expeditionState,contractState,achievementState}={}){
  if(expeditionState!==undefined)this.expeditionState=expeditionState;
  if(contractState!==undefined)this.contractState=contractState??contractEmpty;
  if(achievementState!==undefined)this.achievementState=achievementState??[];
  return this;
 }
 setTab(tab){this.tab=tab==='expeditions'?'expedition':['expedition','contracts','achievements'].includes(tab)?tab:'expedition';this.message='';return this;}
 setSelection({mapId,difficulty,expeditionSeed}={}){
  if(EXPEDITION_MAPS.some(m=>m.id===mapId))this.mapId=mapId;
  if(Object.hasOwn(difficulties,difficulty))this.difficulty=difficulty;
  if(expeditionSeed!==undefined){try{this.seed=String(parseExpeditionSeed(expeditionSeed)??'');}catch{}}
  return this;
 }
 markup(){
  const contracts=this.contractState, daily=Array.isArray(contracts.daily)?contracts.daily:[];
  const achievements=Array.isArray(this.achievementState)?this.achievementState:[];
  const tabs=[['expedition','Экспедиции','Новый маршрут'],['contracts','Контракты',`${daily.filter(c=>c.complete).length} / ${daily.length} сегодня`],['achievements','Достижения',`${achievements.filter(a=>a.unlocked).length} / ${achievements.length}`]];
  return `<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="evo-title"><article class="archive-panel evolution-panel"><header class="settings-header evo-header"><div><p class="eyebrow">VECTOR // EVOLUTION</p><h1 id="evo-title">Командный центр</h1></div><div class="evo-seals" aria-label="Печати за выполнение контрактов"><b>⬡</b><div><strong>${fmt(contracts.seals)}</strong><small>ПЕЧАТЕЙ</small></div></div><button class="close-button" data-evo-action="back" aria-label="Закрыть">×</button></header>
   <div class="archive-content evo-content"><nav class="evo-tabs" aria-label="Разделы командного центра">${tabs.map(([id,label,detail])=>`<button type="button" class="evo-tab" data-evo-tab="${id}" aria-pressed="${this.tab===id}"><b>${label}</b><small>${detail}</small></button>`).join('')}</nav>
   ${this.tab==='expedition'?this.expeditionMarkup():this.tab==='contracts'?this.contractMarkup():this.achievementMarkup()}
   </div><footer class="settings-footer evo-footer"><span>Локальный профиль · сохранение прогресса на этом устройстве</span>${this.tab==='expedition'?'<button type="button" class="evo-footer-start" data-evo-action="start">Начать экспедицию →</button>':''}<button type="button" class="button-compact" data-evo-action="back">Назад</button></footer></article></section>`;
 }
 expeditionMarkup(){
  const selected=EXPEDITION_MAPS.find(m=>m.id===this.mapId)??EXPEDITION_MAPS[0];
  const style=`--evo-accent:${selected.accent};--evo-glow:${selected.glow}`;
  return `<section class="evo-hero" style="${style}"><div class="evo-hero-copy"><span class="menu-kicker"><i></i> ПОЛЕВОЙ ПРОТОКОЛ // EXPEDITION</span><h2>За пределами<br><em>известного.</em></h2><p>Разведка, развилка и новый маршрут к эвакуации. Код экспедиции позволяет повторно получить тот же вариант задания на выбранном полигоне.</p><div class="evo-mission-tags"><span>4 ПОЛИГОНА</span><span>2 ВЕТКИ</span><span>СЛУЧАЙНЫЙ ИЛИ ЗАДАННЫЙ КОД</span></div></div><div class="evo-hero-art"><img src="./evolution-worlds/${selected.id}.webp" width="1200" height="675" alt="Панорама: ${selected.title}" decoding="async" loading="eager">${mapGraphic(selected.id)}<span>СЕКТОР ${selected.code}<b>${selected.title}</b></span></div></section>
   <header class="evo-section-head"><div><span>01 // ВЫБОР СЕКТОРА</span><h3>Четыре мира</h3></div><small>Рендеры игрового движка · схемы секторов</small></header>
   <div class="evo-map-grid" role="group" aria-label="Сектор экспедиции">${EXPEDITION_MAPS.map(map=>`<button type="button" class="evo-map-card" data-evo-map="${map.id}" aria-pressed="${map.id===this.mapId}" style="--evo-accent:${map.accent};--evo-glow:${map.glow}"><div class="evo-map-art"><img src="./evolution-worlds/${map.id}.webp" width="1200" height="675" alt="" decoding="async" loading="eager">${mapGraphic(map.id)}<span>${map.code}</span></div><strong>${map.title}</strong><small>${map.terrain}</small></button>`).join('')}</div>
   <header class="evo-section-head"><div><span>02 // БРИФИНГ МИССИИ</span><h3>${selected.title}</h3></div><small>${selected.code} · ${selected.terrain}</small></header>
   <section class="evo-briefing" style="${style}"><div class="evo-briefing-main"><span class="evo-call-sign"><i></i> ЛИРА // КАНАЛ ОТКРЫТ</span><h4>Задача оператора</h4><p>${selected.description}</p><ol class="evo-timeline">${timeline.map(([n,title,desc])=>`<li><b>${n}</b><div><strong>${title}</strong><small>${desc}</small></div></li>`).join('')}</ol><div class="evo-branch-disclosure"><b>Две дороги, один выход.</b><p>Подойдите к одному из двух маркеров и удерживайте указанную клавишу действия. Сменить ветку после выбора нельзя.</p><div class="evo-branch-options"><div><strong>АРХИВ · +950 очков</strong><small>Три осколка сигнала, затем эвакуация. Без Стража.</small></div><div><strong>РЕЗОНАНС · +1800 очков</strong><small>Удержание узла, испытание Стража и эвакуация. Больше очков за завершение.</small></div></div></div></div>
   <aside class="evo-target"><img src="./model-gallery/${selected.render}.webp" width="760" height="460" alt="3D-модель: ${selected.guardian}" decoding="async" loading="eager"><span>ПРИМЕР ВОЗМОЖНОГО ХРАНИТЕЛЯ</span><h4>${selected.guardian}</h4><small>Страж выбирается кодом задания из четырёх вариантов и появляется только в ветке «Резонанс». Настоящий рендер модели из игры.</small></aside></section>
   <section class="evo-launch"><div><label>Сложность<select data-evo-difficulty>${Object.entries(difficulties).map(([id,title])=>`<option value="${id}" ${id===this.difficulty?'selected':''}>${title}</option>`).join('')}</select></label><label>Код задания (необязательно)<input data-evo-seed inputmode="numeric" maxlength="10" value="${esc(this.seed)}" placeholder="Случайный при старте" autocomplete="off" aria-describedby="evo-seed-help"></label><button type="button" class="evo-secondary" data-evo-action="random-seed">Новый код</button></div><p id="evo-seed-help">Целое число 0–4294967295. Оставьте поле пустым для нового случайного задания.</p><button class="evo-primary" type="button" data-evo-action="start">Начать экспедицию <b>→</b></button><p class="evo-message" role="status">${esc(this.message)}</p></section>`;
 }
 contractMarkup(){
  const s=this.contractState, daily=Array.isArray(s.daily)?s.daily:[], milestones=Array.isArray(s.milestones)?s.milestones:[];
  return `<section class="evo-contract-hero"><div><span class="menu-kicker"><i></i> КОНТРАКТЫ ОПЕРАТОРА</span><h2>Задания, которые<br>оставляют след.</h2><p>Печати и награды начисляются автоматически после засчитываемого завершённого боя. Тренировка, чит-команды и выход до результата не засчитываются. Дневные задания обновляются в 00:00 UTC. Печати не тратятся, а контрактные облики не продаются и не разыгрываются в кейсах.</p></div><div><strong>${fmt(s.seals)}</strong><small>ПОЛУЧЕНО ПЕЧАТЕЙ</small><span>⬡</span></div></section>
   ${s.clockBlocked?'<aside class="evo-warning" role="status">Обнаружено изменение даты устройства назад. Новые дневные награды приостановлены до восстановления корректной даты.</aside>':''}
   <header class="evo-section-head"><div><span>01 // UTC · ${esc(s.day)}</span><h3>Дневные контракты</h3></div><small>${daily.filter(c=>c.complete).length} / ${daily.length} выполнено</small></header>
   <div class="evo-contract-grid">${daily.length?daily.map(c=>this.contractCard(c,'daily')).join(''):'<p class="evo-empty">Дневные задания сейчас недоступны.</p>'}</div>
   <header class="evo-section-head"><div><span>02 // РАЗВИТИЕ ОПЕРАТОРА</span><h3>Долгосрочные контракты</h3></div><small>${milestones.filter(c=>c.complete).length} / ${milestones.length} выполнено</small></header>
   <div class="evo-contract-grid">${milestones.length?milestones.map(c=>this.contractCard(c,'milestone')).join(''):'<p class="evo-empty">Долгосрочные задания сейчас недоступны.</p>'}</div>`;
 }
 contractCard(c,kind){
  const complete=Boolean(c.complete),target=finite(c.target),progress=Math.min(finite(c.progress),target),percent=ratio(progress,target);
  const asset=typeof c.rewardSkinId==='string'&&/^[a-z0-9-]+$/.test(c.rewardSkinId)?c.rewardSkinId:null;
  return `<article class="evo-contract-card ${complete?'is-complete':''}"><div class="evo-contract-meta"><span>${kind==='daily'?'ДНЕВНОЙ':'ДОЛГОСРОЧНЫЙ'}</span><b>${complete?'✓ ВЫПОЛНЕНО':'В ПРОЦЕССЕ'}</b></div><h4>${esc(c.name)}</h4><p>${esc(c.description)}</p><div class="evo-progress" role="progressbar" aria-label="Прогресс: ${esc(c.name)}" aria-valuemin="0" aria-valuemax="${target||1}" aria-valuenow="${progress}"><i style="width:${percent}%"></i></div><div class="evo-progress-caption"><span>${fmt(progress)} / ${fmt(target)}</span><small>${Math.round(percent)}%</small></div>
  <div class="evo-reward">${asset?`<img src="./skin-gallery/${asset}.webp" width="120" height="75" alt="Превью награды" loading="lazy">`:'<b aria-hidden="true">⬡</b>'}<div><small>${complete?'НАГРАДА ПОЛУЧЕНА':'НАГРАДА'}</small><strong>${esc(c.rewardText??'')}</strong></div></div></article>`;
 }
 achievementMarkup(){
  const rows=Array.isArray(this.achievementState)?this.achievementState:[], done=rows.filter(a=>a.unlocked).length;
  return `<section class="evo-achievement-hero"><div><span class="menu-kicker"><i></i> АРХИВ ОПЕРАТОРА</span><h2>Каждый пройденный путь<br>имеет значение.</h2><p>События и результаты основной игры остаются в вашем локальном архиве. Достижения открываются автоматически.</p></div><div><strong>${done} / ${rows.length}</strong><small>ОТКРЫТО</small><div class="evo-progress"><i style="width:${ratio(done,rows.length)}%"></i></div></div></section>
  <div class="evo-achievement-grid">${rows.length?rows.map(a=>`<article class="evo-achievement-card ${a.unlocked?'is-complete':''}"><span aria-hidden="true">${a.unlocked?'✓':'◇'}</span><div><small>${a.unlocked?'ОТКРЫТО':'ЕЩЁ НЕ ОТКРЫТО'}</small><h4>${esc(a.name)}</h4><p>${esc(a.description)}</p></div></article>`).join(''):'<p class="evo-empty">Список достижений пока недоступен.</p>'}</div>`;
 }
 bind(container){
  this.container=container;this.root=container.querySelector('.evolution-panel');if(!this.root)return;
  this.root.addEventListener('click',event=>{
    const tab=event.target.closest('[data-evo-tab]'),map=event.target.closest('[data-evo-map]'),action=event.target.closest('[data-evo-action]');
    if(tab){this.setTab(tab.dataset.evoTab);this.render({top:true});return;}
    if(map&&EXPEDITION_MAPS.some(m=>m.id===map.dataset.evoMap)){this.mapId=map.dataset.evoMap;this.render();return;}
    if(!action)return;
    const type=action.dataset.evoAction;
    if(type==='back'){this.onBack();return;}
    if(type==='random-seed'){
      try{const random=new Uint32Array(1);if(typeof globalThis.crypto?.getRandomValues!=='function')throw Error('Генератор кода недоступен.');globalThis.crypto.getRandomValues(random);this.seed=String(random[0]);this.message='Создан новый код задания.';this.render();}
      catch(error){this.say(error.message);}
      return;
    }
    if(type==='start')this.start();
  });
  this.root.addEventListener('input',event=>{if(event.target.matches('[data-evo-seed]')){this.seed=event.target.value;this.message='';this.say('');}});
  this.root.addEventListener('change',event=>{if(event.target.matches('[data-evo-difficulty]')&&Object.hasOwn(difficulties,event.target.value))this.difficulty=event.target.value;});
  this.root.querySelectorAll('.evo-reward img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;},{once:true}));
 }
 say(message){this.message=message;const field=this.root?.querySelector('.evo-message');if(field)field.textContent=message;}
 start(){
  try{
    const expeditionSeed=parseExpeditionSeed(this.seed);
    if(!EXPEDITION_MAPS.some(m=>m.id===this.mapId)||!Object.hasOwn(difficulties,this.difficulty))throw Error('Выберите доступный сектор и сложность.');
    this.onAction({action:'expedition-start',mode:'expedition',mapId:this.mapId,difficulty:this.difficulty,...(expeditionSeed===undefined?{}:{expeditionSeed})});
    return true;
  }catch(error){this.say(error.message||'Не удалось запустить экспедицию.');const input=this.root?.querySelector('[data-evo-seed]');input?.focus({preventScroll:true});input?.scrollIntoView({block:'center'});return false;}
 }
 render({top=false}={}){
  if(!this.root?.isConnected)return;
  const scroll=this.root.querySelector('.evo-content')?.scrollTop??0,focus=this.root.ownerDocument.activeElement,keys=['evoTab','evoMap','evoAction'];
  this.container.innerHTML=this.markup();this.bind(this.container);
  const content=this.root.querySelector('.evo-content');if(content)content.scrollTop=top?0:scroll;
  const candidate=[...this.root.querySelectorAll('button')].find(el=>keys.some(k=>focus?.dataset?.[k]&&el.dataset[k]===focus.dataset[k]));
  candidate?.focus({preventScroll:true});
 }
}
