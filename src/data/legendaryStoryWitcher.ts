import type { IntroLine } from './intro.ts'

/**
 * История легендарного сотрудника Геральта («Ведьмак»).
 * Здесь только тексты, задержки и награды — вся логика в state/legendaryStoryStore.ts.
 */

/** ID Геральта в каталоге персонала */
export const WITCHER_STORY_STAFF_ID = 'picker_23'

/** Отряд не выбирается: историю ведёт сам ведьмак */
export const WITCHER_STORY_TEAM_SIZE = 0

/** Через сколько после выхода в смену начинается история — 5 минут */
export const WITCHER_STORY_START_DELAY_MS = 5 * 60 * 1000

/** Задержка между шагами истории — 5 минут */
export const WITCHER_STORY_STEP_DELAY_MS = 5 * 60 * 1000

/** Не используется: отряд не отправляется */
export const WITCHER_STORY_SEARCH_DELAY_MS = 0

/** Не используется: подозрения заменены интерактивной цепочкой */
export const WITCHER_STORY_SUSPICION_DELAY_MS = WITCHER_STORY_STEP_DELAY_MS

/** Не используется: финальная задержка задаётся шагами */
export const WITCHER_STORY_FINALE_DELAY_MS = WITCHER_STORY_STEP_DELAY_MS

/** Через сколько после увольнения приходит новость — 5 минут */
export const WITCHER_STORY_NEWS_DELAY_MS = 5 * 60 * 1000

/** В расширенном сценарии производительность не падает механически */
export const WITCHER_STORY_DEBUFF_FACTOR = 1

/** Длительность падения производительности не используется */
export const WITCHER_STORY_DEBUFF_MS = 0

/** Больничный не используется */
export const WITCHER_STORY_REST_MS = 0

/** Премия ведьмаку за удачное выполнение заказа */
export const WITCHER_STORY_PREMIUM = 2500

/** Полный персонажный комплект Геральта — награда за раскрытие дела */
export const WITCHER_STORY_REWARD_RIGGING: readonly string[] = [
  'helmet_witcher',
  'closes_witcher',
  'ted_witcher',
]

/** Завязка: эпидемия на стикеровке */
export const WITCHER_STORY_CALL_LINES: readonly IntroLine[] = [
  {
    title: 'Эпидемия на стикеровке',
    text: 'На стикеровке почти не осталось здоровых сотрудников. Почти все стикеровщицы одна за другой ушли на больничный.',
  },
  {
    text: 'Разберитесь, пожалуйста, что там происходит. Это уже не похоже на обычную простуду.',
  },
]

/** Подпись финальной кнопки завязки */
export const WITCHER_STORY_CALL_FINISH_LABEL = 'Понятно'

/** Ведьмак: уже встречал подобные случаи эпидемий, пойдёт осматривать стикеровку */
export const WITCHER_STORY_TALK_LINES: readonly IntroLine[] = [
  {
    title: 'Знакомое дело',
    text: 'Я уже встречал подобные случаи эпидемий. Пойду осмотрю стикеровку и, если что-то разузнаю, расскажу об этом.',
  },
]

/** Подпись кнопки после разговора с ведьмаком */
export const WITCHER_STORY_TALK_FINISH_LABEL = 'Хорошо'

/** Ведьмак: не обычная эпидемия, одна сотрудница не заболела, просит премию */
export const WITCHER_STORY_REPORT_LINES: readonly IntroLine[] = [
  {
    title: 'Это не обычная эпидемия',
    text: 'Это не обычная эпидемия. На стикеровке осталась одна сотрудница, которая по странному стечению обстоятельств не заболела. Я присмотрюсь к ней поближе.',
  },
  {
    text: 'А за удачное выполнение ведьмачьего заказа прошу меня премировать.',
  },
]

/** Кнопка «Премировать» */
export const WITCHER_STORY_PAY_LABEL = 'Премировать'

/** Кнопка «Отказаться» */
export const WITCHER_STORY_REFUSE_LABEL = 'Отказаться'

/** И.О.: моровая дама и комплект снаряжения ведьмака в инвентаре */
export const WITCHER_STORY_OUTCOME_PAID_LINES: readonly IntroLine[] = [
  {
    title: 'Моровая дама',
    text: 'Ведьмак выяснил, что не заболевшая стикеровщица оказалась моровой дамой. Она заразила всех стикеровщиц со своей смены. Ведьмак разобрался с ней.',
  },
  {
    text: 'В инвентаре стал доступен комплект снаряжения ведьмака.',
    imageKeys: ['helmet_witcher', 'closes_witcher', 'ted_witcher'],
  },
]

/** Подпись кнопки окна о моровой даме */
export const WITCHER_STORY_OUTCOME_PAID_LABEL = 'Отлично'

/** Ведьмак: явился за наградой */
export const WITCHER_STORY_REWARD_LINES: readonly IntroLine[] = [
  {
    title: 'Награда',
    text: 'Я явился за наградой. Вы обещали премировать меня за удачное выполнение заказа.',
  },
]

/** Подпись кнопки «Выдать 2500» */
export const WITCHER_STORY_REWARD_LABEL = 'Выдать 2500'

/** И.О.: ведьмак разочарован и покинул складскую логистику */
export const WITCHER_STORY_OUTCOME_REFUSED_LINES: readonly IntroLine[] = [
  {
    title: 'Ведьмак ушёл',
    text: 'Ведьмак разочарован в вашем решении и покинул складскую логистику. Кажется, работать с нами он больше не намерен.',
  },
]

/** Подпись кнопки окна об уходе ведьмака */
export const WITCHER_STORY_OUTCOME_REFUSED_LABEL = 'Понятно'

/** Геральта продали посреди истории */
export const WITCHER_STORY_SOLD_LINES: readonly IntroLine[] = [
  {
    title: 'Ведьмак ушёл',
    text: 'Геральт оставил свой пропуск и покинул территорию склада. Наверное, ему больше нечего здесь искать.',
  },
]

/** Подпись финальной кнопки прощания */
export const WITCHER_STORY_SOLD_FINISH_LABEL = 'Понятно'

/** Заголовок новости о моровой даме */
export const WITCHER_STORY_FREE_NEWS_TITLE = 'Моровая дама повержена'

/** Текст новости о моровой даме */
export const WITCHER_STORY_FREE_NEWS_TEXT =
  'Геральт выполнил контракт на моровую даму. Чума на стикеровке остановлена, работники возвращаются к сменам, а ведьмачий комплект теперь хранится на нашем складе.'

/** Заголовок новости об уходе Геральта */
export const WITCHER_STORY_SOLD_NEWS_TITLE = 'Ведьмак покинул склад'

/** Текст новости об уходе Геральта */
export const WITCHER_STORY_SOLD_NEWS_TEXT =
  'Геральт больше не заинтересован в работе на складе. Он оставил свой пропуск и покинул территорию склада.'
