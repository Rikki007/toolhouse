import type { AppState } from './state.ts'
import type { LegendaryStoryDef, LegendaryStoryState } from '../types/index.ts'
import { getState, updateState, addNewsItem } from './state.ts'
import { updateStateWithIncome, removeStaffFromShift, getShiftPersonnel } from './shiftsStore.ts'
import { getAllStaffIds, getStaffCategory } from './inventoryStore.ts'
import { getLegendarySetByStaffId } from '../utils/legendarySets.ts'
import { pruneStaffDebuffs } from '../utils/staffDebuffs.ts'
import { LEGENDARY_STORIES } from '../data/legendaryStories.ts'
import { WITCHER_STORY_PREMIUM } from '../data/legendaryStoryWitcher.ts'
import { WALTER_STORY_PREMIUM } from '../data/legendaryStoryWalter.ts'
import { pushSave } from '../utils/cloudSync.ts'

/** Смена в любом формате персонала (объект ShiftStaff или старый ID строкой) */
function shiftMemberId(member: unknown): string {
  if (typeof member === 'string') return member
  if (member && typeof member === 'object' && 'id' in member) return String((member as { id: string }).id)
  return ''
}

/** Стоит ли сотрудник хотя бы в одной смене */
function isStaffInAnyShift(staffId: string): boolean {
  const state = getState()
  for (const key of ['first', 'second', 'third', 'fourth'] as const) {
    const personnel = state.shifts[key].personnel
    if (personnel.reachTruckDrivers.some((member) => shiftMemberId(member) === staffId)) return true
    if (personnel.pickers.some((member) => shiftMemberId(member) === staffId)) return true
  }
  return false
}

/** Владеет ли игрок сотрудником (инвентарь или смены) */
function isStaffOwned(staffId: string): boolean {
  return getAllStaffIds().includes(staffId)
}

/** Текущее состояние истории сотрудника (null — история ещё не начиналась) */
export function getStoryState(staffId: string): LegendaryStoryState | null {
  return getState().legendaryStories[staffId] ?? null
}

/** Определение истории по ID сотрудника */
function getStoryDef(staffId: string): LegendaryStoryDef | null {
  return LEGENDARY_STORIES.find((item) => item.staffId === staffId) ?? null
}

/** Задержка между шагами расширенного сценария */
function getStepDelay(def: LegendaryStoryDef): number {
  return def.stepDelayMs ?? def.suspicionDelayMs
}

/** Записывает состояние истории, не задевая истории других сотрудников */
function writeStoryState(staffId: string, story: LegendaryStoryState): void {
  const state = getState()
  updateState({
    legendaryStories: { ...state.legendaryStories, [staffId]: story },
  })
}

/** Удаляет состояние истории (сотрудник ушёл до начала сюжета) */
function removeStoryState(staffId: string): void {
  const state = getState()
  if (!(staffId in state.legendaryStories)) return
  const next = { ...state.legendaryStories }
  delete next[staffId]
  updateState({ legendaryStories: next })
}

/**
 * История, которая идёт прямо сейчас: уже началась и ещё не завершена.
 * Пока такая есть, остальные истории ждут в очереди — иначе окна И.О.
 * разных сотрудников накладывались бы друг на друга.
 * Если начатых историй несколько (старый сейв), активной считается та,
 * чей сотрудник раньше всех вышел в смену, — остальные ждут своей очереди.
 */
export function getActiveStoryDef(): LegendaryStoryDef | null {
  let best: { def: LegendaryStoryDef; startedAt: number } | null = null

  for (const def of LEGENDARY_STORIES) {
    const story = getStoryState(def.staffId)
    if (!story) continue
    if (story.stage === 'idle' || story.stage === 'finished') continue
    const startedAt = story.assignedAt ?? Number.MAX_SAFE_INTEGER
    if (!best || startedAt < best.startedAt) {
      best = { def, startedAt }
    }
  }

  return best?.def ?? null
}

/**
 * Готовит истории, которые ещё не начались: запоминает момент выхода
 * сотрудника в смену и забывает прогресс тех, кого продали до старта
 * (иначе такая история навсегда занимала бы очередь).
 */
function prepareIdleStories(): void {
  for (const def of LEGENDARY_STORIES) {
    const story = getStoryState(def.staffId)
    if (story && story.stage !== 'idle') continue

    // Продали до начала истории — прогресс не нужен
    if (!isStaffOwned(def.staffId)) {
      if (story) removeStoryState(def.staffId)
      continue
    }

    if (!story) {
      // Отсчёт старта идёт только с момента выхода сотрудника в рабочую смену
      if (!isStaffInAnyShift(def.staffId)) continue
      writeStoryState(def.staffId, { stage: 'idle', nextAt: 0, assignedAt: Date.now() })
      continue
    }

    if (story.assignedAt === null) {
      // Отсчёт старта идёт только с момента выхода сотрудника в рабочую смену
      if (!isStaffInAnyShift(def.staffId)) continue
      writeStoryState(def.staffId, { ...story, assignedAt: Date.now() })
    }
  }
}

/** Следующая история в очереди: чей сотрудник раньше всех вышел в смену */
function pickNextIdleStory(): LegendaryStoryDef | null {
  let best: { def: LegendaryStoryDef; assignedAt: number } | null = null

  for (const def of LEGENDARY_STORIES) {
    const story = getStoryState(def.staffId)
    if (!story || story.stage !== 'idle') continue
    if (story.assignedAt === null) continue
    if (!best || story.assignedAt < best.assignedAt) {
      best = { def, assignedAt: story.assignedAt }
    }
  }

  return best?.def ?? null
}

/**
 * Двигает сюжеты легендарных сотрудников по времени.
 * Истории идут строго по одной: пока текущая не дошла до стадии «завершена»,
 * следующая остаётся в очереди и не начинается.
 * Вызывается наблюдателем раз в секунду — все переходы идемпотентны.
 */
export function syncLegendaryStories(): void {
  prepareIdleStories()
  handleDismissedStaff()

  const active = getActiveStoryDef()
  if (active) {
    advanceStory(active)
    return
  }

  const next = pickNextIdleStory()
  if (next) advanceStory(next)
}

/**
 * Ловит увольнение сотрудника посреди истории, даже если его история
 * сейчас не активна (в очереди). Стадия переводится в «прощание»,
 * чтобы затем показать новость об уходе.
 */
function handleDismissedStaff(): void {
  for (const def of LEGENDARY_STORIES) {
    const story = getStoryState(def.staffId)
    if (!story) continue
    if (
      story.stage === 'idle' ||
      story.stage === 'finished' ||
      story.stage === 'sold' ||
      story.stage === 'soldNews'
    ) {
      continue
    }
    if (story.banished) continue
    if (isStaffOwned(def.staffId)) continue
    // Уволен посреди истории — история завершится уходом, и сотрудник
    // больше не должен выпадать из лутбоксов и наград за уровень
    writeStoryState(def.staffId, { ...story, stage: 'sold', nextAt: 0, banished: true })
  }
}

/**
 * Двигает одну историю: запускает её после первого выхода сотрудника в смену,
 * переводит «отряд в отъезде» в «отряд вернулся», публикует отложенную новость
 * и ловит увольнение сотрудника посреди истории.
 */
function advanceStory(def: LegendaryStoryDef): void {
  const { staffId } = def
  const story = getStoryState(staffId)
  if (!story || story.stage === 'finished') return

  // Уволили посреди истории: показываем прощание и откладываем новость.
  // Сотрудник, навсегда покинувший склад по сюжету, — не «уволен»: его
  // история продолжается (пропажа, записка и т.п.).
  if (!isStaffOwned(staffId) && !story.banished) {
    if (story.stage !== 'sold' && story.stage !== 'soldNews') {
      // Уволен посреди истории — история завершится уходом, и сотрудник
      // больше не должен выпадать из лутбоксов и наград за уровень
      writeStoryState(staffId, { ...story, stage: 'sold', nextAt: 0, banished: true })
      return
    }
    // Ждём показа окна прощания
    if (story.stage === 'sold') return
    // soldNews — не выходим, ниже должна опубликоваться новость об уходе
  }

  if (story.stage === 'idle') {
    if (story.assignedAt === null) return
    if (Date.now() - story.assignedAt >= def.startDelayMs) {
      writeStoryState(staffId, { ...story, stage: 'call', nextAt: 0 })
    }
    return
  }

  if (story.stage === 'searching' && Date.now() >= story.nextAt) {
    writeStoryState(staffId, { ...story, stage: 'returned', nextAt: 0 })
    return
  }

  if (story.stage === 'soldNews' && Date.now() >= story.nextAt) {
    addNewsItem({
      kind: 'legendary',
      title: def.news.soldTitle,
      description: def.news.soldText,
      amount: 0,
      avatar: staffId,
    })
    writeStoryState(staffId, { ...story, stage: 'finished', nextAt: 0 })
  }
}

/** Пора ли показывать следующее окно истории (или окно выбора отряда) */
export function isStoryDue(staffId: string): boolean {
  const story = getStoryState(staffId)
  if (!story) return false
  // Стадии без окна: ждём смены, ждём новость, история завершена
  if (story.stage === 'idle' || story.stage === 'searching' || story.stage === 'soldNews' || story.stage === 'finished') {
    return false
  }
  return Date.now() >= story.nextAt
}

/**
 * Окно-завязка показано: переходим к выбору отряда.
 * Если отряд не выбирается (teamSize = 0), И.О. сама выделяет персонал —
 * сразу запускаем прочёсывание с таймером.
 */
export function completeStoryCall(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'call') return
  const def = getStoryDef(staffId)
  if (!def) return

  if (def.flow === 'rick') {
    // И.О. назначила встречу с Риком — она начинается сразу после завязки
    writeStoryState(staffId, { ...story, stage: 'rickMeeting', nextAt: 0 })
    return
  }

  if (def.flow === 'wick') {
    // И.О. уже пригласила сотрудника на беседу — она начинается сразу после завязки
    writeStoryState(staffId, { ...story, stage: 'wickTalk', nextAt: 0 })
    return
  }

  if (def.flow === 'witcher') {
    // Ведьмак сам возьмётся осмотреть стикеровку — его окно откроется через 5 минут
    writeStoryState(staffId, {
      ...story,
      stage: 'witcherTalk',
      nextAt: Date.now() + getStepDelay(def),
    })
    return
  }

  if (def.flow === 'walter') {
    // Через 5 минут И.О. расскажет о синих леденцах и предложит меры
    writeStoryState(staffId, {
      ...story,
      stage: 'walterCandies',
      nextAt: Date.now() + getStepDelay(def),
    })
    return
  }

  if (def.flow === 'isaak') {
    // Через 5 минут И.О. расскажет о странном поведении персонала
    writeStoryState(staffId, {
      ...story,
      stage: 'isaakStrange',
      nextAt: Date.now() + getStepDelay(def),
    })
    return
  }

  if (def.teamSize > 0) {
    writeStoryState(staffId, { ...story, stage: 'search', nextAt: 0 })
    return
  }

  writeStoryState(staffId, {
    ...story,
    stage: 'searching',
    nextAt: Date.now() + def.searchDelayMs,
  })
}

/**
 * Игрок отправил отряд.
 * @param selectedIds — кого выбрал игрок; если сотрудника там нет, он напросился сам
 */
export function sendStoryTeam(staffId: string, selectedIds: readonly string[]): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'search') return

  const def = LEGENDARY_STORIES.find((item) => item.staffId === staffId)
  const delay = def?.searchDelayMs ?? 0

  writeStoryState(staffId, {
    ...story,
    stage: 'searching',
    nextAt: Date.now() + delay,
    selfJoined: !selectedIds.includes(staffId),
  })
}

/**
 * Окно о возвращении персонала показано.
 * Для расширенного сценария (улики от сотрудника) запускает следующую встречу,
 * для старых историй — падение производительности и подозрения.
 */
export function completeReturnedStep(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'returned') return
  const def = getStoryDef(staffId)
  if (!def) return

  if (def.flow === 'rust') {
    writeStoryState(staffId, {
      ...story,
      stage: 'rustEvidence',
      nextAt: Date.now() + getStepDelay(def),
    })
    return
  }

  applyStoryPerformanceDrop(staffId)
}

/**
 * Окно о результатах выезда показано: производительность сотрудника падает,
 * а через некоторое время И.О. позовёт игрока решать его судьбу.
 */
export function applyStoryPerformanceDrop(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'returned') return

  const def = getStoryDef(staffId)
  if (!def) return

  const state = getState()
  updateStateWithIncome({
    staffDebuffs: {
      ...state.staffDebuffs,
      [staffId]: {
        factor: def.debuffFactor,
        until: Date.now() + def.debuffDurationMs,
      },
    },
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'suspicion',
    nextAt: Date.now() + def.suspicionDelayMs,
  })
}

/** Улики показаны: через некоторое время Раст позовёт игрока с новыми новостями */
export function completeRustEvidence(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustEvidence') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rustSuspects',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок выбрал подозреваемого: Раст ответит и начнёт слежку */
export function chooseRustSuspect(staffId: string, suspect: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustSuspects') return

  writeStoryState(staffId, {
    ...story,
    stage: 'rustSuspectAck',
    nextAt: 0,
    suspect,
  })
}

/** Раст ответил на выбор подозреваемого: ждём новостей от И.О. */
export function completeRustSuspectAck(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustSuspectAck') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rustWanted',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Окно о розыске показано: через некоторое время Раст выйдет на связь */
export function completeRustWanted(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustWanted') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rustFinalChoice',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок выбрал сторону: через некоторое время И.О. расскажет об итогах */
export function chooseRustSide(staffId: string, choice: 'rust' | 'police'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustFinalChoice') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rustOutcome',
    nextAt: Date.now() + getStepDelay(def),
    choice,
  })
}

/**
 * Итоговое окно расследования показано.
 * Помощь Расту — награда комплектом снаряжения, он остаётся на складе.
 * Помощь правоохранителям — Раст уходит навсегда и больше не выпадает из лутбоксов.
 */
export function completeRustOutcome(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rustOutcome') return
  const def = getStoryDef(staffId)
  if (!def) return

  const helpedStaff = story.choice !== 'police'

  // Сначала помечаем историю завершённой: удаление сотрудника не должно
  // запустить сценарий «уволили посреди истории».
  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    banished: !helpedStaff,
  })

  if (helpedStaff) {
    const set = getLegendarySetByStaffId(staffId)
    const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
    const inventory = getState().inventory
    updateStateWithIncome({
      inventory: {
        ...inventory,
        rigging: [...inventory.rigging, ...reward],
      },
      staffDebuffs: withoutStaffDebuff(getState().staffDebuffs, staffId),
    })
    addNewsItem({
      kind: 'legendary',
      title: def.news.freeTitle,
      description: def.news.freeText,
      amount: 0,
      avatar: staffId,
    })
  } else {
    banishStaff(staffId)
    addNewsItem({
      kind: 'legendary',
      title: def.news.reprimandTitle,
      description: def.news.reprimandText,
      amount: 0,
      avatar: staffId,
    })
  }
}

/** Удаляет сотрудника со склада навсегда: из смен, инвентаря и прокачки */
function banishStaff(staffId: string): void {
  removeStaffEverywhere(staffId)

  const state = getState()
  const staffCat = getStaffCategory(staffId)
  if (!staffCat) return

  const { [staffId]: _removedUpgrade, ...restUpgrades } = state.staffUpgrades
  const restUntil = { ...state.staffRestUntil }
  delete restUntil[staffId]

  updateStateWithIncome({
    inventory: {
      ...state.inventory,
      staff: {
        ...state.inventory.staff,
        [staffCat]: state.inventory.staff[staffCat].filter((id) => id !== staffId),
      },
    },
    staffUpgrades: restUpgrades,
    staffDebuffs: withoutStaffDebuff(state.staffDebuffs, staffId),
    staffRestUntil: restUntil,
  })
}

/** Сотрудник навсегда покинул склад (история завершилась его уходом) */
export function isStaffBanished(staffId: string): boolean {
  return getState().legendaryStories[staffId]?.banished === true
}

/** Все сотрудники, которые навсегда покинули склад — не выпадают из лутбоксов */
export function getBanishedStaffIds(): string[] {
  return Object.entries(getState().legendaryStories)
    .filter(([, story]) => story.banished === true)
    .map(([staffId]) => staffId)
}

/** Рик спросил про Бострома: сохраняем ответ и показываем объяснение */
export function chooseRickBostromKnown(staffId: string, known: 'yes' | 'no'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickMeeting') return

  writeStoryState(staffId, {
    ...story,
    stage: 'rickBostrom',
    nextAt: 0,
    choice: known,
  })
}

/** Игрок подтвердил или опроверг догадки Рика о симуляции */
export function chooseRickSimulation(staffId: string, choice: 'confirm' | 'deny'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickBostrom') return

  writeStoryState(staffId, {
    ...story,
    stage: choice === 'confirm' ? 'rickReveal' : 'rickDenyAck',
    nextAt: 0,
    choice,
  })
}

/** Рик сказал, что ему нужно время на сбор данных: ждём следующий шаг */
export function completeRickDenyAck(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickDenyAck') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rickHolo',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок успокоил Рика или сказал правду после голографического принципа */
export function chooseRickHolo(staffId: string, choice: 'calm' | 'truth'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickHolo') return

  writeStoryState(staffId, {
    ...story,
    stage: choice === 'truth' ? 'rickReveal' : 'rickCalmHoloAck',
    nextAt: 0,
    choice,
  })
}

/** Рик попросил время подумать: ждём следующий шаг */
export function completeRickCalmHoloAck(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickCalmHoloAck') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rickPattern',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок успокоил Рика или сказал правду, когда тот заметил заскриптованность */
export function chooseRickPattern(staffId: string, choice: 'calm' | 'truth'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickPattern') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: choice === 'truth' ? 'rickReveal' : 'rickOutcome',
    nextAt: choice === 'truth' ? 0 : Date.now() + getStepDelay(def),
    choice,
  })
}

/**
 * Рик понял, что игрок — наблюдатель, и исчезает со склада.
 * Через некоторое время И.О. сообщит о пропаже и передаст записку.
 */
export function completeRickReveal(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickReveal') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'rickMissing',
    nextAt: Date.now() + getStepDelay(def),
    choice: 'truth',
    banished: true,
  })
  banishStaff(staffId)
  addNewsItem({
    kind: 'legendary',
    title: def.news.reprimandTitle,
    description: def.news.reprimandText,
    amount: 0,
    avatar: staffId,
  })
}

/** Окно о пропаже Рика показано: И.О. передаёт записку */
export function completeRickMissing(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickMissing') return

  writeStoryState(staffId, {
    ...story,
    stage: 'rickNote',
    nextAt: 0,
  })
}

/** Записка прочитана: история завершена, Рик больше не вернётся */
export function completeRickNote(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickNote') return

  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'truth',
    banished: true,
  })
}

/** Спокойный финал: Рик остаётся, награда — полный комплект его снаряжения */
export function completeRickOutcome(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'rickOutcome') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'calm',
  })

  const set = getLegendarySetByStaffId(staffId)
  const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
  const inventory = getState().inventory
  updateStateWithIncome({
    inventory: {
      ...inventory,
      rigging: [...inventory.rigging, ...reward],
    },
    staffDebuffs: withoutStaffDebuff(getState().staffDebuffs, staffId),
  })
  addNewsItem({
    kind: 'legendary',
    title: def.news.freeTitle,
    description: def.news.freeText,
    amount: 0,
    avatar: staffId,
  })
}

/** Джордани рассказал о тёмном прошлом: через некоторое время И.О. позовёт игрока */
export function completeWickTalk(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'wickTalk') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'wickInvite',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** И.О. спросила про приглашение: через некоторое время Джордани придёт с признанием */
export function completeWickInvite(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'wickInvite') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'wickConfession',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок решил помочь Джордани или отказаться */
export function chooseWickHelp(staffId: string, choice: 'help' | 'refuse'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'wickConfession') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'wickOutcome',
    nextAt: Date.now() + getStepDelay(def),
    choice,
  })
}

/**
 * Итоговое окно показано.
 * Помощь — награда комплектом снаряжения, Джордани остаётся на складе.
 * Отказ — Джордани навсегда исчезает со склада и не выпадает из лутбоксов.
 */
export function completeWickOutcome(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'wickOutcome') return
  const def = getStoryDef(staffId)
  if (!def) return

  const helped = story.choice === 'help'

  // Сначала помечаем историю завершённой: удаление сотрудника не должно
  // запустить сценарий «уволили посреди истории».
  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    banished: !helped,
  })

  if (helped) {
    const set = getLegendarySetByStaffId(staffId)
    const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
    const inventory = getState().inventory
    updateStateWithIncome({
      inventory: {
        ...inventory,
        rigging: [...inventory.rigging, ...reward],
      },
      staffDebuffs: withoutStaffDebuff(getState().staffDebuffs, staffId),
    })
    addNewsItem({
      kind: 'legendary',
      title: def.news.freeTitle,
      description: def.news.freeText,
      amount: 0,
      avatar: staffId,
    })
  } else {
    banishStaff(staffId)
    addNewsItem({
      kind: 'legendary',
      title: def.news.reprimandTitle,
      description: def.news.reprimandText,
      amount: 0,
      avatar: staffId,
    })
  }
}

/** Ведьмак рассказал, что пойдёт осматривать стикеровку: ждём его отчёт */
export function completeWitcherTalk(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'witcherTalk') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'witcherReport',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок решил премировать ведьмака или отказать ему */
export function chooseWitcherPremium(staffId: string, choice: 'pay' | 'refuse'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'witcherReport') return
  const def = getStoryDef(staffId)
  if (!def) return

  if (choice === 'pay') {
    writeStoryState(staffId, {
      ...story,
      stage: 'witcherOutcomePaid',
      nextAt: Date.now() + getStepDelay(def),
      choice,
    })
    return
  }

  // Отказ: И.О. сразу сообщает, что ведьмак покинул склад
  writeStoryState(staffId, {
    ...story,
    stage: 'witcherOutcomeRefused',
    nextAt: 0,
    choice,
  })
}

/**
 * И.О. рассказала о моровой даме: комплект снаряжения переезжает в инвентарь,
 * через 5 минут ведьмак явится за наградой.
 */
export function completeWitcherOutcomePaid(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'witcherOutcomePaid') return
  const def = getStoryDef(staffId)
  if (!def) return

  const set = getLegendarySetByStaffId(staffId)
  const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
  const inventory = getState().inventory
  updateStateWithIncome({
    inventory: {
      ...inventory,
      rigging: [...inventory.rigging, ...reward],
    },
  })
  addNewsItem({
    kind: 'legendary',
    title: def.news.freeTitle,
    description: def.news.freeText,
    amount: 0,
    avatar: staffId,
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'witcherReward',
    nextAt: Date.now() + getStepDelay(def),
    choice: 'pay',
  })
}

/** Ведьмак явился за наградой: выдаём премию и завершаем историю */
export function completeWitcherReward(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'witcherReward') return

  const state = getState()
  updateStateWithIncome({
    money: Math.max(0, state.money - WITCHER_STORY_PREMIUM),
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'pay',
  })
}

/**
 * Игрок отказался премировать: ведьмак навсегда покидает склад
 * и больше не выпадает из лутбоксов и наград за уровень.
 */
export function completeWitcherOutcomeRefused(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'witcherOutcomeRefused') return

  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'refuse',
    banished: true,
  })
  banishStaff(staffId)
}

/** Игрок выбрал меру против синих леденцов: через 5 минут придёт Уолтер */
export function chooseWalterMeasures(
  staffId: string,
  choice: 'talk' | 'security' | 'authorities' | 'all',
): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterCandies') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'walterOffer',
    nextAt: Date.now() + getStepDelay(def),
    choice,
  })
}

/** Игрок согласился на предложение Уолтера или отказался */
export function chooseWalterOffer(staffId: string, choice: 'agree' | 'refuse'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterOffer') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: choice === 'agree' ? 'walterBarracks' : 'walterOutcomeRefused',
    nextAt: Date.now() + getStepDelay(def),
    choice,
  })
}

/** И.О. рассказала об источнике запаха: через 5 минут — полевая лаборатория */
export function completeWalterBarracks(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterBarracks') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'walterLab',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/**
 * И.О. рассказала о полевой лаборатории: награда-комплект переезжает
 * в инвентарь, через 5 минут Уолтер явится за премией.
 */
export function completeWalterLab(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterLab') return
  const def = getStoryDef(staffId)
  if (!def) return

  const set = getLegendarySetByStaffId(staffId)
  const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
  const inventory = getState().inventory
  updateStateWithIncome({
    inventory: {
      ...inventory,
      rigging: [...inventory.rigging, ...reward],
    },
  })
  addNewsItem({
    kind: 'legendary',
    title: def.news.freeTitle,
    description: def.news.freeText,
    amount: 0,
    avatar: staffId,
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'walterReward',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Уолтер пришёл за наградой: выдаём премию 5000 и завершаем историю */
export function completeWalterReward(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterReward') return

  const state = getState()
  updateStateWithIncome({
    money: Math.max(0, state.money - WALTER_STORY_PREMIUM),
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'agree',
  })
}

/**
 * Игрок отказался платить: Уолтер навсегда покидает склад
 * и больше не выпадает из лутбоксов и наград за уровень.
 */
export function completeWalterOutcomeRefused(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'walterOutcomeRefused') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'refuse',
    banished: true,
  })
  banishStaff(staffId)
  addNewsItem({
    kind: 'legendary',
    title: def.news.reprimandTitle,
    description: def.news.reprimandText,
    amount: 0,
    avatar: staffId,
  })
}

/** И.О. рассказала о странном поведении: через 5 минут придёт Айзек */
export function completeIsaakStrange(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'isaakStrange') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'isaakTalk',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Айзек просит время разобраться: через 5 минут И.О. сообщит о его видениях */
export function completeIsaakTalk(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'isaakTalk') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'isaakMeasures',
    nextAt: Date.now() + getStepDelay(def),
  })
}

/** Игрок выбрал меры против юнитологов: принять меры или пустить на самотёк */
export function chooseIsaakMeasures(staffId: string, choice: 'act' | 'pass'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'isaakMeasures') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: choice === 'act' ? 'isaakOutcomeHelp' : 'isaakOutcomeFree',
    nextAt: Date.now() + getStepDelay(def),
    choice,
  })
}

/** И.О. сообщила об уничтожении обелиска: выдаём комплект Айзека и завершаем историю */
export function completeIsaakOutcomeHelp(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'isaakOutcomeHelp') return
  const def = getStoryDef(staffId)
  if (!def) return

  const set = getLegendarySetByStaffId(staffId)
  const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
  const inventory = getState().inventory
  updateStateWithIncome({
    inventory: {
      ...inventory,
      rigging: [...inventory.rigging, ...reward],
    },
  })
  addNewsItem({
    kind: 'legendary',
    title: def.news.freeTitle,
    description: def.news.freeText,
    amount: 0,
    avatar: staffId,
  })
  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'act',
  })
}

/**
 * Игрок пустил дело на самотёк: Айзек уничтожил обелиск, но попал
 * в психиатрическую больницу и больше не выпадает из лутбоксов.
 */
export function completeIsaakOutcomeFree(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'isaakOutcomeFree') return
  const def = getStoryDef(staffId)
  if (!def) return

  writeStoryState(staffId, {
    ...story,
    stage: 'finished',
    nextAt: 0,
    choice: 'pass',
    banished: true,
  })
  banishStaff(staffId)
  addNewsItem({
    kind: 'legendary',
    title: def.news.reprimandTitle,
    description: def.news.reprimandText,
    amount: 0,
    avatar: staffId,
  })
}

/** Игрок выбрал, что делать с сотрудником: самотёк или выговор */
export function setStoryChoice(staffId: string, choice: 'free' | 'reprimand'): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'suspicion') return

  const def = LEGENDARY_STORIES.find((item) => item.staffId === staffId)
  const delay = def?.finaleDelayMs ?? 0

  writeStoryState(staffId, { ...story, stage: 'finale', nextAt: Date.now() + delay, choice })
}

/** Убирает сотрудника из всех смен, возвращая его снаряжение и технику в инвентарь */
function removeStaffEverywhere(staffId: string): void {
  for (const shiftId of [1, 2, 3, 4]) {
    for (const role of ['forklift', 'picker'] as const) {
      const personnel = getShiftPersonnel(shiftId)
      const members = role === 'forklift' ? personnel.reachTruckDrivers : personnel.pickers
      const indices = members
        .map((member, index) => (shiftMemberId(member) === staffId ? index : -1))
        .filter((index) => index !== -1)
        .reverse()

      // Удаляем с конца, чтобы индексы не смещались
      for (const index of indices) removeStaffFromShift(shiftId, role, index)
    }
  }
}

/** Снимает с сотрудника временное падение производительности */
function withoutStaffDebuff(
  debuffs: AppState['staffDebuffs'],
  staffId: string,
): AppState['staffDebuffs'] {
  const next = { ...debuffs }
  delete next[staffId]
  return next
}

/**
 * Финальное окно показано: выдаём награду за самотёк
 * или отправляем сотрудника на больничный за выговор.
 */
export function finishStory(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'finale') return

  const def = LEGENDARY_STORIES.find((item) => item.staffId === staffId)
  if (!def) return

  if (story.choice === 'reprimand') {
    // Сотрудник ранен: выбывает из смены и какое-то время не может вернуться в строй
    removeStaffEverywhere(staffId)
    updateState({
      staffRestUntil: {
        ...getState().staffRestUntil,
        [staffId]: Date.now() + def.restMs,
      },
      staffDebuffs: withoutStaffDebuff(getState().staffDebuffs, staffId),
    })
    addNewsItem({
      kind: 'legendary',
      title: def.news.reprimandTitle,
      description: def.news.reprimandText,
      amount: 0,
      avatar: staffId,
    })
  } else {
    // Самотёк: награда переезжает в инвентарь.
    // Если в истории задан явный список — берём его, иначе полный персонажный комплект.
    const set = getLegendarySetByStaffId(staffId)
    const reward = def.rewardRigging ?? (set ? [set.headdress, set.uniform, ...set.tools] : [])
    const inventory = getState().inventory
    updateStateWithIncome({
      inventory: {
        ...inventory,
        rigging: [...inventory.rigging, ...reward],
      },
      staffDebuffs: withoutStaffDebuff(getState().staffDebuffs, staffId),
    })
    addNewsItem({
      kind: 'legendary',
      title: def.news.freeTitle,
      description: def.news.freeText,
      amount: 0,
      avatar: staffId,
    })
  }

  writeStoryState(staffId, { ...story, stage: 'finished', nextAt: 0 })
  // Сюжет легендарного сотрудника пройден — крупное событие
  void pushSave({ reason: 'manual', keepalive: true })
}

/** Окно прощания показано: через некоторое время в новостях появится сообщение */
export function scheduleStoryNews(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'sold') return

  const def = LEGENDARY_STORIES.find((item) => item.staffId === staffId)
  const delay = def?.newsDelayMs ?? 0

  writeStoryState(staffId, { ...story, stage: 'soldNews', nextAt: Date.now() + delay })
}

/**
 * Снимает истёкшие падения производительности и пересчитывает доход.
 * Без пересчёта склад продолжал бы зарабатывать по «наказанному» KPI.
 */
export function pruneExpiredStaffDebuffs(): void {
  const state = getState()
  const pruned = pruneStaffDebuffs(state.staffDebuffs)
  if (pruned === state.staffDebuffs) return
  updateStateWithIncome({ staffDebuffs: pruned })
}
