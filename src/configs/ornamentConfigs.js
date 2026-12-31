// Purely decorative, universally available modules. No unlock requirement or stats.
const entry=(id,name,description,color)=>Object.freeze({id,name,description,color});
export const ORNAMENT_CATALOG=Object.freeze({
 emblem:Object.freeze([
  entry('none','Без эмблемы','Оригинальный корпус без дополнительного знака.','#71879b'),
  entry('rift','Разлом','Двухслойный ромб с пустым центром.','#87c9ff'),
  entry('nova','Новая звезда','Восьмилучевая звезда дальнего света.','#ffcc82'),
  entry('crown','Корона','Геометрическая эмблема корпуса Стража.','#e0c278'),
  entry('orbit','Орбита','Кольцевая печать орбитальной экспедиции.','#a8f4ea'),
 ]),
 accent:Object.freeze([
  entry('skin','Как у скина','Сохраняет оригинальное свечение покрытия.','#71879b'),
  entry('ice','Ледяное свечение','Чистый холодный голубой контур.','#86e8ff'),
  entry('amber','Янтарное свечение','Тёплый золотой импульс.','#ffbf62'),
  entry('mint','Мятное свечение','Свежий зелёный спектр.','#87ffbf'),
  entry('violet','Фиолетовое свечение','Спокойный пурпурный неон.','#c5a5ff'),
 ]),
});
export const DEFAULT_ORNAMENTS=Object.freeze({emblem:'none',accent:'skin'});
export function sanitizeWeaponOrnaments(value={}) {
 const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 return Object.fromEntries(Object.entries(DEFAULT_ORNAMENTS).map(([field,fallback])=>[field,ORNAMENT_CATALOG[field].some(item=>item.id===source[field])?source[field]:fallback]));
}
