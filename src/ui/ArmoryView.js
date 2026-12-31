const ESCAPE = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc = value => String(value??'').replace(/[&<>"']/g,char=>ESCAPE[char]);
const color = value => typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#8db8c8';
const assetId = id => typeof id==='string' && /^[a-z0-9-]{1,60}$/.test(id) ? id : null;
const int = value => Number.isFinite(Number(value))?Math.max(0, Math.floor(Number(value))):0;
const rarities = Object.freeze({common:['Обычный','#aab9cf'],rare:['Редкий','#65a8ff'],epic:['Эпический','#c38bfa'],legendary:['Легендарный','#f3be75']});
export const ARMORY_SCOPES = Object.freeze([
  ['carbine','Карабин'], ['scatter','Дробовик'], ['rail','Рельсотрон'], ['plasma','Плазма'], ['nova','Сверхнова'],
]);
const rarity = item => rarities[item.rarity]??rarities.common;
const pct = n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:4}).format(Math.max(0,Number(n)||0)*100)+'%';
const money = n=>new Intl.NumberFormat('ru-RU').format(int(n));
const defaultItem = Object.freeze({id:'default',name:'Стандартный облик',rarity:'common',color:'#58727f',accent:'#68d8e1',description:'Исходное оформление модели. Доступно всегда.',owned:true,price:0});
const zero = Object.freeze({coins:0,items:[],owned:[],equipped:{},casePrice:50,caseOdds:[],collectionComplete:false,earned:0,spent:0});
function preview(item){
  const id=assetId(item.id);
  const c=color(item.color), a=color(item.accent??item.secondaryColor??item.color);
  const art=`<span class="armory-swatch" aria-hidden="true" style="--finish-color:${c};--finish-accent:${a}"><i></i><i></i><i></i></span>`;
  return `<div class="armory-preview" style="--finish-color:${c};--finish-accent:${a}">${art}${id?`<img src="${id==='default'?'./model-gallery/carbine.webp':'./skin-gallery/'+id+'.webp'}" width="760" height="460" alt="Внешний вид: ${esc(item.name)}" loading="eager" decoding="async">`:''}<span class="armory-preview-label">ВИЗУАЛЬНЫЙ ОБЛИК</span></div>`;
}
const errors = {
  insufficient:'Недостаточно монет.', 'insufficient-coins':'Недостаточно монет.', 'insufficient-funds':'Недостаточно монет.',
  'already-owned':'Этот облик уже есть в коллекции.', owned:'Этот облик уже есть в коллекции.',
  'not-owned':'Сначала получите этот облик.', 'collection-complete':'Все облики уже собраны.',
  'exclusive-skin':'Этот облик выдаётся за испытание.', 'random-unavailable':'Случайный выбор недоступен. Попробуйте позже.', 'invalid-skin':'Неизвестный облик.', 'invalid-scope':'Неизвестная модель.', 'invalid-item':'Неизвестный облик.',
};
const weaponName = scope => ARMORY_SCOPES.find(([id])=>id===scope)?.[1]??'Модель';
const isNewSeries=item=>item?.series==='detail'||item?.series==='premium'||item?.premium===true||String(item?.id??'').startsWith('detail-');

/** Stateless content and an event-driven view controller. Economy mutations are
 * owned by SaveManager; this module never changes a balance or rolls a case. */
export class ArmoryView {
  constructor({state=zero,onAction=()=>{},onBack=()=>{}}={}){
    this.state=state??zero;this.onAction=onAction;this.onBack=onBack;
    this.tab='shop';this.scope='carbine';this.shopFilter='all';this.pending=null;this.reveal=null;this.revealReceipt=null;this.message='';
    this.container=null;this.root=null;
  }
  setState(state){
    if(state)this.state=state;
    if(this.reveal&&!this.state.items?.some(item=>item.id===this.reveal.id&&item.owned)){this.reveal=null;this.revealReceipt=null;}
    return this;
  }
  setTab(tab){if(['shop','inventory','case','rewards'].includes(tab)){this.tab=tab;this.message='';}return this;}
  markup(){
    const s=this.state;const all=Array.isArray(s.items)?s.items:[];
    const purchased=all.filter(item=>!item.exclusive), rewards=all.filter(item=>item.exclusive), dossiers=rewards.filter(item=>item.series==='archive'), contracts=rewards.filter(item=>item.series!=='archive'), owned=all.filter(item=>item.owned).length, bought=purchased.filter(item=>item.owned).length, earnedRewards=rewards.filter(item=>item.owned).length;
    const price=int(s.casePrice??50),remaining=Array.isArray(s.caseOdds)?s.caseOdds.length:0;
    const tabs=[['case','Кейсы',`${price} монет · ${remaining} осталось`],['shop','Магазин',`${bought} / ${purchased.length} обликов`],['inventory','Коллекция',`${owned} / ${all.length}`],['rewards','Награды',`${earnedRewards} / ${rewards.length}`]];
    const selected=all.find(item=>item.id===s.equipped?.[this.scope])??defaultItem;
    const buttons=tabs.map(([id,label,detail])=>`<button type="button" class="armory-tab ${id==='case'?'armory-tab-case':''}" data-armory-tab="${id}" aria-pressed="${this.tab===id}"><b>${id==='case'?'<span aria-hidden="true">⬡ </span>':''}${label}</b><small>${detail}</small></button>`).join('');
    return `<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="armory-title"><article class="archive-panel armory-panel"><header class="settings-header armory-header"><div><p class="eyebrow">VECTOR // ARMORY</p><h1 id="armory-title">Арсенал обликов</h1></div><div class="armory-wallet" aria-label="Баланс игровых монет"><span class="armory-coin" aria-hidden="true">V</span><div><strong>${money(s.coins)}</strong><small>ИГРОВЫХ МОНЕТ</small></div></div><button class="close-button" data-armory-action="back" aria-label="Закрыть">×</button></header>
      <div class="archive-content armory-content ${this.tab==='case'?'armory-content--case':''}"><section class="armory-intro"><div><span class="menu-kicker"><i></i> КОЛЛЕКЦИЯ ВНЕШНЕГО ВИДА</span><h2>Монеты. Облики. Свой стиль.</h2><p>1 монета за робота, награда начисляется в конце завершённого боевого сеанса. Тренировка, чит-команды и выход до результата монет не дают. Облики меняют только внешний вид. Здесь нет реальных платежей, торговли, вывода средств или покупок за деньги.</p></div><div class="armory-stats"><span>Получено <b>${money(s.earned)}</b></span><span>Потрачено <b>${money(s.spent)}</b></span><span>За монеты <b>${bought} / ${purchased.length}</b></span><span>За контракты <b>${contracts.filter(i=>i.owned).length} / ${contracts.length}</b></span><span>За досье <b>${dossiers.filter(i=>i.owned).length} / ${dossiers.length}</b></span></div></section>
      <nav class="armory-tabs" aria-label="Разделы арсенала">${buttons}</nav>
      ${this.tab==='case'?'':`<section class="armory-scope"><label>Настраиваемая модель${this.scopeSelect()}</label><div><small>ЭКИПИРОВАНО · ${esc(weaponName(this.scope))}</small><strong>${esc(selected?.name??'Стандарт') }</strong></div><small>Один облик можно применить к любой модели. Изображения показывают материал на карабине.</small></section>`}
      <p class="armory-message" role="status" aria-live="polite">${esc(this.message || (this.pending?'Сохранение изменения…':''))}</p>
      ${this.tab==='case'?this.caseMarkup():this.tab==='shop'?this.shopMarkup(purchased):this.tab==='rewards'?'<p class="armory-reward-notice">Эксклюзивные облики выдаются автоматически за выполнение контрактов и досье. Их нельзя купить за монеты или получить из кейса.</p><h2 class="armory-reward-title">THE BREACH · Досье оператора</h2>'+this.archiveProgress()+this.catalogMarkup(dossiers)+'<h2 class="armory-reward-title">Ежедневные и карьерные контракты</h2>'+this.catalogMarkup(contracts):this.catalogMarkup([defaultItem,...all.filter(item=>item.owned&&item.id!=='default')])}
      </div><footer class="settings-footer armory-footer"><span>Локальный профиль · только внутриигровая коллекция</span>${this.tab==='case'&&!this.reveal?`<button type="button" class="armory-mobile-open" data-armory-action="open-footer" ${int(s.coins)<price||!remaining||s.collectionComplete||this.pending?'disabled':''}>Открыть · ${price} монет${remaining?' · '+pct(1/remaining)+' каждый':''}</button>`:''}<button type="button" class="button-compact" data-armory-action="back">Назад</button></footer></article></section>`;
  }
  scopeSelect(){return `<select data-armory-scope aria-label="Модель для экипировки" ${this.pending?'disabled':''}>${ARMORY_SCOPES.map(([id,name])=>`<option value="${id}" ${this.scope===id?'selected':''}>${name}</option>`).join('')}</select>`;}
  shopMarkup(items){
    const newer=items.filter(isNewSeries),classic=items.filter(i=>!isNewSeries(i));
    const available=[['all','Все облики',items.length],['detail','Новая серия',newer.length],['classic','Классика',classic.length],['unowned','Не собраны',items.filter(i=>!i.owned).length]];
    const filter=this.shopFilter==='detail'?newer:this.shopFilter==='classic'?classic:this.shopFilter==='unowned'?items.filter(i=>!i.owned):[...newer,...classic];
    return `<section class="armory-shop-heading"><div><span class="menu-kicker"><i></i> ПРЯМОЙ ВЫБОР</span><h2>Магазин обликов</h2><p>Выберите конкретный облик за указанную цену. Новая серия также участвует в кейсе на равных условиях.</p></div><div class="armory-shop-filters" role="group" aria-label="Фильтры магазина">${available.map(([id,label,count])=>`<button type="button" data-armory-filter="${id}" aria-pressed="${this.shopFilter===id}">${label} <small>${count}</small></button>`).join('')}</div></section>${this.catalogMarkup(filter)}`;
  }
  archiveProgress(){
    const a=this.state.archive;
    if(!a?.milestones?.length)return '';
    return `<div class="dossier-grid armory-dossier">${a.milestones.map(item=>`<article class="dossier-card ${item.complete?'is-complete':''}"><h4>${esc(item.name)} · ${int(item.progress)}/${int(item.target)}</h4><div class="dossier-progress" role="progressbar" aria-label="${esc(item.name)}" aria-valuenow="${int(item.progress)}" aria-valuemin="0" aria-valuemax="${int(item.target)}"><i style="width:${Math.min(100,Math.max(0,int(item.progress)/Math.max(1,int(item.target))*100))}%"></i></div><small>${esc(item.description)}</small></article>`).join('')}</div>`;
  }
  catalogMarkup(items){
    if(!items.length)return '<p class="armory-empty">Коллекция пока пуста.</p>';
    const active=this.state.equipped?.[this.scope]??'default';const busy=Boolean(this.pending);
    return `<div class="armory-grid">${items.map(item=>{
      const [tier,tint]=rarity(item),owned=Boolean(item.owned),equipped=owned&&item.id===active;
      const button=owned?`<button type="button" class="armory-card-button ${equipped?'armory-equipped':''}" data-armory-action="equip" data-armory-id="${esc(item.id)}" ${equipped||busy?'disabled':''}>${equipped?'✓ Экипировано':'Экипировать'}</button>` :item.exclusive?`<div class="armory-contract-locked"><small>${item.series==='archive'?'НАГРАДА ЗА ДОСЬЕ':'НАГРАДА ЗА КОНТРАКТ'}</small><strong>${esc(item.source??'Выполните испытание')}</strong></div>`:`<button type="button" class="armory-card-button armory-buy" data-armory-action="purchase" data-armory-id="${esc(item.id)}" ${busy||int(this.state.coins)<int(item.price)?'disabled':''}>${int(this.state.coins)<int(item.price)?'Не хватает · ': 'Купить · '}${money(item.price)} монет</button>`;
      return `<article class="armory-card ${isNewSeries(item)?'armory-card--detail':''}" style="--rarity-color:${tint}">${preview(item)}${isNewSeries(item)?'<span class="armory-series-badge">НОВАЯ СЕРИЯ</span>':''}<div class="armory-card-body"><div class="armory-card-meta"><span><i></i>${tier}</span><small>${owned?'В КОЛЛЕКЦИИ':item.exclusive?(item.series==='archive'?'ДОСЬЕ':'КОНТРАКТ'):money(item.price)+' МОНЕТ'}</small></div><h3>${esc(item.name)}</h3><p>${esc(item.description??'Декоративная отделка модели.')}</p>${button}</div></article>`;
    }).join('')}</div>`;
  }
  caseMarkup(){
    const s=this.state, odds=Array.isArray(s.caseOdds)?s.caseOdds:[], price=int(s.casePrice??50), no=Boolean(s.collectionComplete)||!odds.length, affordable=int(s.coins)>=price;
    const reveal=this.reveal, receipt=this.revealReceipt, selected=reveal?.id===s.equipped?.[this.scope];
    const raritySummary=Object.keys(rarities).map(tier=>{const rows=odds.filter(item=>item.rarity===tier);return {tier,count:rows.length,chance:rows.reduce((sum,item)=>sum+Math.max(0,Number(item.chance)||0),0)};});
    return `${reveal?`<section class="armory-reveal" role="region" aria-label="Результат открытия кейса" tabindex="-1" style="--rarity-color:${rarity(reveal)[1]}"><div class="armory-reveal-art">${preview(reveal)}<small>ОБЛИК ДОБАВЛЕН В КОЛЛЕКЦИЮ</small></div><div class="armory-reveal-copy"><span class="menu-kicker"><i></i> ПОЛУЧЕН ОБЛИК</span><span class="armory-reveal-tier">${rarity(reveal)[0]}</span><h3>${esc(reveal.name)}</h3><p>${esc(reveal.description??'Декоративная отделка модели.')}</p>${receipt?`<div class="armory-reveal-receipt"><span>Стоимость открытия <b>${money(receipt.price)} монет</b></span><span>Баланс после открытия <b>${money(receipt.balance)} монет</b></span></div>`:''}<div class="armory-reveal-equip"><label>Модель для экипировки${this.scopeSelect()}</label><button type="button" class="armory-reveal-apply" data-armory-action="equip" data-armory-id="${esc(reveal.id)}" ${selected||this.pending?'disabled':''}>${selected?'✓ Экипировано':'Экипировать: '+esc(weaponName(this.scope))}</button></div><div class="armory-reveal-nav"><button type="button" data-armory-tab="inventory">Коллекция →</button><button type="button" data-armory-action="dismiss-reveal">Закрыть результат</button></div><p>Закрытие результата не открывает новый кейс и не списывает монеты.</p></div></section>`:''}
      <section class="armory-case"><div class="armory-case-art" aria-hidden="true"><div class="armory-crate"><i></i><b>V//N</b><span></span></div><small>КОНТЕЙНЕР ОБЛИКОВ / 01</small></div><div class="armory-case-copy"><span class="menu-kicker"><i></i> КЛАССИЧЕСКАЯ И НОВАЯ СЕРИИ</span><h2>Кейс коллекции</h2><div class="armory-case-facts"><div><small>ЦЕНА</small><strong>${money(price)} <em>монет</em></strong></div><div><small>ОСТАЛОСЬ</small><strong>${odds.length} <em>обликов</em></strong></div><div><small>ШАНС НА КАЖДЫЙ</small><strong>${odds.length?pct(1/odds.length):'—'}</strong></div></div><p>За ${money(price)} игровых монет получите один из ещё не собранных обликов магазина. Награды контрактов и досье не входят в кейс. Без повторов: каждый оставшийся предмет имеет одинаковый шанс. Вы также можете выбрать нужный облик напрямую в магазине.</p><button class="armory-open" type="button" data-armory-action="open" ${no||!affordable||this.pending||Boolean(reveal)?'disabled':''}>${no?'Все облики кейса собраны':reveal?'Закройте результат, чтобы вернуться к кейсу':!affordable?'Не хватает монет · '+money(Math.max(0,price-int(s.coins))):'Открыть один кейс · '+money(price)+' монет'}</button><small>Только игровые монеты. Полученный предмет сразу сохраняется; никакого ожидания или имитации выбора.</small></div></section>
      <section class="armory-odds"><header><div><h3>Текущие шансы</h3><p>${odds.length?('Каждый из '+odds.length+' оставшихся предметов: точно 1/'+odds.length+'. Проценты ниже округлены.'):'Все облики магазина собраны; открытие недоступно.'}</p></div><span>${odds.length} ПРЕДМЕТОВ</span></header>
      ${odds.length?`<div class="armory-odds-summary">${raritySummary.map(({tier,count,chance})=>`<div style="--rarity-color:${rarities[tier][1]}"><span>${rarities[tier][0]}</span><strong>${pct(chance)}</strong><small>${count} предметов</small></div>`).join('')}</div>`:''}
      <div class="armory-odds-grid">${odds.map(item=>`<div style="--rarity-color:${rarity(item)[1]}"><span><i></i>${esc(item.name)}</span><b>${pct(item.chance)}</b><small>${rarity(item)[0]}</small></div>`).join('')}</div></section>`;
  }
  bind(container){
    this.container=container;this.root=container.querySelector('.armory-panel');
    if(!this.root)return;
    for(const img of this.root.querySelectorAll('.armory-preview img')){
      const fallback=()=>{img.hidden=true;img.parentElement?.classList.add('armory-preview--swatch');};
      img.addEventListener('error',fallback,{once:true});if(img.complete&&!img.naturalWidth)fallback();
    }
    this.root.addEventListener('click',event=>{
      const tab=event.target.closest('[data-armory-tab]'),filter=event.target.closest('[data-armory-filter]'),button=event.target.closest('[data-armory-action]');
      if(tab){this.setTab(tab.dataset.armoryTab);this.render();const content=this.root?.querySelector('.armory-content');if(content)content.scrollTop=0;return;}
      if(filter&&['all','detail','classic','unowned'].includes(filter.dataset.armoryFilter)){this.shopFilter=filter.dataset.armoryFilter;this.render();return;}
      if(!button||button.disabled)return;
      const action=button.dataset.armoryAction;
      if(action==='back'){if(!this.pending){this.reveal=null;this.revealReceipt=null;}this.onBack();return;}
      if(action==='dismiss-reveal'){this.dismissReveal();return;}
      this.perform(action==='open-footer'?'open':action,button.dataset.armoryId);
    });
    this.root.addEventListener('change',event=>{
      if(event.target.matches('[data-armory-scope]')&&!this.pending&&ARMORY_SCOPES.some(([id])=>id===event.target.value)){this.scope=event.target.value;this.message='';this.render();}
    });
  }
  render(){
    if(!this.root?.isConnected)return;
    const scroll=this.root.querySelector('.armory-content')?.scrollTop??0;
    const focus=this.root.ownerDocument.activeElement, tab=focus?.dataset?.armoryTab, filter=focus?.dataset?.armoryFilter, action=focus?.dataset?.armoryAction, id=focus?.dataset?.armoryId, scope=focus?.matches?.('[data-armory-scope]');
    this.container.innerHTML=this.markup();this.bind(this.container);
    const content=this.root.querySelector('.armory-content');if(content)content.scrollTop=scroll;
    // Do not interpolate untrusted selectors.
    const candidate=scope?this.root.querySelector('[data-armory-scope]'):[...this.root.querySelectorAll('button')].find(el=>(tab&&el.dataset.armoryTab===tab)||(filter&&el.dataset.armoryFilter===filter)||(action&&el.dataset.armoryAction===action&&(id===undefined||el.dataset.armoryId===id)));
    candidate?.focus({preventScroll:true});
  }
  dismissReveal(){if(this.pending)return false;this.reveal=null;this.revealReceipt=null;this.message='';this.render();this.root?.querySelector('[data-armory-action="open"]')?.focus({preventScroll:true});return true;}
  perform(action,id){
    if(this.pending||!['purchase','open','equip'].includes(action))return false;
    const item=id==='default'?defaultItem:this.state.items?.find(i=>i.id===id);
    if(action==='purchase'&&(!item||item.exclusive||item.owned||int(this.state.coins)<int(item.price)))return false;
    if(action==='equip'&&(!item?.owned||this.state.equipped?.[this.scope]===id))return false;
    if(action==='open'&&(this.reveal||this.state.collectionComplete||!this.state.caseOdds?.length||int(this.state.coins)<int(this.state.casePrice??50)))return false;
    this.pending={action,id,scope:this.scope,price:int(this.state.casePrice??50)};this.message='Сохранение изменения…';this.render();
    try{
      const answer=this.onAction({action,id,scope:this.scope});
      if(answer&&typeof answer.then==='function')answer.then(result=>this.complete(result),()=>this.complete({ok:false,reason:'internal'}));
      else if(answer&&typeof answer==='object'&&Object.hasOwn(answer,'ok'))this.complete(answer);
    }catch{this.complete({ok:false,reason:'internal'});}
    return true;
  }
  complete(result={}){
    const pending=this.pending;if(!pending)return;
    this.pending=null;
    this.setState(result?.state);
    if(result?.ok){
      if(pending.action==='open'){
        const skin=typeof result.skin==='string'?this.state.items.find(i=>i.id===result.skin):result.skin;
        this.reveal=skin??null;this.revealReceipt=skin?{price:pending.price,balance:int(this.state.coins)}:null;this.message=skin?'Получен новый облик.':'Кейс открыт.';
        this.tab='case';
      }else if(pending.action==='purchase'){
        const name=this.state.items.find(i=>i.id===pending.id)?.name;
        this.message=name?'Облик «'+name+'» добавлен в коллекцию.':'Облик добавлен в коллекцию.';
      }else this.message='Облик экипирован: '+weaponName(pending.scope)+'.';
    }else this.message=errors[result?.reason]||'Изменение не сохранено. Монеты не вычитаются без успешной операции.';
    this.render();
    if(result?.ok&&pending.action==='open'&&this.reveal){const reveal=this.root?.querySelector('.armory-reveal');reveal?.focus({preventScroll:true});reveal?.scrollIntoView({block:'nearest'});}
  }
}
