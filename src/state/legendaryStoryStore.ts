import type { AppState } from './state.ts'
import type { LegendaryStoryDef, LegendaryStoryState } from '../types/index.ts'
import { getState, updateState, addNewsItem } from './state.ts'
import { updateStateWithIncome, removeStaffFromShift, getShiftPersonnel } from './shiftsStore.ts'
import { getAllStaffIds } from './inventoryStore.ts'
import { getLegendarySetByStaffId } from '../utils/legendarySets.ts'
import { pruneStaffDebuffs } from '../utils/staffDebuffs.ts'
import { LEGENDARY_STORIES } from '../data/legendaryStories.ts'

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
      // Сейв мог сохраниться до выхода в смену — фиксируем момент старта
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

  const active = getActiveStoryDef()
  if (active) {
    advanceStory(active)
    return
  }

  const next = pickNextIdleStory()
  if (next) advanceStory(next)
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

  // Уволили посреди истории: показываем прощание и откладываем новость
  if (!isStaffOwned(staffId)) {
    if (story.stage !== 'sold' && story.stage !== 'soldNews') {
      writeStoryState(staffId, { ...story, stage: 'sold', nextAt: 0 })
    }
    return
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

/** Окно-завязка показано: переходим к выбору отряда */
export function openStorySearchStep(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'call') return
  writeStoryState(staffId, { ...story, stage: 'search', nextAt: 0 })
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
 * Окно о результатах выезда показано: производительность сотрудника падает,
 * а через некоторое время И.О. позовёт игрока решать его судьбу.
 */
export function applyStoryPerformanceDrop(staffId: string): void {
  const story = getStoryState(staffId)
  if (!story || story.stage !== 'returned') return

  const def = LEGENDARY_STORIES.find((item) => item.staffId === staffId)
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
