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
  /** Пора показать окно улик от сотрудника (история Растина) */
  | 'rustEvidence'
  /** Пора показать окно с подозреваемыми и выбором игрока */
  | 'rustSuspects'
  /** Пора показать реплику сотрудника после выбора подозреваемого */
  | 'rustSuspectAck'
  /** Пора показать окно И.О. о розыске сотрудника */
  | 'rustWanted'
  /** Пора показать окно сотрудника с просьбой о помощи и выбором стороны */
  | 'rustFinalChoice'
  /** Пора показать окно И.О. с итогом расследования */
  | 'rustOutcome'
  /** Рик: встреча с игроком и вопрос о Бостреме */
  | 'rickMeeting'
  /** Рик: объяснение гипотезы симуляции и вопрос «подтвердить или опровергнуть» */
  | 'rickBostrom'
  /** Рик: сомневается, нужно время на сбор данных */
  | 'rickDenyAck'
  /** Рик: голографический принцип и дискретность пространства */
  | 'rickHolo'
  /** Рик: после «успокоить» — нужно время подумать */
  | 'rickCalmHoloAck'
  /** Рик: поведение сотрудников кажется заскриптованным */
  | 'rickPattern'
  /** Рик: догадался, что игрок — наблюдатель, и исчезает */
  | 'rickReveal'
  /** И.О.: Рик пропал, найдена записка */
  | 'rickMissing'
  /** Записка Рика игроку */
  | 'rickNote'
  /** И.О.: Рик успокоился, производительность в норме, награда */
  | 'rickOutcome'
  /** Джордани: разговор с сотрудником после поджога */
  | 'wickTalk'
  /** И.О.: в склад приходили люди в чёрных костюмах, приглашаем Джордани */
  | 'wickInvite'
  /** Джордани: признание и просьба взять собаку на передержку */
  | 'wickConfession'
  /** И.О.: итоги стычки криминальных элементов */
  | 'wickOutcome'
  /** Ведьмак: уже встречал подобные эпидемии, пойдёт осматривать стикеровку */
  | 'witcherTalk'
  /** Ведьмак: это не обычная эпидемия, одна сотрудница не заболела, просит премию */
  | 'witcherReport'
  /** И.О.: моровая дама, комплект снаряжения ведьмака в инвентаре */
  | 'witcherOutcomePaid'
  /** Ведьмак: явился за наградой */
  | 'witcherReward'
  /** И.О.: ведьмак разочарован и покинул складскую логистику */
  | 'witcherOutcomeRefused'
  /** И.О.: синие леденцы возле склада, выбор мер */
  | 'walterCandies'
  /** Уолтер: готов помочь за премию 5000 */
  | 'walterOffer'
  /** И.О.: Уолтер нашёл источник запаха — бараки */
  | 'walterBarracks'
  /** И.О.: полевая лаборатория Уолтера, награда в инвентаре */
  | 'walterLab'
  /** Уолтер: пришёл за наградой */
  | 'walterReward'
  /** И.О.: Уолтер отказался и покинул склад */
  | 'walterOutcomeRefused'
  /** И.О.: персонал впадает в транс, обелиск из коробок и сон оператора */
  | 'isaakStrange'
  /** Айзек: уже видел нечто похожее, просит время разобраться */
  | 'isaakTalk'
  /** И.О.: у Айзека видения, выбор «принять меры или пустить на самотёк» */
  | 'isaakMeasures'
  /** И.О.: обелиск уничтожен, награда в инвентаре */
  | 'isaakOutcomeHelp'
  /** И.О.: Айзек уничтожил обелиск, но попал в психиатрическую больницу */
  | 'isaakOutcomeFree'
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

/** Выбор игрока на шаге «что делать с сотрудником» или на развилке истории */
export type LegendaryStoryChoice =
  | 'free'
  | 'reprimand'
  | 'rust'
  | 'police'
  | 'yes'
  | 'no'
  | 'confirm'
  | 'deny'
  | 'calm'
  | 'truth'
  | 'invite'
  | 'help'
  | 'refuse'
  | 'pay'
  | 'agree'
  | 'act'
  | 'pass'
  | 'talk'
  | 'security'
  | 'authorities'
  | 'all'

/** Состояние истории одного сотрудника */
export interface LegendaryStoryState {
  /** Текущая стадия истории */
  stage: LegendaryStoryStage
  /** Когда стадия должна отработать (Unix-время, мс) */
  nextAt: number
  /** Когда сотрудник впервые попал в рабочую смену (null — ещё не попадал) */
  assignedAt: number | null
  /** Выбор игрока на шаге «самотёк или выговор» или на развилке истории */
  choice?: LegendaryStoryChoice
  /** Сотрудник не попал в отряд и напросился в него сам */
  selfJoined?: boolean
  /** ID подозреваемого, которого выбрал игрок (история Растина) */
  suspect?: string
  /** Сотрудник навсегда покинул склад (история завершена его уходом) */
  banished?: boolean
}

/** Прогресс историй: staffId → состояние истории */
export type LegendaryStories = Record<string, LegendaryStoryState>

/** Вариант ответа игрока на вопрос о подозреваемом */
export interface LegendaryStorySuspectOption {
  /** ID варианта (сохраняется в состоянии истории) */
  id: string
  /** Подпись кнопки */
  label: string
  /** Реплика сотрудника после выбора этого варианта */
  ack: IntroLine
}

/** Тексты окон одной истории */
export interface LegendaryStoryLines {
  /** Завязка: что случилось и просьба выделить людей */
  call: readonly IntroLine[]
  /** Подпись финальной кнопки завязки */
  callFinishLabel: string
  /** Заголовок окна выбора отряда (если отряд выбирается) */
  searchTitle?: string
  /** Описание окна выбора отряда */
  searchSubtitle?: string
  /** Подпись кнопки отправки отряда */
  searchConfirmLabel?: string
  /** Возвращение отряда и находка */
  returned: readonly IntroLine[]
  /** Реплика «сотрудник напросился сам», если его не выбрали */
  selfJoined?: IntroLine
  /** Подпись финальной кнопки окна о находке */
  returnedFinishLabel: string
  /** Улики с места преступления (диалог с сотрудником) */
  evidence?: readonly IntroLine[]
  /** Подпись финальной кнопки окна улик */
  evidenceFinishLabel?: string
  /** Подозреваемые и вопрос игроку */
  suspects?: readonly IntroLine[]
  /** Варианты ответа на вопрос о подозреваемом */
  suspectOptions?: readonly LegendaryStorySuspectOption[]
  /** Подпись кнопки на окне подозреваемых (когда выбор не показан) */
  suspectsFinishLabel?: string
  /** Подпись кнопки после реплики сотрудника о выбранном подозреваемом */
  suspectAckFinishLabel?: string
  /** Окно И.О.: сотрудник под подозрением правоохранителей */
  wanted?: readonly IntroLine[]
  /** Подпись финальной кнопки окна о розыске */
  wantedFinishLabel?: string
  /** Окно сотрудника: просьба о помощи и выбор стороны */
  finalChoice?: readonly IntroLine[]
  /** Подпись кнопки «помочь сотруднику» */
  helpStaffLabel?: string
  /** Подпись кнопки «помочь правоохранителям» */
  helpPoliceLabel?: string
  /** Развязка: игрок помог сотруднику */
  outcomeStaff?: readonly IntroLine[]
  /** Подпись финальной кнопки развязки «помочь сотруднику» */
  outcomeStaffLabel?: string
  /** Развязка: игрок помог правоохранителям */
  outcomePolice?: readonly IntroLine[]
  /** Подпись финальной кнопки развязки «помочь правоохранителям» */
  outcomePoliceLabel?: string
  /** Подозрения: падение производительности и странное поведение */
  suspicion?: readonly IntroLine[]
  /** Кнопка «пустить на самотёк» */
  freeLabel?: string
  /** Кнопка «сделать выговор» */
  reprimandLabel?: string
  /** Развязка «самотёк» */
  finaleFree?: readonly IntroLine[]
  /** Подпись финальной кнопки «самотёк» */
  finaleFreeLabel?: string
  /** Развязка «выговор» */
  finaleReprimand?: readonly IntroLine[]
  /** Подпись финальной кнопки «выговор» */
  finaleReprimandLabel?: string
  /** Сотрудника уволили посреди истории */
  sold: readonly IntroLine[]
  /** Подпись финальной кнопки прощания */
  soldFinishLabel: string
  /** Рик: встреча с игроком, вопрос о Бостреме */
  rickMeeting?: readonly IntroLine[]
  /** Рик: кнопка «Да» */
  rickMeetingYesLabel?: string
  /** Рик: кнопка «Нет» */
  rickMeetingNoLabel?: string
  /** Рик: объяснение гипотезы симуляции, если игрок знает Бострома */
  rickBostromYes?: readonly IntroLine[]
  /** Рик: объяснение гипотезы симуляции, если игрок не знает Бострома */
  rickBostromNo?: readonly IntroLine[]
  /** Рик: кнопка «Подтвердить» */
  rickConfirmLabel?: string
  /** Рик: кнопка «Опровергнуть» */
  rickDenyLabel?: string
  /** Рик: сомневается, нужно время на сбор данных */
  rickDenyAck?: readonly IntroLine[]
  /** Подпись кнопки после реплики «нужно время на сбор данных» */
  rickDenyAckFinishLabel?: string
  /** Рик: голографический принцип и дискретность пространства */
  rickHolo?: readonly IntroLine[]
  /** Рик: кнопка «Успокоить» */
  rickCalmLabel?: string
  /** Рик: кнопка «Сказать правду» */
  rickTruthLabel?: string
  /** Рик: после «успокоить» — нужно время подумать */
  rickCalmHoloAck?: readonly IntroLine[]
  /** Подпись кнопки после реплики «нужно время подумать» */
  rickCalmHoloAckFinishLabel?: string
  /** Рик: поведение сотрудников кажется заскриптованным */
  rickPattern?: readonly IntroLine[]
  /** Рик: догадался, что игрок — наблюдатель, и исчезает */
  rickReveal?: readonly IntroLine[]
  /** Подпись кнопки окна, после которого Рик исчезает */
  rickRevealFinishLabel?: string
  /** И.О.: Рик пропал, найдена записка */
  rickMissing?: readonly IntroLine[]
  /** Подпись кнопки окна о пропаже */
  rickMissingFinishLabel?: string
  /** Записка Рика игроку */
  rickNote?: readonly IntroLine[]
  /** Подпись кнопки записки */
  rickNoteFinishLabel?: string
  /** И.О.: Рик успокоился, производительность в норме, награда */
  rickOutcome?: readonly IntroLine[]
  /** Подпись кнопки окна с наградой */
  rickOutcomeFinishLabel?: string
  /** Джордани: поджог и тёмное прошлое */
  wickTalk?: readonly IntroLine[]
  /** Подпись кнопки после разговора о тёмном прошлом */
  wickTalkFinishLabel?: string
  /** И.О.: люди в чёрных костюмах, приглашаем Джордани на беседу */
  wickInvite?: readonly IntroLine[]
  /** И.О.: кнопка «Пригласить» */
  wickInviteLabel?: string
  /** Джордани: признание и просьба взять собаку на передержку */
  wickConfession?: readonly IntroLine[]
  /** Джордани: кнопка «Помочь» */
  wickHelpLabel?: string
  /** Джордани: кнопка «Отказаться» */
  wickRefuseLabel?: string
  /** И.О.: итоги — картель уничтожен, Джордани вернулся */
  wickOutcomeGood?: readonly IntroLine[]
  /** И.О.: итоги — Джордани не вышел на работу и не выходит на связь */
  wickOutcomeBad?: readonly IntroLine[]
  /** Подпись кнопки окна с итогами */
  wickOutcomeLabel?: string
  /** Ведьмак: встречал подобные эпидемии, пойдёт осматривать стикеровку */
  witcherTalk?: readonly IntroLine[]
  /** Подпись кнопки после разговора с ведьмаком */
  witcherTalkFinishLabel?: string
  /** Ведьмак: не обычная эпидемия, одна сотрудница не заболела, просит премию */
  witcherReport?: readonly IntroLine[]
  /** Ведьмак: кнопка «Премировать» */
  witcherPayLabel?: string
  /** Ведьмак: кнопка «Отказаться» */
  witcherRefuseLabel?: string
  /** И.О.: моровая дама, комплект снаряжения ведьмака в инвентаре */
  witcherOutcomePaid?: readonly IntroLine[]
  /** Подпись кнопки окна о моровой даме */
  witcherOutcomePaidLabel?: string
  /** Ведьмак: явился за наградой */
  witcherReward?: readonly IntroLine[]
  /** Ведьмак: подпись кнопки «Выдать 2500» */
  witcherRewardLabel?: string
  /** И.О.: ведьмак разочарован и покинул складскую логистику */
  witcherOutcomeRefused?: readonly IntroLine[]
  /** Подпись кнопки окна об уходе ведьмака */
  witcherOutcomeRefusedLabel?: string
  /** И.О.: синие леденцы возле склада и варианты мер */
  walterCandies?: readonly IntroLine[]
  /** Кнопка «Провести беседу с персоналом» */
  walterTalkLabel?: string
  /** Кнопка «Усилить охрану склада» */
  walterSecurityLabel?: string
  /** Кнопка «Обратиться к местным властям» */
  walterAuthoritiesLabel?: string
  /** Кнопка «Ввести все меры сразу» */
  walterAllLabel?: string
  /** Уолтер: готов помочь за премию 5000 */
  walterOffer?: readonly IntroLine[]
  /** Кнопка «Согласиться» */
  walterAgreeLabel?: string
  /** Кнопка «Отказаться» (история Уолтера) */
  walterRefuseLabel?: string
  /** И.О.: источник запаха — бараки, Уолтер сходил к жителям */
  walterBarracks?: readonly IntroLine[]
  /** Подпись кнопки окна о бараках */
  walterBarracksFinishLabel?: string
  /** И.О.: полевая лаборатория Уолтера, награда в инвентаре */
  walterLab?: readonly IntroLine[]
  /** Подпись кнопки окна о лаборатории */
  walterLabFinishLabel?: string
  /** Уолтер: пришёл за наградой */
  walterReward?: readonly IntroLine[]
  /** Подпись кнопки «Вознаградить 5000» */
  walterRewardLabel?: string
  /** И.О.: Уолтер отказался и покинул склад */
  walterOutcomeRefused?: readonly IntroLine[]
  /** Подпись кнопки окна об уходе Уолтера */
  walterOutcomeRefusedLabel?: string
  /** И.О.: транс, обелиск из коробок и сон оператора */
  isaakStrange?: readonly IntroLine[]
  /** Подпись кнопки окна о странном поведении */
  isaakStrangeFinishLabel?: string
  /** Айзек: уже видел нечто похожее, просит время */
  isaakTalk?: readonly IntroLine[]
  /** Подпись кнопки после разговора с Айзеком */
  isaakTalkFinishLabel?: string
  /** И.О.: у Айзека видения, выбор мер */
  isaakMeasures?: readonly IntroLine[]
  /** Кнопка «Принять меры» */
  isaakActLabel?: string
  /** Кнопка «Пустить на самотёк» */
  isaakPassLabel?: string
  /** И.О.: обелиск уничтожен, награда в инвентаре */
  isaakOutcomeHelp?: readonly IntroLine[]
  /** Подпись кнопки окна о победе над юнитологами */
  isaakOutcomeHelpLabel?: string
  /** И.О.: Айзек в психиатрической больнице */
  isaakOutcomeFree?: readonly IntroLine[]
  /** Подпись кнопки окна об отправке Айзека на лечение */
  isaakOutcomeFreeLabel?: string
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
  /** Расширенный сценарий с интерактивной цепочкой (по умолчанию — старый) */
  flow?: 'rust' | 'rick' | 'wick' | 'witcher' | 'walter' | 'isaak'
  /** Сколько человек просят отправить (если сотрудников меньше — всех) */
  teamSize: number
  /** Через сколько после выхода в смену начинается история */
  startDelayMs: number
  /** Сколько длится выезд отряда */
  searchDelayMs: number
  /** Задержка между шагами расширенного сценария (если не задана — как у подозрений) */
  stepDelayMs?: number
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
