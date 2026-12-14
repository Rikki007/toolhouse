/**
 * Сюжет легендарного сотрудника: цепочка окон И.О. и выборов игрока.
 * Стадия описывает, что должно произойти дальше, `nextAt` — когда именно.
 * Все переходы идут по времени (Date.now()), поэтому история продолжается
 * с того же шага и после перезапуска игры.
 */
import type { IntroLine } from '../data/intro.ts'

export type LegendaryStoryStage =
  /** Сотрудник ещё отрабатывает смену до старта истории */
  | 'idle'
  /** Пора показать окно И.О. с завязкой */
  | 'call'
  /** Пора показать выбор сотрудников для прочёсывания */
  | 'search'
  /** Отряд ушёл, ждём возвращения */
  | 'searching'
  /** Пора показать окно И.О. о находке в лесу */
  | 'returned'
  /** Пора показать окно И.О. с выбором «самотёк или выговор» */
  | 'suspicion'
  /** Пора показать финальное окно И.О. */
  | 'finale'
  /** Сотрудника уволили посреди истории — пора показать прощание */
  | 'sold'
  /** Ждём, когда в новостях появится сообщение о раскрытой секте */
  | 'soldNews'
  /** История завершена: повторно не запускается */
  | 'finished'

/** Выбор игрока на шаге «что делать с сотрудником» */
export type LegendaryStoryChoice = 'free' | 'reprimand'

/** Состояние истории одного сотрудника */
export interface LegendaryStoryState {
  /** Текущая стадия истории */
  stage: LegendaryStoryStage
  /** Когда стадия должна отработать (Unix-время, мс) */
  nextAt: number
  /** Когда сотрудник впервые попал в рабочую смену (null — ещё не попадал) */
  assignedAt: number | null
  /** Выбор игрока на шаге «самотёк или выговор» */
  choice?: LegendaryStoryChoice
  /** Сотрудник не попал в отряд и напросился в него сам */
  selfJoined?: boolean
}

/** Прогресс историй: staffId → состояние истории */
export type LegendaryStories = Record<string, LegendaryStoryState>

/** Тексты окон И.О. одной истории */
export interface LegendaryStoryLines {
  /** Завязка: что случилось и просьба выделить людей */
  call: readonly IntroLine[]
  /** Подпись финальной кнопки завязки */
  callFinishLabel: string
  /** Заголовок окна выбора отряда */
  searchTitle: string
  /** Описание окна выбора отряда */
  searchSubtitle: string
  /** Подпись кнопки отправки отряда */
  searchConfirmLabel: string
  /** Возвращение отряда и находка */
  returned: readonly IntroLine[]
  /** Реплика «сотрудник напросился сам», если его не выбрали */
  selfJoined: IntroLine
  /** Подпись финальной кнопки окна о находке */
  returnedFinishLabel: string
  /** Подозрения: падение производительности и странное поведение */
  suspicion: readonly IntroLine[]
  /** Кнопка «пустить на самотёк» */
  freeLabel: string
  /** Кнопка «сделать выговор» */
  reprimandLabel: string
  /** Развязка «самотёк» */
  finaleFree: readonly IntroLine[]
  /** Подпись финальной кнопки «самотёк» */
  finaleFreeLabel: string
  /** Развязка «выговор» */
  finaleReprimand: readonly IntroLine[]
  /** Подпись финальной кнопки «выговор» */
  finaleReprimandLabel: string
  /** Сотрудника уволили посреди истории */
  sold: readonly IntroLine[]
  /** Подпись финальной кнопки прощания */
  soldFinishLabel: string
}

/** Новости истории: публикуются в .news-modal-body */
export interface LegendaryStoryNews {
  /** Новость после «самотёка»: награда за закрытое дело */
  freeTitle: string
  freeText: string
  /** Новость после «выговора»: ранение и больничный */
  reprimandTitle: string
  reprimandText: string
  /** Новость после увольнения сотрудника посреди истории */
  soldTitle: string
  soldText: string
}

/**
 * Определение истории легендарного сотрудника: только данные.
 * Логика переходов общая для всех историй (state/legendaryStoryStore.ts),
 * поэтому новая история = новый объект в data/legendaryStories.ts.
 */
export interface LegendaryStoryDef {
  /** ID сотрудника из data/staff.ts */
  staffId: string
  /** Сколько человек просят отправить (если сотрудников меньше — всех) */
  teamSize: number
  /** Через сколько после выхода в смену начинается история */
  startDelayMs: number
  /** Сколько длится выезд отряда */
  searchDelayMs: number
  /** Через сколько после возврата наступают подозрения */
  suspicionDelayMs: number
  /** Через сколько после выбора игрока наступает развязка */
  finaleDelayMs: number
  /** Через сколько после увольнения появляется новость */
  newsDelayMs: number
  /** Во сколько раз падает производительность после находки */
  debuffFactor: number
  /** Сколько длится падение производительности */
  debuffDurationMs: number
  /** Сколько сотрудник отдыхает после ранения */
  restMs: number
  /**
   * Снаряжение-награда за «самотёк».
   * Не задано — выдаётся полный персонажный комплект из data/legendarySets.ts.
   */
  rewardRigging?: readonly string[]
  lines: LegendaryStoryLines
  news: LegendaryStoryNews
}
