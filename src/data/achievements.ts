import type { AchievementDef } from '../types/achievements.ts'
import type { AppState } from '../state/state.ts'
import type { SkillPath, BranchChoiceKey } from '../types/skills.ts'
import type { ShiftStaff } from '../types/equipment.ts'
import { LEGENDARY_SETS, type LegendarySet } from './legendarySets.ts'
import { BAD_ENDING_COURSES, type EndingCourse } from './skillAnalysis.ts'
import { ACTING_MAX_LEVEL } from './actingManager.ts'
import { RUST_STORY_STAFF_ID } from './legendaryStoryRust.ts'
import { WITCHER_STORY_STAFF_ID } from './legendaryStoryWitcher.ts'
import { ISAAK_STORY_STAFF_ID } from './legendaryStoryIsaak.ts'
import { TERMINATOR_STORY_STAFF_ID } from './legendaryStoryTerminator.ts'
import { WALTER_STORY_STAFF_ID } from './legendaryStoryWalter.ts'
import { STRELOK_STORY_STAFF_ID } from './legendaryStoryStrelok.ts'
import { RICK_STORY_STAFF_ID } from './legendaryStoryRick.ts'
import { DOOM_SLAYER_STORY_STAFF_ID } from './legendaryStoryDoom.ts'
import { JACK_STORY_STAFF_ID } from './legendaryStoryJack.ts'
import { JOHN_WICK_STORY_STAFF_ID } from './legendaryStoryWick.ts'
import { RAMBO_STORY_STAFF_ID } from './legendaryStoryRambo.ts'
import { isFullLegendarySetWorn } from '../utils/legendarySets.ts'

// ==================== Уровень игрока ====================
function getPlayerLevel(state: AppState): number {
  return state.lastPlayerLevel
}

// ==================== Режим (liberal vs totalitarian) ====================
const REGIME_BRANCH_LEVELS: BranchChoiceKey[] = [
  'hr-3', 'hr-5', 'hr-7', 'hr-9', 'hr-10',
  'it-3', 'it-5', 'it-7', 'it-9', 'it-10',
  'laborProt-3', 'laborProt-5', 'laborProt-7', 'laborProt-9', 'laborProt-10',
  'security-3', 'security-5', 'security-7', 'security-9', 'security-10',
] as const

/** Сколько liberal веток выбрано */
function countRegimeBranches(state: AppState, path: SkillPath): number {
  let count = 0
  for (const key of REGIME_BRANCH_LEVELS) {
    if (state.branchChoices[key] === path) count++
  }
  return count
}

/** Абсолютный парagon: все 20 веток liberal */
function isRegimeAbsoluteParagon(state: AppState): boolean {
  return countRegimeBranches(state, 'liberal') >= REGIME_BRANCH_LEVELS.length
}

/** Абсолютный ренегейд: все 20 веток totalitarian */
function isRegimeAbsoluteRenegade(state: AppState): boolean {
  return countRegimeBranches(state, 'totalitarian') >= REGIME_BRANCH_LEVELS.length
}

/** Доминирует liberal: больше половины веток */
function isRegimeParagon(state: AppState): boolean {
  return countRegimeBranches(state, 'liberal') > REGIME_BRANCH_LEVELS.length / 2
}

/** Доминирует totalitarian: больше половины веток */
function isRegimeRenegade(state: AppState): boolean {
  return countRegimeBranches(state, 'totalitarian') > REGIME_BRANCH_LEVELS.length / 2
}

/** Баланс: нет доминирующей ветки */
function isRegimeBalanced(state: AppState): boolean {
  return !isRegimeParagon(state) && !isRegimeRenegade(state)
}

/**
 * Выбраны ли все развилки оси. К моменту концовки (финальный гейт) выбраны все,
 * а в начале игры и после переезда на новый склад branchChoices пуст —
 * без этой проверки нейтральные ачивки открывались бы сразу.
 */
function areAllBranchesChosen(state: AppState, levels: BranchChoiceKey[]): boolean {
  return levels.every((key) => state.branchChoices[key] !== undefined)
}

// ==================== Бизнес (legal vs dark) ====================
const BUSINESS_BRANCH_LEVELS: BranchChoiceKey[] = [
  'accounting-3', 'accounting-5', 'accounting-7', 'accounting-9', 'accounting-10',
  'marketing-3', 'marketing-5', 'marketing-7', 'marketing-9',
] as const

function countBusinessBranches(state: AppState, path: SkillPath): number {
  let count = 0
  for (const key of BUSINESS_BRANCH_LEVELS) {
    if (state.branchChoices[key] === path) count++
  }
  return count
}

function isBusinessAbsoluteLegal(state: AppState): boolean {
  return countBusinessBranches(state, 'legal') >= BUSINESS_BRANCH_LEVELS.length
}

function isBusinessAbsoluteDark(state: AppState): boolean {
  return countBusinessBranches(state, 'dark') >= BUSINESS_BRANCH_LEVELS.length
}

function isBusinessLegal(state: AppState): boolean {
  return countBusinessBranches(state, 'legal') > BUSINESS_BRANCH_LEVELS.length / 2
}

function isBusinessDark(state: AppState): boolean {
  return countBusinessBranches(state, 'dark') > BUSINESS_BRANCH_LEVELS.length / 2
}

// ==================== Кросс-ачивки ====================

/** Утопия: все 6 отделов на максимуме с ветками liberal/legal */
function isUtopia(state: AppState): boolean {
  return (
    state.skills.accounting >= 10 && state.branchChoices['accounting-10'] === 'legal' &&
    state.skills.marketing >= 10 && state.branchChoices['marketing-10'] === 'legal' &&
    state.skills.hr >= 10 && state.branchChoices['hr-10'] === 'liberal' &&
    state.skills.it >= 10 && state.branchChoices['it-10'] === 'liberal' &&
    state.skills.laborProt >= 10 && state.branchChoices['laborProt-10'] === 'liberal' &&
    state.skills.security >= 10 && state.branchChoices['security-10'] === 'liberal'
  )
}

/** Антиутопия: все 6 отделов на максимуме с ветками totalitarian */
function isDystopia(state: AppState): boolean {
  return (
    state.skills.accounting >= 10 && state.branchChoices['accounting-3'] === 'dark' && state.skills.accounting >= 10 &&
    state.skills.marketing >= 10 && state.branchChoices['marketing-10'] === 'dark' &&
    state.skills.hr >= 10 && state.branchChoices['hr-10'] === 'totalitarian' &&
    state.skills.it >= 10 && state.branchChoices['it-10'] === 'totalitarian' &&
    state.skills.laborProt >= 10 && state.branchChoices['laborProt-10'] === 'totalitarian' &&
    state.skills.security >= 10 && state.branchChoices['security-10'] === 'totalitarian'
  )
}

/** Честная империя: accounting + marketing на legal, уровень 10 */
function isHonestEmpire(state: AppState): boolean {
  return (
    state.skills.accounting >= 10 && state.branchChoices['accounting-10'] === 'legal' &&
    state.skills.marketing >= 10 && state.branchChoices['marketing-10'] === 'legal'
  )
}

/** Финансовая пирамида: accounting + marketing на dark, уровень 10 */
function isFinancialPyramid(state: AppState): boolean {
  return (
    state.skills.accounting >= 10 && state.branchChoices['accounting-10'] === 'dark' &&
    state.skills.marketing >= 10 && state.branchChoices['marketing-10'] === 'dark'
  )
}

/** Большой брат: it.5 totalitarian + security.5 totalitarian + hr.7 totalitarian */
function isBigBrother(state: AppState): boolean {
  return (
    state.skills.it >= 5 && state.branchChoices['it-5'] === 'totalitarian' &&
    state.skills.security >= 5 && state.branchChoices['security-5'] === 'totalitarian' &&
    state.skills.hr >= 7 && state.branchChoices['hr-7'] === 'totalitarian'
  )
}

/** Цифровая тюрьма: it.3 totalitarian + it.9 totalitarian + security.3 totalitarian */
function isDigitalPrison(state: AppState): boolean {
  return (
    state.skills.it >= 3 && state.branchChoices['it-3'] === 'totalitarian' &&
    state.skills.it >= 9 && state.branchChoices['it-9'] === 'totalitarian' &&
    state.skills.security >= 3 && state.branchChoices['security-3'] === 'totalitarian'
  )
}

/** Паноптикум: it.10 totalitarian + security.10 totalitarian + hr.10 totalitarian */
function isPanopticon(state: AppState): boolean {
  return (
    state.skills.it >= 10 && state.branchChoices['it-10'] === 'totalitarian' &&
    state.skills.security >= 10 && state.branchChoices['security-10'] === 'totalitarian' &&
    state.skills.hr >= 10 && state.branchChoices['hr-10'] === 'totalitarian'
  )
}

/** Стеклянный замок: it.3 liberal + security.5 liberal + hr.7 liberal */
function isGlassOffice(state: AppState): boolean {
  return (
    state.skills.it >= 3 && state.branchChoices['it-3'] === 'liberal' &&
    state.skills.security >= 5 && state.branchChoices['security-5'] === 'liberal' &&
    state.skills.hr >= 7 && state.branchChoices['hr-7'] === 'liberal'
  )
}

/** Свободная корпорация: it.7 liberal + hr.9 liberal + security.9 liberal */
function isFreeCorporation(state: AppState): boolean {
  return (
    state.skills.it >= 7 && state.branchChoices['it-7'] === 'liberal' &&
    state.skills.hr >= 9 && state.branchChoices['hr-9'] === 'liberal' &&
    state.skills.security >= 9 && state.branchChoices['security-9'] === 'liberal'
  )
}

/** Теневой оффшор: accounting.3 dark + it.6 */
function isShadowOffshore(state: AppState): boolean {
  return (
    state.skills.accounting >= 3 && state.branchChoices['accounting-3'] === 'dark' &&
    state.skills.it >= 6
  )
}

/** Скандал: accounting.7 dark + marketing.3 dark */
function isScandal(state: AppState): boolean {
  return (
    state.skills.accounting >= 7 && state.branchChoices['accounting-7'] === 'dark' &&
    state.skills.marketing >= 3 && state.branchChoices['marketing-3'] === 'dark'
  )
}

/** Двойное дно: marketing.3 legal + accounting.3 dark */
function isDoubleBottom(state: AppState): boolean {
  return (
    state.skills.marketing >= 3 && state.branchChoices['marketing-3'] === 'legal' &&
    state.skills.accounting >= 3 && state.branchChoices['accounting-3'] === 'dark'
  )
}

/** Профсоюз: hr.3 liberal + laborProt.9 liberal + security.9 liberal */
function isTradeUnion(state: AppState): boolean {
  return (
    state.skills.hr >= 3 && state.branchChoices['hr-3'] === 'liberal' &&
    state.skills.laborProt >= 9 && state.branchChoices['laborProt-9'] === 'liberal' &&
    state.skills.security >= 9 && state.branchChoices['security-9'] === 'liberal'
  )
}

/** Конвейер: hr.3 totalitarian + laborProt.5 totalitarian + security.7 totalitarian */
function isConveyor(state: AppState): boolean {
  return (
    state.skills.hr >= 3 && state.branchChoices['hr-3'] === 'totalitarian' &&
    state.skills.laborProt >= 5 && state.branchChoices['laborProt-5'] === 'totalitarian' &&
    state.skills.security >= 7 && state.branchChoices['security-7'] === 'totalitarian'
  )
}

/** Кнут и пряник: hr.5 totalitarian + laborProt.9 liberal */
function isCarrotAndStick(state: AppState): boolean {
  return (
    state.skills.hr >= 5 && state.branchChoices['hr-5'] === 'totalitarian' &&
    state.skills.laborProt >= 9 && state.branchChoices['laborProt-9'] === 'liberal'
  )
}

/** Умный склад: it.2 + security.6 + repair.8 */
function isSmartWarehouse(state: AppState): boolean {
  return (
    state.skills.it >= 2 &&
    state.skills.security >= 6 &&
    state.skills.repair >= 8
  )
}

/** Тотальная автоматизация: accounting.8 + it.8 + repair.10 */
function isTotalAutomation(state: AppState): boolean {
  return (
    state.skills.accounting >= 8 &&
    state.skills.it >= 8 &&
    state.skills.repair >= 10
  )
}

/** Кризис-менеджмент: security.8 + laborProt.4 + repair.7 */
function isCrisisManagement(state: AppState): boolean {
  return (
    state.skills.security >= 8 &&
    state.skills.laborProt >= 4 &&
    state.skills.repair >= 7
  )
}

/** Синергия ИИ: it.9 liberal + laborProt.7 liberal + marketing.9 legal */
function isAiSynergy(state: AppState): boolean {
  return (
    state.skills.it >= 9 && state.branchChoices['it-9'] === 'liberal' &&
    state.skills.laborProt >= 7 && state.branchChoices['laborProt-7'] === 'liberal' &&
    state.skills.marketing >= 9 && state.branchChoices['marketing-9'] === 'legal'
  )
}

/** ИИ-надзиратель: it.9 totalitarian + laborProt.7 totalitarian + marketing.9 dark */
function isAiOverseer(state: AppState): boolean {
  return (
    state.skills.it >= 9 && state.branchChoices['it-9'] === 'totalitarian' &&
    state.skills.laborProt >= 7 && state.branchChoices['laborProt-7'] === 'totalitarian' &&
    state.skills.marketing >= 9 && state.branchChoices['marketing-9'] === 'dark'
  )
}

/** Корпоративный университет: hr.8 + it.5 liberal + laborProt.1 */
function isCorporateUniversity(state: AppState): boolean {
  return (
    state.skills.hr >= 8 &&
    state.skills.it >= 5 && state.branchChoices['it-5'] === 'liberal' &&
    state.skills.laborProt >= 1
  )
}

// ==================== Легендарные сотрудники ====================

/**
 * Надет ли на легендарного сотрудника в любой смене его полный персонажный комплект.
 * Сотрудник ищется по id, условие комплекта — общее с бонусом к KPI (utils/legendarySets.ts).
 */
function isLegendarySetWorn(state: AppState, set: LegendarySet): boolean {
  for (const key of ['first', 'second', 'third', 'fourth'] as const) {
    const personnel = state.shifts[key].personnel
    for (const list of [personnel.reachTruckDrivers, personnel.pickers]) {
      for (const member of list) {
        // Старые сейвы могли хранить сотрудника строкой без слотов
        if (typeof member === 'string') continue
        if (member.id !== set.staffId) continue
        if (isFullLegendarySetWorn(member)) return true
      }
    }
  }
  return false
}

// ==================== Тематические смены ====================

const SHIFT_KEYS = ['first', 'second', 'third', 'fourth'] as const

/** Все сотрудники одной смены (водители + сборщики), старый формат-строка пропускается */
function getShiftMembers(state: AppState, key: (typeof SHIFT_KEYS)[number]): ShiftStaff[] {
  const personnel = state.shifts[key].personnel
  return [...personnel.reachTruckDrivers, ...personnel.pickers].filter(
    (member): member is ShiftStaff => typeof member !== 'string',
  )
}

/** Есть ли смена, в которой стоят все указанные сотрудники */
function isAllInSameShift(state: AppState, staffIds: string[]): boolean {
  return SHIFT_KEYS.some((key) => {
    const ids = getShiftMembers(state, key).map((member) => member.id)
    return staffIds.every((id) => ids.includes(id))
  })
}

/** Надет ли указанному сотруднику в смене этот головной убор */
function isHeaddressWorn(state: AppState, staffId: string, headdressId: string): boolean {
  return SHIFT_KEYS.some((key) =>
    getShiftMembers(state, key).some(
      (member) => member.id === staffId && member.slots.headdress === headdressId,
    ),
  )
}

/** Надет ли хоть на кого-то из смены указанный комплект: головной убор + одежда */
function isOutfitWorn(state: AppState, headdressId: string, uniformId: string): boolean {
  return SHIFT_KEYS.some((key) =>
    getShiftMembers(state, key).some(
      (member) =>
        member.slots.headdress === headdressId && member.slots.uniform === uniformId,
    ),
  )
}

// ==================== КОНЦОВКИ ====================

/** Получена ли указанная концовка (хотя бы раз) */
function hasEnding(state: AppState, course: EndingCourse): boolean {
  return state.endingsSeen.includes(course)
}

/**
 * Феникс: получена одна из плохих концовок и начат новый цикл на новом складе.
 * Признак нового цикла — множитель опыта вырос (см. beginNewWarehouse).
 */
function isPhoenix(state: AppState): boolean {
  if ((state.xpMultiplier ?? 1) <= 1) return false
  return BAD_ENDING_COURSES.some((course) => state.endingsSeen.includes(course))
}

// ==================== Массив ачивок ====================

export const achievements: AchievementDef[] = [
  // ===== ДЕНЬГИ (xpMoney — суммарный заработок) =====
  {
    id: 'money_1',
    title: 'Карманные деньги',
    description: 'Заработано 10 000.',
    imageKey: 'achievements/money_1',
    check: (state) => state.xpMoney >= 10_000,
  },
  {
    id: 'money_2',
    title: 'Небольшой капитал',
    description: 'Заработано 100 000.',
    imageKey: 'achievements/money_2',
    check: (state) => state.xpMoney >= 100_000,
  },
  {
    id: 'money_3',
    title: 'Миллионер',
    description: 'Заработано 1 000 000.',
    imageKey: 'achievements/money_3',
    check: (state) => state.xpMoney >= 1_000_000,
  },
  {
    id: 'money_4',
    title: 'Майнер',
    description: 'Заработано 10 000 000.',
    imageKey: 'achievements/money_4',
    check: (state) => state.xpMoney >= 10_000_000,
  },
  {
    id: 'money_5',
    title: 'Золотой дождь',
    description: 'Заработано 100 000 000.',
    imageKey: 'achievements/money_5',
    check: (state) => state.xpMoney >= 100_000_000,
  },

  // ===== УРОВНИ =====
  {
    id: 'level_1',
    title: 'Начало пути',
    description: 'Получен первый уровень.',
    imageKey: 'achievements/level_1',
    check: (state) => getPlayerLevel(state) >= 1,
  },
  {
    id: 'level_2',
    title: 'Встать на ноги',
    description: 'Получен седьмой уровень.',
    imageKey: 'achievements/level_2',
    check: (state) => getPlayerLevel(state) >= 7,
  },
  {
    id: 'level_3',
    title: 'Колосс',
    description: 'Получен пятнадцатый уровень.',
    imageKey: 'achievements/level_3',
    check: (state) => getPlayerLevel(state) >= 15,
  },
  {
    id: 'level_4',
    title: 'Видавщий виды',
    description: 'Получен двадцатый уровень.',
    imageKey: 'achievements/level_4',
    check: (state) => getPlayerLevel(state) >= 20,
  },
  {
    id: 'level_5',
    title: 'Живая легенда',
    description: 'Достигнут двадцать пятый уровень.',
    imageKey: 'achievements/level_5',
    check: (state) => getPlayerLevel(state) >= 25,
  },

  // ===== РЕЖИМ (liberal vs totalitarian) =====
  {
    id: 'regime_absolute_paragon',
    title: 'Абсолютная свобода',
    description: 'Каждое решение направлено на свободу и уважение к людям. В компании не осталось ни одной репрессивной практики.',
    imageKey: 'achievements/regime_absolute_paragon',
    check: isRegimeAbsoluteParagon,
  },
  {
    id: 'regime_paragon',
    title: 'Либерал',
    description: 'Система рабочих отношений построена на свободе, доверии и правах.',
    imageKey: 'achievements/regime_paragon',
    check: isRegimeParagon,
  },
  {
    id: 'regime_balanced',
    title: 'Центрист',
    description: 'Свобода и контроль уравновешены. Ни одна из идеологий не получила решающего преимущества.',
    imageKey: 'achievements/regime_balanced',
    // В начале игры и после переезда на новый склад выборов нет, и ось
    // формально нейтральна — ачивку выдаём только когда игрок дошёл до одной
    // из пяти концовок и все развилки оси к этому моменту выбраны
    check: (state) =>
      state.endingsSeen.length > 0 &&
      areAllBranchesChosen(state, REGIME_BRANCH_LEVELS) &&
      isRegimeBalanced(state),
  },
  {
    id: 'regime_renegade',
    title: 'Тиран',
    description: 'Система рабочих отношений построена на контроле, надзоре и подчинении.',
    imageKey: 'achievements/regime_renegade',
    check: isRegimeRenegade,
  },
  {
    id: 'regime_absolute_renegade',
    title: 'Тотальный контроль',
    description: 'Каждое решение направлено на контроль и подчинение.',
    imageKey: 'achievements/regime_absolute_renegade',
    check: isRegimeAbsoluteRenegade,
  },

  // ===== БИЗНЕС (legal vs dark) =====
  {
    id: 'business_absolute_legal',
    title: 'Законопослушный гражданин',
    description: 'Каждое решение в бизнесе в рамках закона. Ни одной тёмной схемы.',
    imageKey: 'achievements/business_absolute_legal',
    check: isBusinessAbsoluteLegal,
  },
  {
    id: 'business_legal',
    title: 'Честный',
    description: 'Ведение дел построено на прозрачности, законности и доверии.',
    imageKey: 'achievements/business_legal',
    check: isBusinessLegal,
  },
  {
    id: 'business_balanced',
    title: 'Прагматик',
    description: 'Закон и выгода уравновешены. Вы не чураетесь тёмных схем, но и не строите на них весь бизнес.',
    imageKey: 'achievements/business_balanced',
    // В начале игры и после переезда на новый склад выборов нет, и ось
    // формально нейтральна — ачивку выдаём только когда игрок дошёл до одной
    // из пяти концовок и все развилки оси к этому моменту выбраны
    check: (state) =>
      state.endingsSeen.length > 0 &&
      areAllBranchesChosen(state, BUSINESS_BRANCH_LEVELS) &&
      !isBusinessLegal(state) &&
      !isBusinessDark(state),
  },
  {
    id: 'business_dark',
    title: 'Отступник',
    description: 'Ведение дел построено на обходе правил, сомнительных сделках и теневых схемах.',
    imageKey: 'achievements/business_dark',
    check: isBusinessDark,
  },
  {
    id: 'business_absolute_dark',
    title: 'Мошенник',
    description: 'Каждое решение в бизнесе вне закона.',
    imageKey: 'achievements/business_absolute_dark',
    check: isBusinessAbsoluteDark,
  },

  // ===== КРОСС-АЧИВКИ =====
  {
    id: 'cross_big_brother',
    title: 'Большой брат',
    description: 'Три системы слежки работают как одна. Вы знаете о сотруднике больше, чем он сам.',
    imageKey: 'achievements/cross_big_brother',
    check: isBigBrother,
  },
  {
    id: 'cross_digital_prison',
    title: 'Цифровая тюрьма',
    description: 'Каждый клик, каждая транзакция, каждый вход: всё записано и проанализировано.',
    imageKey: 'achievements/cross_digital_prison',
    check: isDigitalPrison,
  },
  {
    id: 'cross_panopticon',
    title: 'Паноптикум',
    description: 'Идеальная тюрьма построена. Все на виду, наказание следует автоматически.',
    imageKey: 'achievements/cross_panopticon',
    check: isPanopticon,
  },
  {
    id: 'cross_glass_office',
    title: 'Стеклянный замок',
    description: 'Каждое решение открыто, каждый процесс прозрачен. Сотрудники доверяют компании.',
    imageKey: 'achievements/cross_glass_office',
    check: isGlassOffice,
  },
  {
    id: 'cross_free_corporation',
    title: 'Свободная корпорация',
    description: 'Никакого надзора. Все отношения построены на доверии.',
    imageKey: 'achievements/cross_free_corporation',
    check: isFreeCorporation,
  },
  {
    id: 'cross_utopia',
    title: 'Утопия',
    description: 'Выбраны голубые ветки во сех отделах. Компания либеральная и открытая.',
    imageKey: 'achievements/cross_utopia',
    check: isUtopia,
  },
  {
    id: 'cross_honest_empire',
    title: 'Честная империя',
    description: 'Клиенты возвращаются сами и приводят друзей. Рынок, построенный на доверии, не боится проверок.',
    imageKey: 'achievements/cross_honest_empire',
    check: isHonestEmpire,
  },
  {
    id: 'cross_financial_pyramid',
    title: 'Финансовая пирамида',
    description: 'Теневые деньги и монополия слились в единую империю. Регуляторы куплены.',
    imageKey: 'achievements/cross_financial_pyramid',
    check: isFinancialPyramid,
  },
  {
    id: 'cross_shadow_offshore',
    title: 'Теневой оффшор',
    description: 'Теневая касса спрятана под слоем криптографии. Ни налоговая, ни конкуренты её не найдут.',
    imageKey: 'achievements/cross_shadow_offshore',
    check: isShadowOffshore,
  },
  {
    id: 'cross_scandal',
    title: 'Скандал',
    description: 'Спам-рассылки и двойная бухгалтерия — компания живёт на грани разоблачения.',
    imageKey: 'achievements/cross_scandal',
    check: isScandal,
  },
  {
    id: 'cross_double_bottom',
    title: 'Двойное дно',
    description: 'Снаружи - репутация и качество. Внутри - теневая касса и неучтённые схемы.',
    imageKey: 'achievements/cross_double_bottom',
    check: isDoubleBottom,
  },
  {
    id: 'cross_trade_union',
    title: 'Профсоюз',
    description: 'Мягкая мотивация, страховка и юридическая защита. Сотрудники чувствуют заботу.',
    imageKey: 'achievements/cross_trade_union',
    check: isTradeUnion,
  },
  {
    id: 'cross_conveyor',
    title: 'Конвейер',
    description: 'KPI, формальные медосмотры и объяснительные. Люди - это ресурс.',
    imageKey: 'achievements/cross_conveyor',
    check: isConveyor,
  },
  {
    id: 'cross_carrot_and_stick',
    title: 'Кнут и пряник',
    description: 'Жёсткая культура HR сочетается со щедрой страховкой. Сотрудник не хочет уходить.',
    imageKey: 'achievements/cross_carrot_and_stick',
    check: isCarrotAndStick,
  },
  {
    id: 'cross_smart_warehouse',
    title: 'Умный склад',
    description: 'WMS, видеонаблюдение и ремонтная база работают в связке.',
    imageKey: 'achievements/cross_smart_warehouse',
    check: isSmartWarehouse,
  },
  {
    id: 'cross_total_automation',
    title: 'Тотальная автоматизация',
    description: 'Бухгалтерия, IT и техотдел работают как единый механизм. Человеческий фактор исключён.',
    imageKey: 'achievements/cross_total_automation',
    check: isTotalAutomation,
  },
  {
    id: 'cross_crisis_management',
    title: 'Кризис-менеджмент',
    description: 'Кризисный центр, культура безопасности и регламентное ТО сводят аварии к нулю.',
    imageKey: 'achievements/cross_crisis_management',
    check: isCrisisManagement,
  },
  {
    id: 'cross_ai_synergy',
    title: 'Синергия ИИ',
    description: 'Три нейросети работают как единая экосистема. Люди получают помощь, а не надзор.',
    imageKey: 'achievements/cross_ai_synergy',
    check: isAiSynergy,
  },
  {
    id: 'cross_ai_overseer',
    title: 'ИИ-надзиратель',
    description: 'Нейросети предсказывают нарушения, продавливают покупки и управляют поведением.',
    imageKey: 'achievements/cross_ai_overseer',
    check: isAiOverseer,
  },
  {
    id: 'cross_corporate_university',
    title: 'Корпоративный университет',
    description: 'Обучение встроено в каждый процесс: адаптация, кибергигиена, инструктаж.',
    imageKey: 'achievements/cross_corporate_university',
    check: isCorporateUniversity,
  },
  {
    id: 'cross_dystopia',
    title: 'Антиутопия',
    description: 'Шесть отделов - шесть тёмных финалов. Компания-государство, где каждый шаг под контролем.',
    imageKey: 'achievements/cross_dystopia',
    check: isDystopia,
  },

  // ===== ЛЕГЕНДАРНЫЕ СОТРУДНИКИ =====
  ...LEGENDARY_SETS.map((set) => ({
    id: `legend_set_${set.key}`,
    title: set.title,
    description: `На сотрудника «${set.staffName}» в смене надет его полный персонажный комплект: каска, одежда и терминал.`,
    imageKey: `achievements/legend_set_${set.key}`,
    legendarySetKey: set.key,
    check: (state: AppState) => isLegendarySetWorn(state, set),
  })),

  // ===== СЮЖЕТЫ ЛЕГЕНДАРНЫХ СОТРУДНИКОВ =====
  {
    id: 'legend_rust_kings_trail',
    title: 'По следам короля в жёлтом',
    description:
      'История Растина Коула дошла до развязки: дело о девушке с рогами в лесу закрыто, чем бы оно ни закончилось.',
    imageKey: 'achievements/legend_rust_kings_trail',
    staffId: RUST_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[RUST_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_witcher_plague_maiden',
    title: 'Ведьмачий контракт',
    description:
      'История Геральта дошла до развязки: моровая дама и чума на стикеровке — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_witcher_plague_maiden',
    staffId: WITCHER_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[WITCHER_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_isaak_obelisk',
    title: 'Единый обелиск',
    description:
      'История Айзека Кларка дошла до развязки: истерия среди сборщиков и общество юнитологов — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_isaak_obelisk',
    staffId: ISAAK_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[ISAAK_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_terminator_judgment_day',
    title: 'Судный день отменяется',
    description:
      'История Терминатора дошла до развязки: Арнольд Шварценеггер у ворот и Ворона И. — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_terminator_judgment_day',
    staffId: TERMINATOR_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[TERMINATOR_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_walter_blue_candy',
    title: 'Синие леденцы',
    description:
      'История Уолтера Уайта дошла до развязки: химический запах в бывшем кофепоинте и подпольная лаборатория — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_walter_blue_candy',
    staffId: WALTER_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[WALTER_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_strelok_anomaly',
    title: 'Аномальная зона',
    description:
      'История Меченого дошла до развязки: странное свечение в дальнем секторе и аномалия, тянувшая металл, — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_strelok_anomaly',
    staffId: STRELOK_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[STRELOK_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_rick_portal',
    title: 'Наука превыше всего',
    description:
      'История Рика Санчеза дошла до развязки: нестабильный портал в подсобке и альтернативные версии учёного — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_rick_portal',
    staffId: RICK_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[RICK_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_doom_container',
    title: 'Зачистка грузового сектора',
    description:
      'История Палача Рока дошла до развязки: незваные гости в грузовых контейнерах — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_doom_container',
    staffId: DOOM_SLAYER_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) =>
      state.legendaryStories[DOOM_SLAYER_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_jack_treasure',
    title: 'Сокровища склада',
    description:
      'История Джека Воробья дошла до развязки: пропавшая партия оборудования и хитрый план капитана — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_jack_treasure',
    staffId: JACK_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[JACK_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_wick_closed_case',
    title: 'Дело закрыто',
    description:
      'История Джона Уика дошла до развязки: повреждённый автомобиль и попытка проникновения в грузовой сектор — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_wick_closed_case',
    staffId: JOHN_WICK_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) =>
      state.legendaryStories[JOHN_WICK_STORY_STAFF_ID]?.stage === 'finished',
  },
  {
    id: 'legend_rambo_no_one_left',
    title: 'Никого не оставил позади',
    description:
      'История Рэмбо дошла до развязки: пропавшая смена в дальнем секторе и возвращение нарушителей — чем бы дело ни закончилось.',
    imageKey: 'achievements/legend_rambo_no_one_left',
    staffId: RAMBO_STORY_STAFF_ID,
    // Ачивка не зависит от финала: важно, что история завершилась
    check: (state: AppState) => state.legendaryStories[RAMBO_STORY_STAFF_ID]?.stage === 'finished',
  },

  // ===== СНАРЯЖЕНИЕ =====
  {
    id: 'rigging_coin_set',
    title: 'Coin комплект',
    description:
      'Сотрудник вышел в смену в каскетке «Coin» и жилете «Coin». Фирменный стиль на людях.',
    imageKey: 'achievements/rigging_coin_set',
    check: (state) => isOutfitWorn(state, 'helmet_08', 'closes_12'),
  },
  {
    id: 'rigging_tdk_set',
    title: 'Всегда комплект',
    description:
      'Сотрудник вышел в смену в каскетке «ТДК» и жилете «ТДК». Полная форма — всегда.',
    imageKey: 'achievements/rigging_tdk_set',
    check: (state) => isOutfitWorn(state, 'helmet_09', 'closes_11'),
  },

  // ===== И.О. =====
  {
    id: 'acting_max_level',
    title: 'Максимальный И.О.',
    description: 'И.О. достигла максимального уровня: все навыки прокачаны до предела.',
    imageKey: 'achievements/acting_max_level',
    check: (state) => state.actingManager.level >= ACTING_MAX_LEVEL,
  },

  // ===== КОНЦОВКИ =====
  {
    id: 'ending_honest_liberal',
    title: 'Последний честный склад',
    description: 'Получена концовка «Последний честный склад»: дела велись по совести до самого конца.',
    imageKey: 'achievements/ending_honest_liberal',
    check: (state) => hasEnding(state, 'honestLiberal'),
  },
  {
    id: 'ending_honest_auth',
    title: 'Когда лопнуло терпение',
    description: 'Получена концовка «Когда лопнуло терпение»: жёсткие требования привели к бунту.',
    imageKey: 'achievements/ending_honest_auth',
    check: (state) => hasEnding(state, 'honestAuth'),
  },
  {
    id: 'ending_schemes_liberal',
    title: 'Цена чужих секретов',
    description: 'Получена концовка «Цена чужих секретов»: схемы вскрылись, компания обанкротилась.',
    imageKey: 'achievements/ending_schemes_liberal',
    check: (state) => hasEnding(state, 'schemesLiberal'),
  },
  {
    id: 'ending_schemes_auth',
    title: 'Предательство изнутри',
    description: 'Получена концовка «Предательство изнутри»: контроль обернулся уголовным делом.',
    imageKey: 'achievements/ending_schemes_auth',
    check: (state) => hasEnding(state, 'schemesAuth'),
  },
  {
    id: 'ending_balanced',
    title: 'Золотой путь',
    description: 'Получена концовка «Золотой путь»: компания стала одним из лидеров рынка.',
    imageKey: 'achievements/ending_balanced',
    check: (state) => hasEnding(state, 'balanced'),
  },
  {
    id: 'phoenix',
    title: 'Феникс',
    description: 'Склад рухнул, но Вы начали всё заново: одна из плохих концовок и новый цикл на новом складе.',
    imageKey: 'achievements/phoenix',
    check: isPhoenix,
  },

  // ===== ТЕМАТИЧЕСКИЕ СМЕНЫ =====
  {
    id: 'team_blue_shift',
    title: 'Синяя смена',
    description: 'Хена Абаканский, Паша Техник, Безумный Паша и Олег Монгол работают в одной смене.',
    imageKey: 'achievements/team_blue_shift',
    check: (state) => isAllInSameShift(state, ['picker_28', 'picker_29', 'picker_30', 'picker_19']),
  },
  {
    id: 'team_manchester_united',
    title: 'Фанат Манчестер Юнайтед',
    description: 'Кирилл вышел в смену в каскетке «Манчестер».',
    imageKey: 'achievements/team_manchester_united',
    check: (state) => isHeaddressWorn(state, 'reachtruck_02', 'helmet_05'),
  },
  {
    id: 'team_avangard',
    title: 'Фанат Авангарда',
    description: 'Артём вышел в смену в каскетке «Авангард».',
    imageKey: 'achievements/team_avangard',
    check: (state) => isHeaddressWorn(state, 'reachtruck_03', 'helmet_04'),
  },
  {
    id: 'team_manchester_derby',
    title: 'Манчестерское дерби',
    description: 'Кирилл и Костя — болельщики враждующих клубов — работают в одной смене.',
    imageKey: 'achievements/team_manchester_derby',
    check: (state) => isAllInSameShift(state, ['reachtruck_02', 'picker_02']),
  },
  {
    id: 'team_manchester_city',
    title: 'Фанат Манчестер Сити',
    description: 'Костя вышел в смену в каскетке «Манчестер Сити».',
    imageKey: 'achievements/team_manchester_city',
    check: (state) => isHeaddressWorn(state, 'picker_02', 'helmet_13'),
  },
  {
    id: 'team_the_boys',
    title: 'Пацаны',
    description: 'Бутчер, Солдатик и Хоумлендер работают в одной смене.',
    imageKey: 'achievements/team_the_boys',
    check: (state) => isAllInSameShift(state, ['reachtruck_27', 'picker_33', 'picker_31']),
  },
  {
    id: 'team_mortal_kombat',
    title: 'Заклятые коллеги',
    description: 'Скорпион и Саб-Зиро работают в одной смене.',
    imageKey: 'achievements/team_mortal_kombat',
    check: (state) => isAllInSameShift(state, ['picker_34', 'picker_35']),
  },
]
