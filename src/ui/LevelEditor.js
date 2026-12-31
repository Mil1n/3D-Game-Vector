import { WIDTH, HEIGHT, START, FINISH, sampleTrack } from './TrackWorkshop.js';
import { WORKSHOP_KEY, TILE, formatWorkshopLevel, validateWorkshopLevel, encodeWorkshopLevel, decodeWorkshopLevel, workshopAudit, workshopLink, readWorkshopHash, blankWorkshopLevel } from '../world/workshopMap.js';

const brushNames=['Проход','Стена','Точка','Укрытие'];
const symbols=['','▧','◇','▣'];
const escape = text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const template=()=>{
  const cells=sampleTrack();
  for(const i of [15,30,61,79])if(cells[i]===0)cells[i]=TILE.cover;
  return formatWorkshopLevel(cells,'Контур 01');
};

/** Standalone editor: the game provides onPlay(level); no game progress writes. */
export class LevelEditor {
  constructor({storage=globalThis.localStorage,location=globalThis.location,onPlay=()=>{},onBack=()=>{}}={}){
    this.storage=storage;this.location=location;this.onPlay=onPlay;this.onBack=onBack;
    this.level=template();this.brush=TILE.wall;this.undo=[];this.redo=[];this.message='Выберите инструмент и нажимайте клетки.';this.root=null;this.banner=null;
    try{const saved=storage?.getItem(WORKSHOP_KEY);const legacy=storage?.getItem('vector-track-v1');if(saved)this.level=decodeWorkshopLevel(saved);else if(legacy)this.level=decodeWorkshopLevel(legacy);}
    catch{this.message='Старое сохранение не удалось прочитать. Оно не было перезаписано.';}
    if(location?.hash?.startsWith('#workshop=')){try{this.banner=readWorkshopHash(location.hash);}catch(error){this.message=error.message;}}
  }
  markup(){
    const a=workshopAudit(this.level);
    const cells=this.level.cells.map((v,i)=>{
      const fixed=i===START||i===FINISH, status=i===START?'Старт':i===FINISH?'Финиш':brushNames[v];
      return `<button type="button" class="workshop-cell" data-workshop-cell="${i}" data-tile="${fixed?(i===START?'start':'finish'):v}" aria-label="Строка ${Math.floor(i/WIDTH)+1}, столбец ${i%WIDTH+1}: ${status}" ${fixed?'disabled':''}>${fixed?(i===START?'S':'F'):symbols[v]}</button>`;
    }).join('');
    return `<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="workshop-title"><article class="archive-panel workshop-panel"><header class="settings-header"><div><p class="eyebrow">OVERDRIVE // LEVEL LAB</p><h1 id="workshop-title">Мастерская 3D-трасс</h1></div><button class="close-button" data-workshop-action="back" aria-label="Закрыть">×</button></header>
      <div class="archive-content workshop-content"><div class="workshop-intro"><div><span class="menu-kicker"><i></i> РЕДАКТОР ПОЛИГОНОВ · 12 × 8</span><p>Создайте тренировочный маршрут и запустите его в настоящем 3D-мире. Финиш и все точки должны быть связаны проходами. Оружие, противники, XP и рейтинги отключены.</p></div><span class="workshop-badge">LOCAL<br>BUILD 01</span></div>
      ${this.banner?`<aside class="workshop-banner"><span>В ссылке уровень «${escape(this.banner.name)}»</span><button data-workshop-action="link-import">Загрузить</button><button data-workshop-action="link-dismiss">Оставить текущий</button></aside>`:''}
      <label class="workshop-name">Название трассы<input data-workshop-name maxlength="60" value="${escape(this.level.name)}" autocomplete="off"></label>
      <div class="workshop-layout"><div class="workshop-workspace"><div class="workshop-brushes" role="group" aria-label="Инструменты">${brushNames.map((name,i)=>`<button type="button" data-workshop-brush="${i}" aria-pressed="${i===this.brush}" data-brush="${i}"><i>${symbols[i]||'·'}</i>${name}</button>`).join('')}</div>
      <div class="workshop-grid" role="group" aria-label="Сетка трассы" style="--workshop-columns:${WIDTH}">${cells}</div><div class="workshop-grid-caption"><span>S — старт</span><span>◇ — контрольная точка</span><span>F — финиш</span></div></div>
      <aside class="workshop-inspector"><div class="workshop-audit" data-workshop-audit data-valid="${a.ok}"><strong>${a.ok?'Маршрут готов':'Есть разрыв пути'}</strong><small>${a.checkpoints} точек · ${a.reached} доступных клеток</small><small>${a.walls} стен · ${a.cover} укрытий</small></div>
      <button class="workshop-primary" data-workshop-action="play" ${a.ok?'':'disabled'}>▶ Запустить в 3D</button><button data-workshop-action="save">Сохранить локально</button><div class="workshop-pair"><button data-workshop-action="undo" ${this.undo.length?'':'disabled'}>↶ Отменить</button><button data-workshop-action="redo" ${this.redo.length?'':'disabled'}>↷ Повторить</button></div><div class="workshop-pair"><button data-workshop-action="template">Шаблон</button><button data-workshop-action="clear">Очистить</button></div>
      <small>Точки проходятся в порядке слева направо, сверху вниз, затем финиш. Укрытия можно перепрыгивать, но для проверки маршрута они считаются преградой.</small></aside></div>
      <section class="workshop-share"><label>JSON-код уровня или ссылка<textarea data-workshop-code rows="3" maxlength="6500" spellcheck="false">${escape(encodeWorkshopLevel(this.level))}</textarea></label><div class="workshop-pair"><button data-workshop-action="export">Код JSON</button><button data-workshop-action="share">Ссылка</button><button data-workshop-action="import">Импорт</button></div><p class="workshop-message" role="status">${escape(this.message)}</p></section>
      </div><footer class="settings-footer"><span>Всё хранится в вашем браузере · без публикации</span><button data-workshop-action="back">Назад</button></footer></article></section>`;
  }
  bind(container){
    this.root=container.querySelector('.workshop-panel');if(!this.root)return;
    this.container=container;
    this.root.addEventListener('click',event=>{
      const cell=event.target.closest('[data-workshop-cell]'),brush=event.target.closest('[data-workshop-brush]'),action=event.target.closest('[data-workshop-action]');
      if(cell)this.paint(Number(cell.dataset.workshopCell));
      else if(brush){this.brush=Number(brush.dataset.workshopBrush);this.render();}
      else if(action)this.action(action.dataset.workshopAction);
    });
    this.root.addEventListener('change',event=>{
      if(event.target.matches('[data-workshop-name]')){try{this.syncName();}catch(error){this.message=error.message;this.root.querySelector('.workshop-message').textContent=this.message;}}
    });
  }
  render(){
    if(!this.root?.isConnected)return;
    const sc=this.root.querySelector('.workshop-content')?.scrollTop||0;
    const focus=this.root.ownerDocument.activeElement, key=focus?.dataset?.workshopCell??null, action=focus?.dataset?.workshopAction??null, brush=focus?.dataset?.workshopBrush??null;
    this.container.innerHTML=this.markup();this.bind(this.container);
    const content=this.root.querySelector('.workshop-content');if(content)content.scrollTop=sc;
    const selector=key!==null?`[data-workshop-cell="${key}"]`:action?`[data-workshop-action="${action}"]`:brush!==null?`[data-workshop-brush="${brush}"]`:null;
    if(selector)this.root.querySelector(selector)?.focus({preventScroll:true});
  }
  replace(next,message='Изменения внесены.'){
    const validated=validateWorkshopLevel(next);
    if(encodeWorkshopLevel(validated)!==encodeWorkshopLevel(this.level)){
      this.undo.push(this.level);this.undo=this.undo.slice(-40);this.redo=[];this.level=validated;
    }
    this.message=message;this.render();
  }
  syncName(){
    const field=this.root?.querySelector('[data-workshop-name]');
    if(!field||field.value.trim()===this.level.name)return;
    const previous=this.level;const next=validateWorkshopLevel({...this.level,name:field.value});
    this.undo.push(previous);this.undo=this.undo.slice(-40);this.redo=[];this.level=next;
    this.message='Название изменено.';
    this.root.querySelector('.workshop-message').textContent=this.message;
    const code=this.root.querySelector('[data-workshop-code]');
    if(code.value===encodeWorkshopLevel(previous))code.value=encodeWorkshopLevel(next);
    this.root.querySelector('[data-workshop-action=undo]').disabled=false;
    this.root.querySelector('[data-workshop-action=redo]').disabled=true;
  }
  paint(i){
    if(!Number.isInteger(i)||i<=START||i>=FINISH)return;
    try{this.syncName();const cells=[...this.level.cells];cells[i]=this.brush;this.replace({...this.level,cells});}catch(error){this.message=error.message;this.render();}
  }
  parseImport(raw){
    const value=raw.trim();
    if(value.startsWith('#workshop='))return readWorkshopHash(value);
    if(/^https?:\/\//i.test(value)){const url=new URL(value);return readWorkshopHash(url.hash)||(()=>{throw Error('В ссылке отсутствует уровень.');})();}
    return decodeWorkshopLevel(value);
  }
  action(action){
    try{
      // Commit an in-progress name without relying on focus/blur order.
      if(action!=='back')this.syncName();
      if(action==='back'){this.onBack();return;}
      if(action==='play'){
        if(!workshopAudit(this.level).ok)throw Error('Маршрут должен быть связан.');
        this.onPlay(validateWorkshopLevel(this.level));return;
      }
      if(action==='save'){if(!this.storage)throw Error('Локальное хранилище недоступно.');this.storage.setItem(WORKSHOP_KEY,encodeWorkshopLevel(this.level));this.message='Уровень сохранён локально.';this.render();return;}
      if(action==='template'){this.replace(template(),'Загружен шаблон. Можно отменить.');return;}
      if(action==='clear'){this.replace(blankWorkshopLevel(),'Новая пустая трасса. Можно отменить.');return;}
      if(action==='undo'&&this.undo.length){this.redo.push(this.level);this.level=this.undo.pop();this.message='Последнее изменение отменено.';this.render();return;}
      if(action==='redo'&&this.redo.length){this.undo.push(this.level);this.level=this.redo.pop();this.message='Изменение восстановлено.';this.render();return;}
      if(action==='import'){this.replace(this.parseImport(this.root.querySelector('[data-workshop-code]').value),'Уровень импортирован. Можно отменить.');return;}
      if(action==='link-import'&&this.banner){const level=this.banner;this.banner=null;this.replace(level,'Уровень из ссылки загружен. Можно отменить.');return;}
      if(action==='link-dismiss'){this.banner=null;this.render();return;}
      if(action==='share'||action==='export'){
        const code=action==='share'?workshopLink(this.level,this.location):encodeWorkshopLevel(this.level);
        const field=this.root.querySelector('[data-workshop-code]');field.value=code;field.focus();field.select();
        this.message=action==='share'?'Ссылка готова для копирования.':'JSON готов для копирования.';
        this.root.querySelector('.workshop-message').textContent=this.message;return;
      }
    }catch(error){this.message=error.message||'Ошибка редактора.';const p=this.root?.querySelector('.workshop-message');if(p)p.textContent=this.message;}
  }
}
