// Original cosmetic-only VECTOR finishes. One purchase unlocks the finish for
// every fictional model. No item affects stats, equipment handling or simulation.
const finish = (id,name,rarity,price,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description) => Object.freeze({
  id,name,rarity,price,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description,
});
export const SKIN_CATALOG = Object.freeze([
  finish('carbon-vein','Углепластик','common',60,'#2c3542','#828e9b','#141c2b','#87d5ea',1,'#697986',.57,.31,'Матовый графит и диагональное волокно.'),
  finish('desert-echo','Песочный сигнал','common',60,'#947345','#dac69c','#484337','#ffbc66',2,'#584937',.72,.23,'Керамика пустынных экспедиций и контурные полосы.'),
  finish('oxide','Медный след','common',60,'#5d4944','#b98263','#332d31','#72ddd1',3,'#267f77',.44,.52,'Медь с бирюзовой патиной и фактурой сплава.'),
  finish('frostline','Ледяной разлом','rare',100,'#b7d7e6','#f0f8fc','#284c63','#63dbff',4,'#4884b0',.29,.34,'Полярная эмаль с ледяными гранями.'),
  finish('toxic-grid','Химический контур','rare',100,'#294c39','#79a65b','#182c24','#ccff5e',5,'#c7ee73',.42,.42,'Изумрудные панели и электрическая сетка.'),
  finish('sunset-drive','Закатный драйв','rare',100,'#7f284a','#ff9562','#302942','#ffa83b',6,'#ffb96a',.41,.4,'Магента и янтарные полосы ретрофутуризма.'),
  finish('phantom-circuit','Фантомная схема','epic',160,'#292d65','#566cd2','#11162e','#70e7ff',7,'#96baff',.31,.61,'Индиго, контуры микросхем и голубые импульсы.'),
  finish('blood-moon','Багровая луна','epic',160,'#8e1735','#db5b69','#220f1c','#ff456c',8,'#e6ad89',.29,.6,'Красный лак с лунными орбитами.'),
  finish('spectrum-shard','Спектральный осколок','epic',160,'#633b8e','#b18bea','#252641','#77ffed',9,'#52ddeb',.23,.57,'Холодные переливы призматических панелей.'),
  finish('royal-forge','Королевская кузня','legendary',240,'#69502b','#ffd379','#25252c','#fff0b0',10,'#f8cb73',.28,.75,'Золото, геометрическая гравировка и тёмный композит.'),
  finish('event-horizon','Горизонт событий','legendary',240,'#251935','#8f4cba','#110c24','#f83be0',11,'#cc7ce7',.23,.59,'Орбитальный рисунок, пурпурный космический спектр.'),
  finish('aurora-zero','Нулевая аврора','legendary',240,'#407c77','#b3f6da','#173b4c','#d4fff4',12,'#93f5ce',.23,.55,'Светлая переливчатая керамика с полярным свечением.'),
]);
export const SKIN_BY_ID = Object.freeze(Object.fromEntries(SKIN_CATALOG.map(skin=>[skin.id,skin])));
export const DEFAULT_WEAPON_SKIN = 'default';

// Contract-exclusive finishes never participate in the coin shop or cases.
const reward=(id,name,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description,source)=>Object.freeze({
  ...finish(id,name,'legendary',null,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description),exclusive:true,source,
});
export const CONTRACT_SKIN_CATALOG = Object.freeze([
 reward('contract-daybreak','Рассвет дозора','#805238','#ffc877','#372b42','#ffdfb4',13,'#fff0ac',.33,.53,'Тёплый янтарь и узор восходящего солнца.','3 ежедневные печати'),
 reward('contract-starpulse','Звёздный импульс','#23346e','#7c9de9','#161b42','#b4dbff',14,'#e0f6ff',.26,.62,'Глубокий синий, созвездия и ледяной свет.','10 ежедневных печатей'),
 reward('contract-eternal','Вечная вахта','#2f4238','#acdca1','#152923','#c4ffad',15,'#dafbc3',.31,.68,'Зелёный композит с волнами защитного поля.','25 ежедневных печатей'),
 reward('contract-vanguard','Авангард','#47384f','#d59cb9','#292039','#ffa4da',16,'#fbd2ec',.29,.62,'Сливовый металл и фрактальные знаки дозора.','120 подтверждённых противников'),
 reward('contract-crown','Корона Стража','#3e475d','#efddaf','#1e2537','#fff6c1',17,'#eed699',.25,.78,'Сталь, золотые венцы и ромбовидная гравировка.','5 побед в подтверждённых боях'),
 reward('contract-strider','Хроника разлома','#523b3b','#be9472','#24212e','#eea894',18,'#f8cba6',.4,.51,'Бронза с геометрической летописью.','15 подтверждённых боёв'),
 reward('contract-atlas','Атлас','#24515f','#89d1d9','#142e45','#8cf9f0',19,'#c6fce9',.27,.62,'Бирюзовый титан и картографические линии.','5 разных боевых режимов'),
]);
export const ALL_SKIN_CATALOG = Object.freeze([...SKIN_CATALOG,...CONTRACT_SKIN_CATALOG]);
export const ALL_SKIN_BY_ID = Object.freeze(Object.fromEntries(ALL_SKIN_CATALOG.map(skin=>[skin.id,skin])));
