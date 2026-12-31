// Fixed campaign order. A chapter's map and scenario are part of its identity,
// never derived from mutable menu selections or from the daily seed.
const chapter = (id, title, mapId, scenarioId, briefing, lines) => Object.freeze({
  id, title, mapId, scenarioId, briefing,
  dialogue: Object.freeze(Object.fromEntries(Object.entries(lines).map(([phase, [speaker, text]]) =>
    [phase, Object.freeze({ speaker, text })]))),
});
export const CAMPAIGN_CHAPTERS = Object.freeze([
  chapter('signal', '01 // Последний сигнал', 'night-district', 'fragments',
    'Лира обнаружила обрывок сигнала из закрытого мегаполиса. Восстановите узел, соберите архив и выведите найденный ключ.',
    { recon: ['Лира', 'Сектор молчит уже три ночи. Но кто-то всё ещё оставляет нам координаты.'],
      escalation: ['Кай', 'В городе рассыпано три части одного сообщения. Соберём их, пока оно не исчезло.'],
      shift: ['Лира', 'Это не сбой. Кто-то переписывает пространство прямо при нас.'],
      hunt: ['Нокс', 'Архонт не охраняет город. Он удерживает что-то внутри.'],
      final: ['Кай', 'Ключ у нас. Открой обратный канал, Лира.'],
      complete: ['Лира', 'Ключ ведёт к литейной. Там бьётся сердце этой системы.'] }),
  chapter('heartbeat', '02 // Сердце литейной', 'iron-foundry', 'resonator',
    'Ключ открывает доступ к резонатору литейной. Найдите источник пульса, выдержите Сдвиг и заберите вторую часть протокола.',
    { recon: ['Кай', 'Вижу пульс. Он не похож ни на один обычный двигатель.'],
      escalation: ['Лира', 'Удерживай резонатор. Я попробую прочитать его память.'],
      shift: ['Нокс', 'Система меняет частоту. Стены — лишь её оболочка.'],
      hunt: ['Кай', 'Титан проснулся. Похоже, он решил, что мы часть сбоя.'],
      final: ['Лира', 'Запись получена. Держи канал открытым до завершения передачи.'],
      complete: ['Нокс', 'Ищите холодный архив. Там хранится первое решение.'] }),
  chapter('archive', '03 // Замёрзшая память', 'frost-station', 'supply',
    'Холодная станция сохранила память о первом Разломе. Извлеките фрагменты, переживите фазовую перестройку и найдите координаты орбиты.',
    { recon: ['Лира', 'Здесь сохранились целые дни, которые исчезли из всех остальных архивов.'],
      escalation: ['Кай', 'Собираю записи. Одна из них помечена нашим собственным позывным.'],
      shift: ['Нокс', 'Вы уже были здесь. Просто не в этой версии мира.'],
      hunt: ['Лира', 'Криоархонт блокирует последний файл. Без него не найти источник.'],
      final: ['Кай', 'Карта орбиты у меня. Уходим, пока канал держится.'],
      complete: ['Лира', 'Нокс — не человек. Это голос станции, которая просит нас остановить цикл.'] }),
  chapter('horizon', '04 // За горизонтом', 'orbital-rift', 'fragments',
    'На орбите находится ядро цикла. Восстановите маршрут, переживите разреженную массу и передайте Ноксу код завершения.',
    { recon: ['Нокс', 'Я не создавал Разлом. Я повторял последнюю команду, потому что другой не было.'],
      escalation: ['Лира', 'Три фрагмента — новый код. Вместе они завершат цикл.'],
      shift: ['Кай', 'Мир снова меняется. Но на этот раз мы знаем, зачем пришли.'],
      hunt: ['Нокс', 'Левиафан удерживает старый протокол. Освободи канал.'],
      final: ['Лира', 'Код принят. Осталась последняя синхронизация.'],
      complete: ['Нокс', 'Цикл завершён. Спасибо, Кай. Следующий рассвет будет настоящим.'] }),
]);
export function getCampaignChapter(id) {
  return CAMPAIGN_CHAPTERS.find(ch => ch.id === id) ?? null;
}
export function normalizeCampaignProgress(completedIds) {
  const valid = Array.isArray(completedIds) ? new Set(completedIds) : new Set();
  const completed = [];
  for (const chapter of CAMPAIGN_CHAPTERS) {
    if (!valid.has(chapter.id)) break;
    completed.push(chapter.id);
  }
  return completed;
}
export function isCampaignChapterUnlocked(id, completedIds) {
  const index = CAMPAIGN_CHAPTERS.findIndex(ch => ch.id === id);
  return index >= 0 && index <= normalizeCampaignProgress(completedIds).length;
}
export function advanceCampaignProgress(completedIds, id) {
  const completed = normalizeCampaignProgress(completedIds);
  if (isCampaignChapterUnlocked(id, completed) && !completed.includes(id)) completed.push(id);
  return completed;
}
export function getNextCampaignChapter(id) {
  const index = CAMPAIGN_CHAPTERS.findIndex(ch => ch.id === id);
  return index >= 0 ? CAMPAIGN_CHAPTERS[index + 1] ?? null : null;
}
