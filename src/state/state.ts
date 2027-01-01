import type { Settings, SkillId, SkillBranchChoices, ShiftConfig, ShiftsState, ShopState, InventoryState, ShiftStaff, StaffUpgrades, NewsItem, AchievementId, MasterUpgrades, StaffTier, ActingManagerState, TokenId, PlayerStats, StaffDebuffs, LegendaryStories, LegendaryStoryState, ActingContractState, ActingContractStage } from '../types/index.ts'
import type { EndingCourse } from '../data/skillAnalysis.ts'
import { defaultSettings } from './settingsStore.ts'
import { orderPickersList, reachTrucksList } from '../data/equipment.ts'
import { pickersList, reachTruckDriversList, staffList } from '../data/staff.ts'
import { riggingList } from '../data/rigging.ts'
import { calculatePassiveIncome, getIncomeSources, roundToCents } from '../utils/passiveIncome.ts'
import {
  getActingOfflineDurationMs,
  getActingOfflineRate,
  getActingTokenChance,
  getActingTokenDistribution,
  getActingTokenDrawsPerHour,
  rollActingTokens,
} from '../utils/actingOffline.ts'
import { ACTING_TOKEN_MAX_LEVELS } from '../data/actingManager.ts'
import {
  ACTING_XP_SCALE_VERSION,
  actingLevelFromXp,
  actingXpForLevel,
} from '../data/actingLevels.ts'
import { levelFromXp, nextLevelProgress } from '../data/playerLevels.ts'
import { achievements } from '../data/achievements.ts'
import { RUST_STORY_SEARCH_DELAY_MS, RUST_STORY_STAFF_ID } from '../data/legendaryStoryRust.ts'
import { RICK_STORY_STAFF_ID } from '../data/legendaryStoryRick.ts'
import { JOHN_WICK_STORY_STAFF_ID } from '../data/legendaryStoryWick.ts'
import { WITCHER_STORY_STAFF_ID } from '../data/legendaryStoryWitcher.ts'
import { WALTER_STORY_STAFF_ID } from '../data/legendaryStoryWalter.ts'
import { ISAAK_STORY_STAFF_ID } from '../data/legendaryStoryIsaak.ts'
import { pruneStaffDebuffs } from '../utils/staffDebuffs.ts'

const STORAGE_KEY = 'toolhouse_app_state'

/**
 * Кольцо слотов автосейва. Основной ключ остаётся первым: старые версии игры
 * читают только его, поэтому сейв не потеряется при откате.
 * Каждое сохранение пишется в следующий слот — порча или неудачная запись
 * одного ключа не уничтожает предыдущие копии.
 */
const SAVE_SLOT_KEYS = [
  STORAGE_KEY,
  'toolhouse_app_state_backup_1',
  'toolhouse_app_state_backup_2',
] as const

/** Индекс слота для следующей записи; вычисляется при загрузке */
let nextSaveSlot = 0

const OLD_KEYS = [
  'toolhouse_game_money',
  'toolhouse_inventory',
  'toolhouse_clicks',
  'toolhouse_skills',
] as const

const DEFAULT_SHOP: ShopState = {
  staff: {
    reachTruckDrivers: reachTruckDriversList.map(item => item.id),
    pickers: pickersList.map(item => item.id),
  },
  equipment: {
    reachTrucks: reachTrucksList.map(item => item.id),
    orderPickers: orderPickersList.map(item => item.id),
  },
  rigging: riggingList.filter(item => item.purpose === 'shop').map(item => item.id),
}

const DEFAULT_INVENTORY: ShopState = {
  staff: {
    reachTruckDrivers: [],
    pickers: [],
  },
  equipment: {
    reachTrucks: [],
    orderPickers: [],
  },
  rigging: [],
  tokens: [],
}

/** Статистика новой игры: все счётчики с нуля */
const DEFAULT_PLAYER_STATS: PlayerStats = {
  lootboxesOpened: 0,
  boostsUsed: 0,
  tokensUsed: 0,
  playTimeMs: 0,
}

/**
 * Приводит сохранённую статистику к актуальному виду.
 * У старых сейвов поля нет — считаем счётчики с нуля,
 * некорректные значения (отрицательные, не числа) отбрасываем.
 */
function migratePlayerStats(data: Partial<PlayerStats> | undefined): PlayerStats {
  const toCount = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0

  return {
    lootboxesOpened: toCount(data?.lootboxesOpened),
    boostsUsed: toCount(data?.boostsUsed),
    tokensUsed: toCount(data?.tokensUsed),
    playTimeMs: toCount(data?.playTimeMs),
  }
}

/** Миграция: старый InventoryState → новый ShopState */
function migrateShopToIds(inventory: Partial<InventoryState>): ShopState {
  // Собираем ID из старого формата
  const allIds = [
    ...(Array.isArray(inventory.technique) ? inventory.technique : []),
    ...(Array.isArray(inventory.staff) ? inventory.staff : []),
    ...(Array.isArray(inventory.equipment) ? inventory.equipment : []),
  ]
    .map((item: unknown) => (typeof item === 'string' ? item : (item as { id?: string }).id ?? ''))
    .filter(Boolean)

  const reachTruckDrivers: string[] = []
  const pickers: string[] = []
  const reachTrucks: string[] = []
  const orderPickers: string[] = []

  for (const id of allIds) {
    if (id.startsWith('reachtruck_')) {
      reachTruckDrivers.push(id)
    } else if (id.startsWith('picker_')) {
      pickers.push(id)
    } else if (id.startsWith('reachtruck_eq_')) {
      reachTrucks.push(id)
    } else if (id.startsWith('orderpicker_')) {
      orderPickers.push(id)
    }
  }

  return {
    staff: { reachTruckDrivers, pickers },
    equipment: { reachTrucks, orderPickers },
    rigging: [],
  }
}

// ==================== КОНФИГУРАЦИЯ СМЕН ====================

export const SHIFT_CONFIGS: ShiftConfig[] = [
  { id: 1, label: '1-я смена', price: 5000, incomeMultiplier: 1, requiredLevel: 1 },
  { id: 2, label: '2-я смена', price: 10_000_000, incomeMultiplier: 1.2, requiredLevel: 10 },
  { id: 3, label: '3-я смена', price: 500_000_000, incomeMultiplier: 1.5, requiredLevel: 20 },
  { id: 4, label: 'Средняя смена', price: 650_000_000, incomeMultiplier: 2, requiredLevel: 32 },
]

const DEFAULT_SHIFTS: ShiftsState = {
  first: {
    isActive: false,
    personnel: {
      master: 'master_01',
      reachTruckDrivers: [],
      pickers: [],
    },
    cost: 5000,
  },
  second: {
    isActive: false,
    personnel: {
      master: 'master_02',
      reachTruckDrivers: [],
      pickers: [],
    },
    cost: 10_000_000,
  },
  third: {
    isActive: false,
    personnel: {
      master: 'master_03',
      reachTruckDrivers: [],
      pickers: [],
    },
    cost: 500_000_000,
  },
  fourth: {
    isActive: false,
    personnel: {
      master: 'master_04',
      reachTruckDrivers: [],
      pickers: [],
    },
    cost: 650_000_000,
  },
}

const DEFAULT_SKILLS: Record<SkillId, number> = {
  accounting: 0,
  hr: 0,
  it: 0,
  laborProt: 0,
  marketing: 0,
  repair: 0,
  security: 0,
}

/** Пустой набор выборов веток */
const DEFAULT_BRANCH_CHOICES: SkillBranchChoices = {}

/** Стартовое состояние И.О.: первый уровень, навыки не прокачаны */
const DEFAULT_ACTING_MANAGER: ActingManagerState = {
  level: 1,
  xp: 0,
  xpScaleVersion: ACTING_XP_SCALE_VERSION,
  branches: {
    performance: 0,
    duration: 0,
    tokens: 0,
    boost: 0,
  },
  tokenUpgrades: {
    frequency: 0,
    chance: 0,
    value: 0,
  },
  tokensCollected: 0,
  tokenProgressMs: 0,
}

/**
 * Контракт И.О. ещё не предлагался.
 * nextAt = 0 — первая попытка происходит сразу при входе в игру.
 */
function createDefaultActingContract(): ActingContractState {
  return {
    stage: 'idle',
    eventIndex: 0,
    nextAt: 0,
    acceptedAt: 0,
    success: false,
    amount: 0,
  }
}

export interface AppState {
  settings: Settings
  shop: ShopState
  inventory: ShopState
  money: number
  /** Суммарный заработок за всю игру (только растёт, никогда не уменьшается) */
  xpMoney: number
  clicks: number
  skills: Record<SkillId, number>
  /** Выбранные ветки: ключ 'skillId-level' → выбранный путь */
  branchChoices: SkillBranchChoices
  /** Гейты разветвлений (уровни 3/5/7/9/10), по которым анализ уже показан */
  analysisShown: number[]
  /** Доступна ли концовка: открывается после финального анализа развилок */
  endingAvailable: boolean
  /** Показано ли пояснение И.О. о концовке (однократная подсказка) */
  endingHintSeen: boolean
  /** Какие концовки игрок уже получал (для счётчика открытых финалов) */
  endingsSeen: EndingCourse[]
  /** Множитель опыта (xpMoney): растёт на 1.1 за каждый пройденный склад */
  xpMultiplier: number
  /** Последний выданный уровень игрока (для лутбоксов) */
  lastPlayerLevel: number
  /** Последний уровень, за который выдана награда (для системы наград за уровень) */
  lastRewardedLevel: number
  /** Новости о событиях, о которых игрок ещё не проинформирован */
  news: NewsItem[]
  /** Уровень игрока, который был показан в интерфейсе (для индикаторов) */
  seenPlayerLevel: number
  shifts: ShiftsState
  lootboxLastClaim: number // timestamp последнего получения лутбокса
  lastSaveTime: number // Unix-время последнего сохранения (мс)
  passiveIncomePerSecond: number // текущий пассивный доход в секунду
  timeToEvent: number // Unix-время срабатывания последнего глобального события (мс)
  staffUpgrades: StaffUpgrades // купленные повышения квалификации: staffId → количество
  /** Получен ли бонус за приглашение друга (одноразово) */
  shareRewardClaimed: boolean
  /** Прокачка мастеров: masterId → уровень (0-4) */
  masterUpgrades: MasterUpgrades
  /** Номера лиг персонала, об открытии которых игрок уже уведомлён */
  tierUnlocksSeen: number[]
  /** ID техники, о разблокировке которой игрок уже уведомлён (однократные модалки) */
  equipmentUnlocksSeen: string[]
  /** ID расширений смен, о которых игрок уже уведомлён */
  shiftExpansionSeen: string[]
  /** Статус ачивок: id → 'locked' | 'unlocked' */
  achievements: Record<AchievementId, 'locked' | 'unlocked'>
  /** Timestamp окончания действия буста ускорения */
  boostActiveUntil: number
  /** Timestamp окончания кулдауна буста */
  boostCooldownEndsAt: number
  /** Накопленная статистика игрока (для отчёта И.О.) */
  stats: PlayerStats
  /** Прогресс И.О.: уровень, опыт и уровни навыков дерева */
  actingManager: ActingManagerState
  /** Последний уровень И.О., который игрок уже видел (для индикатора на кнопке) */
  actingSeenLevel: number
  /** Показано ли стартовое приветствие И.О. (только при первом входе в игру) */
  introSeen: boolean
  /** Показано ли модальное окно И.О. после покупки первой смены */
  firstShiftIntroSeen: boolean
  /** Показано ли окно И.О. «хватает денег на первую смену» (однократное) */
  firstShiftOfferSeen: boolean
  /** Показано ли окно И.О. о найме первого сотрудника (однократное) */
  firstStaffHintSeen: boolean
  /** Показано ли окно И.О. после распределения первого сотрудника в смену */
  firstShiftAssignSeen: boolean
  /** Прогресс сюжетов легендарных сотрудников: staffId → состояние истории */
  legendaryStories: LegendaryStories
  /** Временные падения производительности: staffId → множитель и срок */
  staffDebuffs: StaffDebuffs
  /** Сотрудники на больничном: staffId → timestamp возвращения */
  staffRestUntil: Record<string, number>
  /** Опасный контракт от И.О.: предложение, ожидание итога или показ результата */
  actingContract: ActingContractState
}

let state: AppState
const listeners: Set<(state: AppState) => void> = new Set()

function loadFromOldKeys(): Partial<AppState> {
  const result: Partial<AppState> = {}

  try {
    const raw = localStorage.getItem('toolhouse_game_money')
    if (raw) {
      const parsed = Number(raw)
      if (!isNaN(parsed)) result.money = parsed
    }
  } catch { /* ignore */ }

  try {
    const raw = localStorage.getItem('toolhouse_inventory')
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InventoryState>
      result.shop = migrateShopToIds(parsed)
    }
  } catch { /* ignore */ }

  try {
    const raw = localStorage.getItem('toolhouse_clicks')
    if (raw) {
      const parsed = Number(raw)
      if (!isNaN(parsed) && parsed >= 0) result.clicks = parsed
    }
  } catch { /* ignore */ }

  try {
    const raw = localStorage.getItem('toolhouse_skills')
    if (raw) {
      const parsed = JSON.parse(raw) as Record<SkillId, number>
      result.skills = { ...DEFAULT_SKILLS, ...parsed }
    }
  } catch { /* ignore */ }

  return result
}

/** Удаляет старые ключи localStorage после миграции в единый ключ */
function migrateFromOldKeys(): void {
  for (const key of OLD_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch { /* ignore */ }
  }
}

/**
 * Миграция: у ещё не купленных смен берём актуальную цену из SHIFT_CONFIGS.
 * Без неё старый сейв позволил бы купить 2-ю/3-ю смену по устаревшей цене.
 * Купленные смены не трогаем — там записано, сколько игрок реально заплатил
 * (эта сумма влияет на стоимость прокачки мастера).
 */
function migrateShiftPrices(shifts: ShiftsState): ShiftsState {
  const keysByShiftId: Record<number, keyof ShiftsState> = {
    1: 'first',
    2: 'second',
    3: 'third',
    4: 'fourth',
  }

  const result: ShiftsState = { ...shifts }

  for (const config of SHIFT_CONFIGS) {
    const key = keysByShiftId[config.id]
    const shift = result[key]
    if (shift && !shift.isActive && shift.cost !== config.price) {
      result[key] = { ...shift, cost: config.price }
    }
  }

  return result
}

/** Миграция старого формата shifts → новый формат */
function migrateShiftsToNewFormat(oldShifts: unknown): ShiftsState {
  // Проверяем, что это старый формат с activeShifts и personnel
  if (oldShifts && typeof oldShifts === 'object') {
    const old = oldShifts as Record<string, unknown>
    if ('activeShifts' in old || 'personnel' in old) {
      const activeShifts = (old.activeShifts as number) ?? 1

      // Преобразуем string[] в ShiftStaff[]
      const stringToShiftStaff = (ids: string[]): ShiftStaff[] =>
        ids.map(id => ({ id, slots: { headdress: null, uniform: null, tool: null, technique: null } }))

      const reachTruckDrivers1: ShiftStaff[] = []
      const pickers1: ShiftStaff[] = []
      const reachTruckDrivers2: ShiftStaff[] = []
      const pickers2: ShiftStaff[] = []
      const reachTruckDrivers3: ShiftStaff[] = []
      const pickers3: ShiftStaff[] = []

      // Копируем персонал из старого формата
      if (old.personnel && typeof old.personnel === 'object') {
        const personnel = old.personnel as Record<number, unknown>
        for (let i = 1; i <= 3; i++) {
          const shiftData = personnel[i]
          if (shiftData && typeof shiftData === 'object') {
            const shiftObj = shiftData as Record<string, unknown>
            const forklift = (shiftObj.forklift as (string | null)[]) ?? []
            const picker = (shiftObj.picker as (string | null)[]) ?? []

            const forkliftIds = forklift.filter((s): s is string => s !== null)
            const pickerIds = picker.filter((s): s is string => s !== null)

            if (i === 1) {
              reachTruckDrivers1.push(...stringToShiftStaff(forkliftIds))
              pickers1.push(...stringToShiftStaff(pickerIds))
            } else if (i === 2) {
              reachTruckDrivers2.push(...stringToShiftStaff(forkliftIds))
              pickers2.push(...stringToShiftStaff(pickerIds))
            } else if (i === 3) {
              reachTruckDrivers3.push(...stringToShiftStaff(forkliftIds))
              pickers3.push(...stringToShiftStaff(pickerIds))
            }
          }
        }
      }

      return {
        first: {
          isActive: true,
          personnel: { master: null, reachTruckDrivers: reachTruckDrivers1, pickers: pickers1 },
          cost: 0,
        },
        second: {
          isActive: activeShifts >= 2,
          personnel: { master: null, reachTruckDrivers: reachTruckDrivers2, pickers: pickers2 },
          cost: 20000,
        },
        third: {
          isActive: activeShifts >= 3,
          personnel: { master: null, reachTruckDrivers: reachTruckDrivers3, pickers: pickers3 },
          cost: 100000,
        },
        fourth: {
          isActive: false,
          personnel: { master: null, reachTruckDrivers: [], pickers: [] },
          cost: 0,
        },
      }
    }
  }

  // Если не удалось распознать — возвращаем дефолт
  return DEFAULT_SHIFTS
}

/** Миграция: personnel в string[] → ShiftStaff[] (для данных после обновления) */
function migratePersonnelToStringArrays(shifts: ShiftsState): ShiftsState {
  const stringToShiftStaff = (ids: string[]): ShiftStaff[] =>
    ids.map(id => ({ id, slots: { headdress: null, uniform: null, tool: null, technique: null } }))

  const result: ShiftsState = {
    first: { isActive: false, personnel: { master: null, reachTruckDrivers: [], pickers: [] }, cost: 0 },
    second: { isActive: false, personnel: { master: null, reachTruckDrivers: [], pickers: [] }, cost: 0 },
    third: { isActive: false, personnel: { master: null, reachTruckDrivers: [], pickers: [] }, cost: 0 },
    fourth: { isActive: false, personnel: { master: null, reachTruckDrivers: [], pickers: [] }, cost: 0 },
  }

  for (const key of ['first', 'second', 'third', 'fourth'] as const) {
    const shift = shifts[key]
    // Проверяем, что это string[] (старый формат после обновления)
    const rtData = shift.personnel.reachTruckDrivers
    const pData = shift.personnel.pickers

    const reachTruckDrivers: ShiftStaff[] = rtData.length > 0 && typeof rtData[0] === 'string'
      ? stringToShiftStaff(rtData as unknown as string[])
      : (rtData as ShiftStaff[])

    const pickers: ShiftStaff[] = pData.length > 0 && typeof pData[0] === 'string'
      ? stringToShiftStaff(pData as unknown as string[])
      : (pData as ShiftStaff[])

    result[key] = {
      isActive: shift.isActive,
      personnel: { master: null, reachTruckDrivers, pickers },
      cost: shift.cost,
    }
  }

  return result
}

/** Миграция: заполняем null master дефолтными значениями */
function migrateMasterFields(shifts: ShiftsState): ShiftsState {
  const masterDefaults: Record<keyof ShiftsState, string | null> = {
    first: 'master_01',
    second: 'master_02',
    third: 'master_03',
    fourth: 'master_04',
  }

  const result: ShiftsState = { ...shifts }

  for (const key of ['first', 'second', 'third', 'fourth'] as const) {
    if (result[key].personnel.master === null) {
      result[key] = {
        ...result[key],
        personnel: {
          ...result[key].personnel,
          master: masterDefaults[key],
        },
      }
    }
  }

  return result
}

/** Миграция: добавляем technique: null всем существующим ShiftStaff */
function migrateAddTechniqueSlot(shifts: ShiftsState): ShiftsState {
  const result: ShiftsState = { ...shifts }

  for (const key of ['first', 'second', 'third', 'fourth'] as const) {
    const shift = result[key]
    const migrateStaff = (arr: ShiftStaff[]): ShiftStaff[] =>
      arr.map(s => ({
        ...s,
        slots: { ...s.slots, technique: s.slots.technique ?? null },
      }))

    result[key] = {
      ...shift,
      personnel: {
        ...shift.personnel,
        reachTruckDrivers: migrateStaff(shift.personnel.reachTruckDrivers),
        pickers: migrateStaff(shift.personnel.pickers),
      },
    }
  }

  return result
}

/**
 * Миграция старого формата staffUpgrades (Record<string, number>)
 * в новый (Record<string, { tier, level }>).
 * Старое число = количество повышений на красном тире.
 * Новый level = baseSpeed + count ( capped at 10 ).
 */
function migrateStaffUpgrades(raw: unknown): StaffUpgrades {
  if (!raw || typeof raw !== 'object') return {}
  const result: StaffUpgrades = {}
  const allStaff = [...pickersList, ...reachTruckDriversList]

  for (const [staffId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value && typeof value === 'object' && 'tier' in (value as Record<string, unknown>)) {
      // Уже новый формат
      result[staffId] = value as StaffUpgrades[string]
      continue
    }
    // Старый формат: number
    const oldCount = typeof value === 'number' ? value : 0
    const staffData = allStaff.find(s => s.id === staffId)
    // У легендариков стартовая лига задана в данных, а старый числовой прогресс
    // означает «0 повышений» — оставляем дефолт из getStaffTierProgress
    if (staffData?.startTier) continue
    const baseSpeed = staffData?.baseSpeed ?? 3
    const newLevel = Math.min(10, baseSpeed + oldCount)
    result[staffId] = { tier: 1 as StaffTier, level: newLevel }
  }

  return result
}

/**
 * Переносит накопленный опыт И.О. из общей шкалы игрока в отдельную шкалу И.О.
 * Сохраняются достигнутый уровень и доля прогресса внутри него: дороже становится
 * только следующий уровень, а уже пройденные не откатываются.
 */
function migrateActingXpToNewScale(xp: number): number {
  if (xp <= 0) return 0

  const level = levelFromXp(xp)
  const { current, next } = nextLevelProgress(xp)
  const fraction = next > current ? (xp - current) / (next - current) : 0
  const newCurrent = actingXpForLevel(level)
  const newNext = actingXpForLevel(level + 1)

  return Math.floor(newCurrent + fraction * (newNext - newCurrent))
}

/** Миграция: у старых сейвов нет прогресса И.О. — подставляем дефолт */function migrateActingManager(raw: unknown): ActingManagerState {
  const defaults: ActingManagerState = {
    ...DEFAULT_ACTING_MANAGER,
    branches: { ...DEFAULT_ACTING_MANAGER.branches },
    tokenUpgrades: { ...DEFAULT_ACTING_MANAGER.tokenUpgrades },
  }
  if (!raw || typeof raw !== 'object') return defaults

  const data = raw as Partial<ActingManagerState>
  const savedXp = typeof data.xp === 'number' && data.xp >= 0 ? data.xp : 0
  // Версии в сейвах до появления шкалы И.О. нет — считаем её первой
  const savedScale = typeof data.xpScaleVersion === 'number' ? data.xpScaleVersion : 1
  const xp = savedScale < ACTING_XP_SCALE_VERSION ? migrateActingXpToNewScale(savedXp) : savedXp
  const branches = { ...defaults.branches, ...(data.branches ?? {}) }

  // Миграция старого единого уровня «Сбора жетонов» на три параметра.
  // Сумма уровней параметров должна совпасть со старым уровнем,
  // иначе у игрока изменится количество потраченных очков.
  let tokenUpgrades = data.tokenUpgrades
  if (!tokenUpgrades) {
    const legacy = Math.max(0, Math.floor(branches.tokens ?? 0))
    const frequency = Math.min(ACTING_TOKEN_MAX_LEVELS.frequency, legacy)
    const afterFrequency = legacy - frequency
    const chance = Math.min(ACTING_TOKEN_MAX_LEVELS.chance, afterFrequency)
    const value = Math.min(ACTING_TOKEN_MAX_LEVELS.value, afterFrequency - chance)
    tokenUpgrades = { frequency, chance, value }
    branches.tokens = frequency + chance + value
  }

  return {
    xp,
    // Уровень И.О. — производная от накопленного оффлайн-дохода
    level: actingLevelFromXp(xp),
    xpScaleVersion: ACTING_XP_SCALE_VERSION,
    branches,
    tokenUpgrades: { ...defaults.tokenUpgrades, ...tokenUpgrades },
    tokensCollected:
      typeof data.tokensCollected === 'number' && data.tokensCollected >= 0
        ? data.tokensCollected
        : 0,
    tokenProgressMs:
      typeof data.tokenProgressMs === 'number' && data.tokenProgressMs >= 0 ? data.tokenProgressMs : 0,
  }
}

/**
 * Миграция: временные падения производительности.
 * У старых сейвов поля нет; битые записи и истёкшие эффекты отбрасываем,
 * иначе после долгого отсутствия доход считался бы по старому множителю.
 */
function migrateStaffDebuffs(raw: unknown): StaffDebuffs {
  if (!isRecord(raw)) return {}
  const result: StaffDebuffs = {}

  for (const [staffId, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue
    const factor = value.factor
    const until = value.until
    if (typeof factor !== 'number' || typeof until !== 'number') continue
    if (!Number.isFinite(factor) || !Number.isFinite(until)) continue
    if (factor <= 0 || factor >= 1) continue
    result[staffId] = { factor, until }
  }

  return pruneStaffDebuffs(result)
}

/**
 * Миграция старого сценария Растина Коула: выбор отряда убран,
 * а подозрения и развязка заменены новой интерактивной цепочкой.
 * Старый финал сбрасывается в начало, чтобы новый сюжет можно было пройти заново;
 * новый финал помечен выбором 'rust' | 'police' и повторно не запускается.
 */
function migrateRustStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'search') {
    return { ...story, stage: 'searching', nextAt: Date.now() + RUST_STORY_SEARCH_DELAY_MS }
  }
  if (story.stage === 'suspicion' || story.stage === 'finale') {
    return { ...story, stage: 'rustSuspects', nextAt: 0, choice: undefined }
  }
  if (
    story.stage === 'finished' &&
    story.choice !== 'rust' &&
    story.choice !== 'police'
  ) {
    return { stage: 'idle', nextAt: 0, assignedAt: null }
  }
  return story
}

/** Стадии нового сценария Рика */
const RICK_NEW_STAGES: readonly string[] = [
  'rickMeeting',
  'rickBostrom',
  'rickDenyAck',
  'rickHolo',
  'rickCalmHoloAck',
  'rickPattern',
  'rickReveal',
  'rickMissing',
  'rickNote',
  'rickOutcome',
]

/**
 * Миграция старого сценария Рика Санчеза: выбор отряда и портал убраны,
 * история перестроена на встречи с Риком и выборы игрока.
 * Старый прогресс сбрасывается в начало, чтобы новый сюжет можно было пройти;
 * новый финал помечен выбором 'calm' | 'truth' и повторно не запускается.
 */
function migrateRickStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'idle' || story.stage === 'call') return story
  if (story.stage === 'sold' || story.stage === 'soldNews') return story
  if (RICK_NEW_STAGES.includes(story.stage)) return story
  if (story.stage === 'finished' && (story.choice === 'calm' || story.choice === 'truth')) {
    return story
  }
  return { stage: 'idle', nextAt: 0, assignedAt: null }
}

/** Стадии нового сценария Джордани Йовановича */
const WICK_NEW_STAGES: readonly string[] = [
  'wickTalk',
  'wickInvite',
  'wickConfession',
  'wickOutcome',
]

/**
 * Миграция старого сценария Джордани Йовановича: выбор отряда и грузовой сектор
 * убраны, история перестроена на поджог автомобиля и тёмное прошлое сотрудника.
 * Старый прогресс сбрасывается в начало, чтобы новый сюжет можно было пройти;
 * новый финал помечен выбором 'help' | 'refuse' и повторно не запускается.
 */
function migrateWickStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'idle' || story.stage === 'call') return story
  if (story.stage === 'sold' || story.stage === 'soldNews') return story
  // Стадия выбора «поддержать/проигнорировать» убрана — переходим к следующему шагу
  if ((story.stage as string) === 'wickTalkAck') {
    return { ...story, stage: 'wickInvite', nextAt: 0, choice: undefined }
  }
  if (WICK_NEW_STAGES.includes(story.stage)) return story
  if (story.stage === 'finished' && (story.choice === 'help' || story.choice === 'refuse')) {
    return story
  }
  return { stage: 'idle', nextAt: 0, assignedAt: null }
}

/** Стадии нового сценария Геральта (Ведьмака) */
const WITCHER_NEW_STAGES: readonly string[] = [
  'witcherTalk',
  'witcherReport',
  'witcherOutcomePaid',
  'witcherReward',
  'witcherOutcomeRefused',
]

/**
 * Миграция старого сценария Ведьмака: выбор отряда убран, история перестроена
 * на расследование эпидемии на стикеровке и выбор «премировать или отказать».
 * Старый прогресс сбрасывается в начало, чтобы новый сюжет можно было пройти;
 * новый финал помечен выбором 'pay' | 'refuse' и повторно не запускается.
 */
function migrateWitcherStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'idle' || story.stage === 'call') return story
  if (story.stage === 'sold' || story.stage === 'soldNews') return story
  if (WITCHER_NEW_STAGES.includes(story.stage)) return story
  if (story.stage === 'finished' && (story.choice === 'pay' || story.choice === 'refuse')) {
    return story
  }
  return { stage: 'idle', nextAt: 0, assignedAt: null }
}

/** Стадии нового сценария Уолтера Уайта */
const WALTER_NEW_STAGES: readonly string[] = [
  'walterCandies',
  'walterOffer',
  'walterBarracks',
  'walterLab',
  'walterReward',
  'walterOutcomeRefused',
]

/**
 * Миграция старого сценария Уолтера Уайта: выбор отряда убран, история
 * перестроена на синие леденцы и предложение Уолтера за премию.
 * Старый прогресс сбрасывается в начало, чтобы новый сюжет можно было пройти;
 * новый финал помечен выбором 'agree' | 'refuse' и повторно не запускается.
 */
function migrateWalterStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'idle' || story.stage === 'call') return story
  if (story.stage === 'sold' || story.stage === 'soldNews') return story
  if (WALTER_NEW_STAGES.includes(story.stage)) return story
  if (story.stage === 'finished' && (story.choice === 'agree' || story.choice === 'refuse')) {
    return story
  }
  return { stage: 'idle', nextAt: 0, assignedAt: null }
}

/** Стадии нового сценария Айзека Кларка */
const ISAAK_NEW_STAGES: readonly string[] = [
  'isaakStrange',
  'isaakTalk',
  'isaakMeasures',
  'isaakOutcomeHelp',
  'isaakOutcomeFree',
]

/**
 * Миграция старого сценария Айзека Кларка: выбор отряда убран, история
 * перестроена на общество юнитологов. Старый прогресс сбрасывается в начало;
 * новый финал помечен выбором 'act' | 'pass' и повторно не запускается.
 */
function migrateIsaakStory(story: LegendaryStoryState): LegendaryStoryState {
  if (story.stage === 'idle' || story.stage === 'call') return story
  if (story.stage === 'sold' || story.stage === 'soldNews') return story
  if (ISAAK_NEW_STAGES.includes(story.stage)) return story
  if (story.stage === 'finished' && (story.choice === 'act' || story.choice === 'pass')) {
    return story
  }
  return { stage: 'idle', nextAt: 0, assignedAt: null }
}

/** Миграция: прогресс сюжетов легендарных сотрудников (у старых сейвов поля нет) */
function migrateLegendaryStories(raw: unknown): LegendaryStories {
  if (!isRecord(raw)) return {}

  const result: LegendaryStories = {}
  for (const [staffId, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue
    const story = value as unknown as LegendaryStoryState
    if (staffId === RUST_STORY_STAFF_ID) {
      result[staffId] = migrateRustStory(story)
    } else if (staffId === RICK_STORY_STAFF_ID) {
      result[staffId] = migrateRickStory(story)
    } else if (staffId === JOHN_WICK_STORY_STAFF_ID) {
      result[staffId] = migrateWickStory(story)
    } else if (staffId === WITCHER_STORY_STAFF_ID) {
      result[staffId] = migrateWitcherStory(story)
    } else if (staffId === WALTER_STORY_STAFF_ID) {
      result[staffId] = migrateWalterStory(story)
    } else if (staffId === ISAAK_STORY_STAFF_ID) {
      result[staffId] = migrateIsaakStory(story)
    } else {
      result[staffId] = story
    }
  }
  return result
}

/** Миграция: сотрудники на больничном (у старых сейвов поля нет) */
function migrateStaffRest(raw: unknown): Record<string, number> {
  if (!isRecord(raw)) return {}
  const result: Record<string, number> = {}

  for (const [staffId, value] of Object.entries(raw)) {
    if (typeof value === 'number' && Number.isFinite(value)) result[staffId] = value
  }

  return result
}

/** Допустимые стадии контракта И.О. — защита от битых значений в сейве */
const ACTING_CONTRACT_STAGES: readonly ActingContractStage[] = ['idle', 'offer', 'pending', 'result']

/**
 * Миграция: опасный контракт И.О.
 * У старых сейвов поля нет — контракт ещё не предлагался,
 * первая попытка произойдёт при входе в игру.
 */
function migrateActingContract(raw: unknown): ActingContractState {
  const defaults = createDefaultActingContract()
  if (!isRecord(raw)) return defaults

  const toNumber = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback

  const stage =
    typeof raw.stage === 'string' &&
    (ACTING_CONTRACT_STAGES as readonly string[]).includes(raw.stage)
      ? (raw.stage as ActingContractStage)
      : defaults.stage

  return {
    stage,
    eventIndex: Math.max(0, Math.floor(toNumber(raw.eventIndex, defaults.eventIndex))),
    nextAt: toNumber(raw.nextAt, defaults.nextAt),
    acceptedAt: Math.max(0, toNumber(raw.acceptedAt, defaults.acceptedAt)),
    success: raw.success === true,
    amount: Math.max(0, toNumber(raw.amount, defaults.amount)),
  }
}

/** Приводит сохранённые данные (в том числе старого формата) к актуальному AppState */
function normalizeState(parsed: Partial<AppState>): AppState {
  let shifts: ShiftsState

  // Проверяем формат shifts
  if (parsed.shifts && typeof parsed.shifts === 'object' && !('first' in parsed.shifts)) {
    // Старый формат — конвертируем
    shifts = migrateShiftsToNewFormat(parsed.shifts)
  } else {
    shifts = parsed.shifts || { ...DEFAULT_SHIFTS }
  }

  // Миграция: personnel string[] → ShiftStaff[]
  shifts = migratePersonnelToStringArrays(shifts)

  // Миграция: заполняем null master дефолтными значениями
  shifts = migrateMasterFields(shifts)

  // Миграция: добавляем technique: null существующим ShiftStaff
  shifts = migrateAddTechniqueSlot(shifts)

  // Миграция: актуализируем цену ещё не купленных смен
  shifts = migrateShiftPrices(shifts)

  // Каталог снаряжения: берём сохранённый список, выкидываем устаревшие/нешоповые ID,
  // и добираем те shop-предметы, которых в сейве нет (их добавили в данные позже).
  const savedRigging = (parsed.shop?.rigging ?? DEFAULT_SHOP.rigging).filter((id: string) =>
    riggingList.some(item => item.id === id && item.purpose === 'shop')
  )
  const shopRigging = savedRigging.length > 0 ? savedRigging : [...DEFAULT_SHOP.rigging]
  for (const id of DEFAULT_SHOP.rigging) {
    if (!shopRigging.includes(id)) shopRigging.push(id)
  }

  const shopState: ShopState = {
    ...DEFAULT_SHOP,
    ...(parsed.shop || {}),
    rigging: shopRigging,
  }

  // Жетоны появились позже — у старых сейвов поля нет
  const inventoryState: ShopState = {
    ...(parsed.inventory || { ...DEFAULT_INVENTORY }),
    tokens: parsed.inventory?.tokens ?? [],
  }
  const skillsState = parsed.skills || { ...DEFAULT_SKILLS }
  const staffUpgradesState = migrateStaffUpgrades(parsed.staffUpgrades)
  const branchChoicesState: SkillBranchChoices = parsed.branchChoices ?? {}
  const actingManagerState = migrateActingManager(parsed.actingManager)
  const staffDebuffsState = migrateStaffDebuffs(parsed.staffDebuffs)

  // Старые сейвы могли содержать переключатель музыки — поле удалено из настроек
  const { music: _removedMusic, ...savedSettings } = (parsed.settings ?? {}) as Partial<Settings> & { music?: boolean }
  const settingsState: Settings = { ...defaultSettings, ...savedSettings }

  return {
    settings: settingsState,
    shop: shopState,
    inventory: inventoryState,
    money: parsed.money ?? 0,
    xpMoney: parsed.xpMoney ?? 0,
    clicks: parsed.clicks ?? 0,
    skills: skillsState,
    branchChoices: branchChoicesState,
    analysisShown: parsed.analysisShown ?? [],
    endingAvailable: parsed.endingAvailable ?? false,
    endingHintSeen: parsed.endingHintSeen ?? false,
    endingsSeen: parsed.endingsSeen ?? [],
    xpMultiplier: parsed.xpMultiplier ?? 1,
    lastPlayerLevel: parsed.lastPlayerLevel ?? 1,
    // Старые сейвы без поля: стартуем с текущего уровня, чтобы не выдавать
    // награды за уже пройденные уровни после обновления
    lastRewardedLevel: parsed.lastRewardedLevel ?? (parsed.lastPlayerLevel ?? 1),
    news: parsed.news ?? [],
    seenPlayerLevel: parsed.seenPlayerLevel ?? levelFromXp(parsed.xpMoney ?? 0),
    shifts,
    lootboxLastClaim: parsed.lootboxLastClaim ?? 0,
    lastSaveTime: parsed.lastSaveTime ?? Date.now(),
    passiveIncomePerSecond: calculatePassiveIncome(getIncomeSources({
      skills: skillsState,
      branchChoices: branchChoicesState,
      shifts,
      staffUpgrades: staffUpgradesState,
      masterUpgrades: parsed.masterUpgrades ?? {},
      staffDebuffs: staffDebuffsState,
      xpMoney: parsed.xpMoney ?? 0,
      endingsSeen: parsed.endingsSeen ?? [],
    })),
    timeToEvent: parsed.timeToEvent ?? Date.now(),
    staffUpgrades: staffUpgradesState,
    shareRewardClaimed: parsed.shareRewardClaimed ?? false,
    masterUpgrades: parsed.masterUpgrades ?? {},
    tierUnlocksSeen: parsed.tierUnlocksSeen ?? [],
    equipmentUnlocksSeen: parsed.equipmentUnlocksSeen ?? [],
    shiftExpansionSeen: parsed.shiftExpansionSeen ?? [],
    achievements: parsed.achievements ?? {},
    boostActiveUntil: parsed.boostActiveUntil ?? 0,
    boostCooldownEndsAt: parsed.boostCooldownEndsAt ?? 0,
    stats: migratePlayerStats(parsed.stats),
    actingManager: actingManagerState,
    // Старые сейвы без поля: считаем текущий уровень уже просмотренным
    actingSeenLevel: parsed.actingSeenLevel ?? actingManagerState.level,
    // Старые сейвы: приветствие уже неактуально, не показываем его повторно
    introSeen: parsed.introSeen ?? true,
    firstShiftIntroSeen: parsed.firstShiftIntroSeen ?? true,
    // Старые сейвы: предложение купить смену не навязываем повторно
    firstShiftOfferSeen: parsed.firstShiftOfferSeen ?? true,
    firstStaffHintSeen: parsed.firstStaffHintSeen ?? true,
    firstShiftAssignSeen: parsed.firstShiftAssignSeen ?? true,
    legendaryStories: migrateLegendaryStories(parsed.legendaryStories),
    staffDebuffs: staffDebuffsState,
    staffRestUntil: migrateStaffRest(parsed.staffRestUntil),
    actingContract: migrateActingContract(parsed.actingContract),
  }
}

/**
 * Читает все слоты автосейва и возвращает самый свежий корректный.
 * Повреждённый слот не мешает загрузить соседний — в этом и смысл ротации.
 */
function loadNewestSave(): { state: AppState; slot: number } | null {
  let best: { state: AppState; slot: number; savedAt: number } | null = null

  for (let slot = 0; slot < SAVE_SLOT_KEYS.length; slot++) {
    const key = SAVE_SLOT_KEYS[slot]
    let raw: string | null = null
    try {
      raw = localStorage.getItem(key)
    } catch {
      continue
    }
    if (!raw) continue

    try {
      const parsed = JSON.parse(raw) as Partial<AppState>
      const savedAt = typeof parsed.lastSaveTime === 'number' ? parsed.lastSaveTime : 0
      const normalized = normalizeState(parsed)
      if (!best || savedAt > best.savedAt) {
        best = { state: normalized, slot, savedAt }
      }
    } catch (error) {
      // Не глушим ошибку молча: иначе сломанный сейв выглядит как «сброс прогресса»
      console.error(`Не удалось прочитать сейв из слота «${key}» — пробуем следующий`, error)
    }
  }

  return best ? { state: best.state, slot: best.slot } : null
}

function loadState(): AppState {
  const stored = loadNewestSave()
  if (stored) {
    // Следующая запись пойдёт в слот после самого свежего — старые копии не затрём
    nextSaveSlot = (stored.slot + 1) % SAVE_SLOT_KEYS.length
    return stored.state
  }

  // Миграция из старых ключей
  const oldData = loadFromOldKeys()
  if (oldData.money !== undefined || oldData.shop || oldData.clicks !== undefined || oldData.skills) {
    migrateFromOldKeys()
    return {
      settings: { ...defaultSettings },
      shop: { ...DEFAULT_SHOP, ...(oldData.shop || {}) },
      inventory: { ...DEFAULT_INVENTORY },
      money: oldData.money ?? 0,
      xpMoney: oldData.money ?? 0,
      clicks: oldData.clicks ?? 0,
      skills: oldData.skills || { ...DEFAULT_SKILLS },
      branchChoices: {},
      analysisShown: [],
      endingAvailable: false,
      endingHintSeen: false,
      endingsSeen: [],
      xpMultiplier: 1,
      lastPlayerLevel: 1,
      lastRewardedLevel: 1,
      news: [],
      seenPlayerLevel: levelFromXp(oldData.money ?? 0),
      shifts: oldData.shifts || { ...DEFAULT_SHIFTS },
      lootboxLastClaim: 0,
      lastSaveTime: Date.now(),
      passiveIncomePerSecond: calculatePassiveIncome(
        getIncomeSources({
          skills: oldData.skills || DEFAULT_SKILLS,
          branchChoices: {},
          shifts: oldData.shifts || DEFAULT_SHIFTS,
          staffUpgrades: oldData.staffUpgrades ?? {},
          masterUpgrades: {},
          staffDebuffs: {},
          xpMoney: oldData.money ?? 0,
          endingsSeen: [],
        })
      ),
      timeToEvent: Date.now(),
      staffUpgrades: oldData.staffUpgrades ?? {},
      shareRewardClaimed: false,
      masterUpgrades: {},
      tierUnlocksSeen: [],
      equipmentUnlocksSeen: [],
      shiftExpansionSeen: [],
      achievements: {},
      boostActiveUntil: 0,
      boostCooldownEndsAt: 0,
      stats: { ...DEFAULT_PLAYER_STATS },
      actingManager: migrateActingManager(null),
      actingSeenLevel: 1,
      introSeen: true,
      firstShiftIntroSeen: true,
      firstShiftOfferSeen: true,
      firstStaffHintSeen: true,
      firstShiftAssignSeen: true,
      legendaryStories: {},
      staffDebuffs: {},
      staffRestUntil: {},
      actingContract: createDefaultActingContract(),
    }
  }

  return createDefaultState()
}

/** Чистое состояние новой игры: весь прогресс обнулён */
function createDefaultState(): AppState {
  return {
    settings: { ...defaultSettings },
    shop: { ...DEFAULT_SHOP },
    inventory: { ...DEFAULT_INVENTORY },
    money: 0,
    xpMoney: 0,
    clicks: 0,
    skills: { ...DEFAULT_SKILLS },
    branchChoices: { ...DEFAULT_BRANCH_CHOICES },
    analysisShown: [],
    endingAvailable: false,
    endingHintSeen: false,
    endingsSeen: [],
    xpMultiplier: 1,
    lastPlayerLevel: 1,
    lastRewardedLevel: 1,
    news: [],
    seenPlayerLevel: 1,
    shifts: { ...DEFAULT_SHIFTS },
    lootboxLastClaim: 0,
    lastSaveTime: Date.now(),
    passiveIncomePerSecond: calculatePassiveIncome(getIncomeSources({
      skills: DEFAULT_SKILLS,
      branchChoices: DEFAULT_BRANCH_CHOICES,
      shifts: DEFAULT_SHIFTS,
      staffUpgrades: {},
      masterUpgrades: {},
      staffDebuffs: {},
      xpMoney: 0,
      endingsSeen: [],
    })),
    timeToEvent: Date.now(),
    staffUpgrades: {},
    shareRewardClaimed: false,
    masterUpgrades: {},
    tierUnlocksSeen: [],
    equipmentUnlocksSeen: [],
    shiftExpansionSeen: [],
    achievements: {},
    boostActiveUntil: 0,
    boostCooldownEndsAt: 0,
    stats: { ...DEFAULT_PLAYER_STATS },
    actingManager: migrateActingManager(null),
    actingSeenLevel: 1,
    introSeen: false,
    firstShiftIntroSeen: false,
    firstShiftOfferSeen: false,
    firstStaffHintSeen: false,
    firstShiftAssignSeen: false,
    legendaryStories: {},
    staffDebuffs: {},
    staffRestUntil: {},
    actingContract: createDefaultActingContract(),
    }
}

/**
 * Сохраняет состояние в очередной слот кольца. Если запись не удалась
 * (например, переполнение localStorage), пробуем основной ключ — прогресс
 * не должен пропадать из-за одного сбоя.
 */
function saveState(): void {
  const serialized = JSON.stringify(state)
  const key = SAVE_SLOT_KEYS[nextSaveSlot]

  try {
    localStorage.setItem(key, serialized)
    nextSaveSlot = (nextSaveSlot + 1) % SAVE_SLOT_KEYS.length
  } catch (error) {
    console.error(`Не удалось сохранить игру в слот «${key}»`, error)
    try {
      localStorage.setItem(STORAGE_KEY, serialized)
    } catch (fallbackError) {
      console.error('Не удалось сохранить игру даже в основной слот', fallbackError)
    }
  }
}

/**
 * Проверяет все ачивки и разблокирует новые.
 * О новых достижениях И.О. пишет сообщение в новости.
 * Новости добавляем напрямую в state: addNewsItem вызвал бы updateState
 * и повторный заход в эту же функцию.
 */
function checkAchievements(): void {
  const current = state.achievements
  const unlocked = achievements.filter((ach) => {
    if (current[ach.id] === 'unlocked') return false
    if (!ach.check(state)) return false
    current[ach.id] = 'unlocked'
    return true
  })
  if (unlocked.length === 0) return

  // При обычной игре достижения открываются по одному; пачка возможна
  // только после обновления на старом сейве — тогда шлём одно сводное сообщение.
  let description: string
  if (unlocked.length === 1) {
    const ach = unlocked[0]
    description = `Получено новое достижение «${ach.title}». ${ach.description}`
  } else {
    const titles = unlocked.slice(0, 5).map((ach) => `«${ach.title}»`).join(', ')
    const rest = unlocked.length - 5
    description = `Получено сразу ${unlocked.length} новых достижений: ${titles}${rest > 0 ? ` и ещё ${rest}` : ''}.`
  }

  state = {
    ...state,
    achievements: { ...current },
    news: [
      ...state.news,
      createNewsItem({
        kind: 'achievement',
        title: 'Новое достижение',
        description,
        amount: 0,
      }),
    ],
  }
}

export function updateState(partial: Partial<AppState>): void {
  // Сохраняем старые значения ДО обновления
  const oldMoney = state.money
  const oldLevel = levelFromXp(state.xpMoney)

  if (partial.settings) {
    state = { ...state, settings: { ...state.settings, ...partial.settings } }
  } else {
    state = { ...state, ...partial }
  }

  // Авто-инкремент xpMoney: разница money → xpMoney.
  // Множитель опыта растёт за каждый пройденный склад (см. beginNewWarehouse).
  if (state.money > oldMoney) {
    const xpMultiplier = state.xpMultiplier || 1
    state.xpMoney += (state.money - oldMoney) * xpMultiplier
  }

  // Проверка повышения уровня (для лутбоксов)
  const newLevel = levelFromXp(state.xpMoney)
  if (newLevel > oldLevel) {
    state.lastPlayerLevel = newLevel
  }

  // Проверка ачивок
  checkAchievements()

  // Всегда округляем money и passiveIncomePerSecond до сотых при сохранении
  state.money = roundToCents(state.money)
  state.passiveIncomePerSecond = roundToCents(state.passiveIncomePerSecond)

  saveState()
  notify()
}

export function subscribe(listener: (state: AppState) => void): () => void {
  listeners.add(listener)
  listener(state)
  return () => {
    listeners.delete(listener)
  }
}

export function getState(): AppState {
  return state
}

/**
 * Заменяет состояние на загруженное из облака: те же миграции, что при обычной
 * загрузке, но lastSaveTime сохраняется из сейва (по нему считаются оффлайн-доходы).
 */
export function applyRemoteState(remote: Partial<AppState>): void {
  state = { ...normalizeState(remote), lastSaveTime: remote.lastSaveTime ?? Date.now() }
  // Следующая запись пойдёт в слот после текущего — старые копии не затрём
  nextSaveSlot = (nextSaveSlot + 1) % SAVE_SLOT_KEYS.length
  saveState()
  notify()
}

/**
 * Сброс прогресса игры («Начать заново» в финальном окне анализа).
 * Обнуляется всё: деньги, XP, уровни отделов, выборы веток, смены, инвентарь,
 * новости и лутбоксы. Сохраняются только ачивки и настройки интерфейса.
 */
export function resetProgress(): void {
  state = {
    ...createDefaultState(),
    settings: { ...state.settings },
    achievements: { ...state.achievements },
    endingsSeen: [...state.endingsSeen],
    // Сюжеты легендарных сотрудников — одноразовые: после сброса не повторяются
    legendaryStories: { ...state.legendaryStories },
  }
  saveState()
  notify()
}

// ==================== ЭКСПОРТ / ИМПОРТ СЕЙВА ====================

/** Метка формата файла: по ней узнаём свой сейв при импорте */
const SAVE_FILE_FORMAT = 'toolhouse-save'
const SAVE_FILE_VERSION = 1

export interface SaveFilePayload {
  format: string
  version: number
  exportedAt: string
  state: AppState
}

/** Сериализует текущий прогресс для скачивания в файл */
export function serializeSave(): string {
  const payload: SaveFilePayload = {
    format: SAVE_FILE_FORMAT,
    version: SAVE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    state,
  }
  return JSON.stringify(payload, null, 2)
}

/** Имя файла сейва с датой: toolhouse-save-2026-12-06.json */
export function getSaveFileName(): string {
  const date = new Date().toISOString().slice(0, 10)
  return `toolhouse-save-${date}.json`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Проверяет, что объект похож на сейв, а не на случайный JSON.
 * Без проверки импорт мусора молча обнулил бы прогресс.
 */
function isSaveLike(data: unknown): data is Partial<AppState> {
  if (!isRecord(data)) return false
  return (
    typeof data.money === 'number' ||
    typeof data.xpMoney === 'number' ||
    typeof data.clicks === 'number' ||
    isRecord(data.shifts) ||
    isRecord(data.shop) ||
    isRecord(data.inventory)
  )
}

/**
 * Загружает сейв из JSON-файла, прогоняя его через те же миграции, что и обычная загрузка.
 * Бросает Error с понятным текстом, если файл не подходит.
 */
export function importSaveFromJson(raw: string): void {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('Файл повреждён: это не JSON')
  }

  // Поддерживаем и файл экспорта, и «сырой» сейв без обёртки
  const candidate = isRecord(data) && isRecord(data.state) ? data.state : data
  if (!isSaveLike(candidate)) {
    throw new Error('Файл не похож на сохранение ToolHouse')
  }

  // lastSaveTime = сейчас: импортированный сейв должен выиграть у локальных копий при перезапуске
  state = { ...normalizeState(candidate), lastSaveTime: Date.now() }
  saveState()
  notify()
}

/**
 * Удаляет прогресс игрока из localStorage: все слоты автосейва и старые ключи.
 * Само состояние в памяти не трогаем — экран перезагружается сразу после вызова,
 * и игра стартует с чистого листа.
 */
export function deleteSaveData(): void {
  for (const key of [...SAVE_SLOT_KEYS, ...OLD_KEYS]) {
    try {
      localStorage.removeItem(key)
    } catch { /* ignore */ }
  }
}

/** Сколько опыта сверх обычного даёт каждый пройденный склад */
const NEW_WAREHOUSE_XP_BONUS = 1.1

/** Сколько сотрудников переезжает на новый склад (приоритет — легендарные) */
const CARRIED_DRIVERS_LIMIT = 4
const CARRIED_PICKERS_LIMIT = 5

/** Ключи смен в порядке покупки */
const SHIFT_KEYS = ['first', 'second', 'third', 'fourth'] as const

/** Карта сотрудников по ID для быстрого поиска легендарности */
const staffById = new Map(staffList.map((staff) => [staff.id, staff]))

/** ID сотрудника из элемента смены (старый формат хранит просто строку) */
function shiftStaffId(member: ShiftStaff | string): string {
  return typeof member === 'string' ? member : member.id
}

/**
 * Все сотрудники, которые есть у игрока: в инвентаре и в любой из смен.
 * Именно из них выбираются те, кто переедет на новый склад.
 */
function collectOwnedStaff(): { drivers: string[]; pickers: string[] } {
  // Массивы, а не Set: одинаковые ID — это разные копии сотрудника
  const drivers: string[] = [...state.inventory.staff.reachTruckDrivers]
  const pickers: string[] = [...state.inventory.staff.pickers]

  for (const key of SHIFT_KEYS) {
    const personnel = state.shifts[key].personnel
    for (const member of personnel.reachTruckDrivers) drivers.push(shiftStaffId(member))
    for (const member of personnel.pickers) pickers.push(shiftStaffId(member))
  }

  return { drivers, pickers }
}

/**
 * Выбирает сотрудников для переезда: все легендарные (стартовая лига 4+)
 * переезжают без ограничений, остальные — в пределах лимита.
 */
function pickCarriedStaff(ids: string[], limit: number): string[] {
  const legendary: string[] = []
  const regular: string[] = []

  for (const id of ids) {
    const staff = staffById.get(id)
    if (staff?.startTier && staff.startTier >= 4) legendary.push(id)
    else regular.push(id)
  }

  // Легендарные не входят в лимит: он ограничивает только обычных сотрудников
  const regularLimit = Math.max(0, limit - legendary.length)
  return [...legendary, ...regular.slice(0, regularLimit)]
}

/**
 * Вся техника, которой владеет игрок: лежит в инвентаре или закреплена
 * за сотрудником в любой из смен. При переезде она возвращается в инвентарь.
 */
function collectOwnedTechnique(): { reachTrucks: string[]; orderPickers: string[] } {
  // Массивы, а не Set: техника может лежать стопкой из одинаковых ID
  const reachTrucks: string[] = [...state.inventory.equipment.reachTrucks]
  const orderPickers: string[] = [...state.inventory.equipment.orderPickers]

  for (const key of SHIFT_KEYS) {
    const personnel = state.shifts[key].personnel
    for (const member of [...personnel.reachTruckDrivers, ...personnel.pickers]) {
      if (typeof member === 'string') continue
      const technique = member.slots.technique
      if (!technique) continue
      if (technique.startsWith('orderpicker_')) orderPickers.push(technique)
      else if (technique.startsWith('reachtruck_eq_')) reachTrucks.push(technique)
    }
  }

  return { reachTrucks, orderPickers }
}

/**
 * Всё снаряжение, которым владеет игрок: лежит в инвентаре или надето на кого-то
 * в любой из смен. При переезде оно возвращается в инвентарь.
 */
function collectOwnedRigging(): string[] {
  // Массивы, а не Set: снаряжение тоже может лежать стопкой одинаковых ID
  const ids: string[] = [...(state.inventory.rigging ?? [])]

  for (const key of SHIFT_KEYS) {
    const personnel = state.shifts[key].personnel
    for (const member of [...personnel.reachTruckDrivers, ...personnel.pickers]) {
      if (typeof member === 'string') continue
      for (const slot of [member.slots.headdress, member.slots.uniform, member.slots.tool]) {
        if (slot) ids.push(slot)
      }
    }
  }

  return ids
}

/** Смена с указанным мастером и пустым персоналом */
function createEmptyShift(masterId: string, isActive: boolean, cost: number): ShiftsState[keyof ShiftsState] {
  return {
    isActive,
    personnel: { master: masterId, reachTruckDrivers: [], pickers: [] },
    cost,
  }
}

/**
 * Переезд на новый склад после концовки.
 * Сбрасываются деньги, опыт, отделы, смены и прокачка, но сохраняются:
 * настройки, ачивки, открытые концовки, прогресс И.О., множитель опыта,
 * а также сводная статистика за всё время (отчёт И.О.) и счётчик кликов.
 * Все легендарные сотрудники переезжают обязательно, остальные — в пределах лимита;
 * прокачка квалификации переехавших сотрудников сохраняется.
 * Вся техника и снаряжение (из инвентаря и со смен, включая все копии) переезжают
 * в инвентарь, первая смена сразу открыта.
 */
export function beginNewWarehouse(): void {
  const carried = collectOwnedStaff()
  const carriedDrivers = pickCarriedStaff(carried.drivers, CARRIED_DRIVERS_LIMIT)
  const carriedPickers = pickCarriedStaff(carried.pickers, CARRIED_PICKERS_LIMIT)
  const rigging = collectOwnedRigging()
  const technique = collectOwnedTechnique()
  const xpMultiplier = Math.round((state.xpMultiplier || 1) * NEW_WAREHOUSE_XP_BONUS * 100) / 100

  // Прокачка квалификации переезжает вместе с сотрудниками
  const carriedIds = new Set([...carriedDrivers, ...carriedPickers])
  const staffUpgrades: StaffUpgrades = {}
  for (const id of carriedIds) {
    const progress = state.staffUpgrades?.[id]
    if (progress) staffUpgrades[id] = { ...progress }
  }

  state = {
    ...createDefaultState(),
    settings: { ...state.settings },
    achievements: { ...state.achievements },
    endingsSeen: [...state.endingsSeen],
    // Прогресс И.О. не сгорает — она продолжает прокачиваться на новом складе
    actingManager: {
      ...state.actingManager,
      branches: { ...state.actingManager.branches },
      tokenUpgrades: { ...state.actingManager.tokenUpgrades },
    },
    actingSeenLevel: state.actingSeenLevel,
    xpMultiplier,
    staffUpgrades,
    // Бонус за приглашение не выдаём повторно
    shareRewardClaimed: state.shareRewardClaimed,
    inventory: {
      staff: {
        reachTruckDrivers: carriedDrivers,
        pickers: carriedPickers,
      },
      equipment: { reachTrucks: technique.reachTrucks, orderPickers: technique.orderPickers },
      rigging,
      tokens: [...(state.inventory.tokens ?? [])],
    },
    shifts: {
      first: createEmptyShift('master_01', true, SHIFT_CONFIGS[0].price),
      second: createEmptyShift('master_02', false, SHIFT_CONFIGS[1].price),
      third: createEmptyShift('master_03', false, SHIFT_CONFIGS[2].price),
      fourth: createEmptyShift('master_04', false, SHIFT_CONFIGS[3].price),
    },
    // Прощание И.О. и есть вводная нового склада — стартовые обучающие окна
    // повторно не показываем: игрок уже знаком с механиками
    introSeen: true,
    firstShiftIntroSeen: true,
    firstShiftOfferSeen: true,
    firstStaffHintSeen: true,
    firstShiftAssignSeen: true,
    // Сюжеты легендарных сотрудников — одноразовые: на новом складе не повторяются
    legendaryStories: { ...state.legendaryStories },
    // Статистика в отчёте И.О. — за всё время, переезд её не обнуляет
    stats: { ...state.stats },
    clicks: state.clicks,
  }

  // Проверяем ачивки сразу: переезд на новый склад может открыть «Феникса»
  checkAchievements()
  saveState()
  notify()
}

/** Помечает концовку открытой (для счётчика собранных финалов) */
export function markEndingSeen(course: EndingCourse): void {
  if (state.endingsSeen.includes(course)) return
  updateState({ endingsSeen: [...state.endingsSeen, course] })
}

/** Создаёт новость с уникальным идентификатором */
function createNewsItem(item: Omit<NewsItem, 'id'>): NewsItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...item,
  }
}

/** Добавляет новость о произошедшем событии (деньги по событию уже применены) */
export function addNewsItem(item: Omit<NewsItem, 'id'>): void {
  updateState({ news: [...state.news, createNewsItem(item)] })
}

/** Помечает новости прочитанными — удаляет их по идентификаторам */
export function markNewsRead(ids: string[]): void {
  if (ids.length === 0) return
  const idSet = new Set(ids)
  updateState({ news: state.news.filter((newsItem) => !idSet.has(newsItem.id)) })
}

/** Помечает текущий уровень игрока как «увиденный» (гасит индикатор) */
export function markPlayerLevelSeen(): void {
  const currentLevel = levelFromXp(state.xpMoney)
  if (currentLevel > state.seenPlayerLevel) {
    updateState({ seenPlayerLevel: currentLevel })
  }
}

/** Помечает текущий уровень И.О. как «увиденный» (гасит индикатор на кнопке) */
export function markActingLevelSeen(): void {
  if (state.actingManager.level > state.actingSeenLevel) {
    updateState({ actingSeenLevel: state.actingManager.level })
  }
}

/** Помечает стартовое приветствие И.О. показанным */
export function markIntroSeen(): void {
  if (!state.introSeen) {
    updateState({ introSeen: true })
  }
}

export function markFirstShiftIntroSeen(): void {
  if (!state.firstShiftIntroSeen) {
    updateState({ firstShiftIntroSeen: true })
  }
}

/** Отмечает, что окно «хватает денег на первую смену» уже показывалось */
export function markFirstShiftOfferSeen(): void {
  if (!state.firstShiftOfferSeen) {
    updateState({ firstShiftOfferSeen: true })
  }
}

/** Отмечает, что подсказка о найме первого сотрудника уже показывалась */
export function markFirstStaffHintSeen(): void {
  if (!state.firstStaffHintSeen) {
    updateState({ firstStaffHintSeen: true })
  }
}

/** Отмечает, что финальное окно обучения после распределения сотрудника показано */
export function markFirstShiftAssignSeen(): void {
  if (!state.firstShiftAssignSeen) {
    updateState({ firstShiftAssignSeen: true })
  }
}

function notify(): void {
  listeners.forEach((listener) => listener(state))
}

state = loadState()

// Сразу сохраняем загруженное/мигрированное состояние, чтобы актуальный ключ
// всегда присутствовал в localStorage (в т.ч. после миграции из старых ключей).
saveState()

// ==================== ОФФЛАЙН ДОХОД ====================

let saveIntervalId: number | null = null

export interface OfflineIncomeInfo {
  /** Сколько денег начислить */
  amount: number
  /** Время отсутствия больше потолка — начислили только за доступное время */
  capped: boolean
  /** Фактическое время отсутствия в миллисекундах */
  offlineMs: number
  /** Добытые за оффлайн жетоны */
  tokens: TokenId[]
  /** Остаток времени до следующего жетона после начисления */
  tokenProgressMs: number
  /** Сколько опыта получит И.О. (равно начисленному оффлайн-доходу) */
  actingXpGained: number
}

/**
 * Вычисляет оффлайн-доход, жетоны и опыт И.О. за время отсутствия.
 * Доля дохода и потолок времени зависят от навыков И.О.
 */
export function calculateOfflineIncome(): OfflineIncomeInfo {
  const acting = state.actingManager
  const rate = getActingOfflineRate(acting.branches.performance)
  const durationMs = getActingOfflineDurationMs(acting.branches.duration)

  // Перевод часов назад не должен давать отрицательный оффлайн
  const offlineMs = Math.max(0, Date.now() - state.lastSaveTime)
  const effectiveDiffMs = Math.min(offlineMs, durationMs)
  const secondsOffline = effectiveDiffMs / 1000
  const amount = Math.floor(secondsOffline * state.passiveIncomePerSecond * rate)

  // Жетоны: накапливаем остаток времени, чтобы короткие заходы тоже шли в счёт.
  // За час происходит фиксированное число розыгрышей, каждый с шансом дать жетон.
  const drawsPerHour = getActingTokenDrawsPerHour(acting.tokenUpgrades.frequency)
  let tokenProgressMs = acting.tokenProgressMs
  let tokens: TokenId[] = []

  if (drawsPerHour > 0) {
    const intervalMs = 3_600_000 / drawsPerHour
    const totalMs = tokenProgressMs + effectiveDiffMs
    const count = Math.floor(totalMs / intervalMs)
    tokenProgressMs = totalMs - count * intervalMs
    tokens = rollActingTokens(
      count,
      getActingTokenChance(acting.tokenUpgrades.chance),
      getActingTokenDistribution(acting.tokenUpgrades.value),
    )
  }

  return {
    amount,
    capped: offlineMs > durationMs,
    offlineMs,
    tokens,
    tokenProgressMs,
    actingXpGained: amount,
  }
}

/**
 * Начисляет оффлайн-доход: деньги, жетоны и опыт И.О.
 * Всегда сдвигает время последнего сохранения, даже при нулевом доходе,
 * иначе оффлайн копился бы повторно.
 */
export function applyOfflineIncome(info: OfflineIncomeInfo): void {
  const acting = state.actingManager
  const xp = acting.xp + info.actingXpGained

  const inventory = info.tokens.length > 0
    ? { ...state.inventory, tokens: [...(state.inventory.tokens ?? []), ...info.tokens] }
    : state.inventory

  updateState({
    money: state.money + info.amount,
    inventory,
    lastSaveTime: Date.now(),
    actingManager: {
      ...acting,
      xp,
      level: actingLevelFromXp(xp),
      tokensCollected: acting.tokensCollected + info.tokens.length,
      tokenProgressMs: info.tokenProgressMs,
    },
  })
}

/** Запускает периодическое сохранение времени (каждые 10 сек) */
export function startPassiveIncomeTracking(): void {
  if (saveIntervalId !== null) return
  saveIntervalId = setInterval(() => {
    updateState({ lastSaveTime: Date.now() })
  }, 10000)
}

/** Останавливает таймер и сохраняет актуальное время */
export function stopPassiveIncomeTracking(): void {
  if (saveIntervalId !== null) {
    clearInterval(saveIntervalId)
    saveIntervalId = null
    updateState({ lastSaveTime: Date.now() })
  }
}

// ==================== БОНУС ЗА ПРИГЛАШЕНИЕ ====================

/** Награда за нажатие кнопки «Поделиться» */
const SHARE_REWARD_AMOUNT = 10000

/** Начисляет бонус за приглашение (одноразово) и возвращает true, если начислено */
export function claimShareReward(): boolean {
  if (state.shareRewardClaimed) return false
  updateState({ shareRewardClaimed: true, money: state.money + SHARE_REWARD_AMOUNT })
  return true
}

/** Возвращает размер бонуса за приглашение */
export function getShareRewardAmount(): number {
  return SHARE_REWARD_AMOUNT
}
