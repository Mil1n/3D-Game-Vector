// Original cosmetic-only VECTOR finishes. One purchase unlocks the finish for
// every fictional model. No item affects stats, equipment handling or simulation.
const finish = (id,name,rarity,price,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description,secondaryColor) => Object.freeze({
  id,name,rarity,price,color,plate,dark,accent,pattern,patternColor,roughness,metalness,description,
  ...(secondaryColor ? {secondaryColor,series:'detail'} : {}),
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
  // DETAIL Collection: layered original three-colour patterns, no external artwork.
  finish('neon-drift','Неоновый дрифт','common',60,'#253564','#637acc','#192134','#96ffe6',20,'#27b7b0',.41,.4,'Ночные диагональные ленты с мятным светом и контрастным индиго.','#ba8fff'),
  finish('signal-ribbon','Сигнальная лента','common',60,'#d7c8b1','#fff1d2','#292d37','#ff9a51',21,'#d86f37',.56,.29,'Светлая керамика, оранжевые шевроны и графитовый контур.','#374a5d'),
  finish('glacier-prism','Ледниковая призма','rare',100,'#628eb7','#cde9f5','#243a5d','#9df6ff',22,'#1f678e',.27,.46,'Голубые кристаллические грани с тонкими белыми прожилками.','#e0f9ff'),
  finish('jade-scale','Нефритовый узор','rare',100,'#185c46','#76c5a0','#172f31','#b9ffd2',23,'#47b777',.31,.44,'Переливчатая нефритовая чешуя и золотистая окантовка.','#ffe0a2'),
  finish('emberglass','Огненное стекло','epic',160,'#592a38','#a95548','#241b29','#ffb467',24,'#c83530',.28,.51,'Багровые осколки, золотые трещины и тёмное стекло.','#ffcf7e'),
  finish('koi-circuit','Коралловое течение','epic',160,'#e1cfb9','#fff1df','#402e3f','#ff6f65',25,'#d95055',.34,.46,'Коралловые волны на слоновой кости с тонким лавандовым контуром.','#8d79b3'),
  finish('solar-eclipse','Солнечное затмение','legendary',240,'#24263e','#bca66c','#121528','#ffe7a4',26,'#dbaa4c',.23,.71,'Глубокий индиго, сияющие солнечные кольца и платиновые искры.','#fff0bc'),
  finish('opal-nebula','Опаловая туманность','legendary',240,'#5966b1','#d6c6ed','#252b49','#a7fff5',27,'#58d8d0',.22,.62,'Мягкие бирюзовые и розовые переливы опала, космическая керамика.','#f2a4d5'),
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
// Milestone-exclusive finishes are not sold and never enter a case.
const archive=(id,name,color,plate,dark,accent,pattern,patternColor,secondaryColor,description,source,rarity='legendary')=>Object.freeze({
 ...finish(id,name,rarity,null,color,plate,dark,accent,pattern,patternColor,.28,.66,description,secondaryColor),series:'archive',exclusive:true,source,
});
export const ARCHIVE_SKIN_CATALOG=Object.freeze([
 archive('breach-pathfinder','Пыль звёзд','#283d65','#8ca9d2','#16243c','#c8f7ff',28,'#507eaa','#f2e7c2','Кобальтовый металл, звёздная пыль и координатная сетка.','Победы на 3 разных картах','rare'),
 archive('breach-atlas','Сердце комплекса','#38204f','#b48adc','#231432','#edc8ff',29,'#7d4bb4','#8dffe1','Фиолетовый сплав с переливчатыми узлами и бирюзовой разметкой.','Победы на всех 8 картах'),
 archive('breach-resonance','Двойной резонанс','#244d51','#8bd7c5','#132c38','#fff4ba',30,'#51bf91','#ffc878','Мята и янтарь, пересекающиеся волны двух частот.','Обе ветки экспедиции','epic'),
 archive('breach-extractor','Городской призрак','#2e353f','#b2b9c9','#101923','#b6ecff',31,'#537597','#92e8d8','Стальная эмаль, светящиеся ночные контуры.','3 успешные эвакуации Night City','epic'),
 archive('breach-warden','Печать хранителя','#67332d','#ebba7a','#25191b','#ffe3a3',32,'#c38b4e','#ffebbb','Красная бронза, сегменты печати и золотой кант.','Победа в арене боссов · ≥4 раунда'),
 archive('breach-overload','Перегрузка','#3f285a','#aa76dd','#1c1938','#eaff74',33,'#8352bc','#d5f86b','Фиолетовые панели с прерывистыми импульсами лайма.','10 завершённых раундов Натиска','epic'),
 archive('breach-eternity','Абсолют','#dadace','#fff4d8','#262637','#b6f6ff',34,'#8e98d2','#3b8fba','Светлая эмаль, индиго и сияющие орбиты Абсолюта.','20 завершённых раундов Натиска'),
]);
export const ALL_SKIN_CATALOG = Object.freeze([...SKIN_CATALOG,...CONTRACT_SKIN_CATALOG,...ARCHIVE_SKIN_CATALOG]);
export const ALL_SKIN_BY_ID = Object.freeze(Object.fromEntries(ALL_SKIN_CATALOG.map(skin=>[skin.id,skin])));
