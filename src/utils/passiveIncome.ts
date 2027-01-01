import { skills } from '../data/skills.ts'
import { MASTER_UPGRADE_LEVELS } from '../data/masterUpgrades.ts'
import type { SkillId, SkillLevel, SkillPath, SkillBranchChoices, BranchChoiceKey } from '../types/skills.ts'
import type { Shift, ShiftStaff, ShiftsState, StaffUpgrades, MasterUpgrades, StaffDebuffs } from '../types/index.ts'
import { getStaffById, getRiggingById, getEquipmentById } from './itemLookup.ts'
import { getStaffSpeed } from './staffUpgrades.ts'
import { getStaffPerformanceFactor } from './staffDebuffs.ts'
import { LEGENDARY_FULL_SET_BONUS, isFullLegendarySetWorn } from './legendarySets.ts'
import { formatMoney } from './format.ts'
import { getMaxSlotsForShift } from '../data/shiftSlots.ts'
import { levelFromXp } from '../data/playerLevels.ts'
import { getUnlockLevel } from './unlocks.ts'
import type { EndingCourse } from '../data/skillAnalysis.ts'

/** Базовый пассивный доход: 1 монета в секунду */
const BASE_PASSIVE_INCOME = 1

/** Множитель дохода полностью укомплектованной смены */
const FULLY_STAFFED_MULTIPLIER = 1.5

/**
 * Шаг множителя техники за одну единицу speed.
 * В данных speed — шкала 0–10, поэтому техника даёт ×1.075…×1.75 к KPI сотрудника.
 */
const EQUIPMENT_SPEED_STEP = 0.075

/**
 * Смена укомплектована, если заняты все доступные на текущем уровне слоты.
 * @param playerLevel — уровень игрока (от него зависит количество слотов в смене)
 * @param shiftId — ID смены (нужен для смены с фиксированным штатом)
 */
export function isShiftFullyStaffed(shift: Shift, playerLevel: number, shiftId: number): boolean {
  const maxForklifts = getMaxSlotsForShift(playerLevel, 'forklift', shiftId)
  const maxPickers = getMaxSlotsForShift(playerLevel, 'picker', shiftId)
  return (
    shift.personnel.reachTruckDrivers.length >= maxForklifts &&
    shift.personnel.pickers.length >= maxPickers
  )
}

/** Мноитель мастера смены по его уровню прокачки (1.0 если не прокачан/нет мастера) */
function getMasterFactorForShift(shift: Shift, masterUpgrades?: MasterUpgrades): number {
  const masterId = shift.personnel.master
  if (!masterId) return 1.0
  const level = masterUpgrades?.[masterId] ?? 0
  return MASTER_UPGRADE_LEVELS[level]?.factor ?? 1.0
}

/**
 * Всё, что влияет на пассивный доход.
 * Все поля обязательны: новый источник дохода нельзя «забыть» в вызове,
 * иначе расчёт даст неполное значение.
 */
export interface IncomeSources {
  skills: Record<SkillId, number>
  branchChoices: SkillBranchChoices
  shifts: ShiftsState
  staffUpgrades: StaffUpgrades
  masterUpgrades: MasterUpgrades
  /** Временные падения производительности (сюжеты легендарных сотрудников) */
  staffDebuffs: StaffDebuffs
  /** Суммарный заработок — из него вычисляется уровень игрока (влияет на число слотов в смене) */
  xpMoney: number
  /** Открытые концовки: после первой концовки слоты смен максимальны с 1-го уровня */
  endingsSeen: readonly EndingCourse[]
}

/** Минимальный срез состояния, из которого считаются источники дохода */
export interface IncomeStateSlice {
  skills: Record<SkillId, number>
  branchChoices: SkillBranchChoices
  shifts: ShiftsState
  staffUpgrades: StaffUpgrades
  masterUpgrades: MasterUpgrades
  staffDebuffs: StaffDebuffs
  xpMoney: number
  endingsSeen: readonly EndingCourse[]
}

/** Собирает источники дохода из состояния игры */
export function getIncomeSources(state: IncomeStateSlice): IncomeSources {
  return {
    skills: state.skills,
    branchChoices: state.branchChoices,
    shifts: state.shifts,
    staffUpgrades: state.staffUpgrades,
    masterUpgrades: state.masterUpgrades,
    staffDebuffs: state.staffDebuffs,
    xpMoney: state.xpMoney,
    endingsSeen: state.endingsSeen,
  }
}

/** Округляет число до сотых (2 знака после запятой) */
export function roundToCents(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * KPI сотрудника в смене: собственная скорость (с учётом прокачки)
 * × факторы надетого снаряжения × множитель закреплённой техники.
 * Снаряжение без слота (null) на KPI не влияет.
 * Легендарный сотрудник в полном персонажном комплекте получает бонус ×1.1.
 * Временные падения производительности (сюжетные события) множат итог на свой фактор.
 */
export function calculateStaffKpi(
  staff: ShiftStaff,
  upgrades?: StaffUpgrades,
  debuffs?: StaffDebuffs,
): number {
  const staffData = getStaffById(staff.id)
  if (!staffData) return 0

  let kpi = getStaffSpeed(staffData, upgrades)
  for (const riggingId of [staff.slots.headdress, staff.slots.uniform, staff.slots.tool]) {
    if (!riggingId) continue
    kpi *= getRiggingById(riggingId)?.factor ?? 1
  }

  if (isFullLegendarySetWorn(staff)) kpi *= LEGENDARY_FULL_SET_BONUS

  return kpi * getTechniqueMultiplier(staff.slots.technique) * getStaffPerformanceFactor(debuffs, staff.id)
}

/**
 * Множитель дохода от техники, закреплённой за сотрудником: 1 + speed × 0.075.
 * speed 2 → ×1.15, speed 10 → ×1.75. Пустой слот или неизвестный ID дают ×1.
 *
 * Само поле speed в данных — это шкала 0–10 для отрисовки звёздочек
 * и прогресс-баров в UI, поэтому множитель считается прямо из неё.
 */
export function getTechniqueMultiplier(techniqueId: string | null): number {
  if (!techniqueId) return 1
  const speed = getEquipmentById(techniqueId)?.speed ?? 0
  return 1 + speed * EQUIPMENT_SPEED_STEP
}

/**
 * Доход в секунду одной смены.
 * Сумма KPI сотрудников (скорость × снаряжение × техника).
 * Полностью укомплектованная смена получает бонус, затем применяется множитель мастера.
 */
export function calculateSingleShiftIncome(
  shift: Shift,
  shiftId: number,
  upgrades?: StaffUpgrades,
  masterUpgrades?: MasterUpgrades,
  playerLevel?: number,
  debuffs?: StaffDebuffs,
): number {
  const level = playerLevel ?? levelFromXp(0)
  let shiftIncome = 0

  for (const staff of [...shift.personnel.reachTruckDrivers, ...shift.personnel.pickers]) {
    shiftIncome += calculateStaffKpi(staff, upgrades, debuffs)
  }

  // Бонус за полную укомплектованность смены
  if (isShiftFullyStaffed(shift, level, shiftId)) {
    shiftIncome *= FULLY_STAFFED_MULTIPLIER
  }

  // Множитель мастера смены
  return shiftIncome * getMasterFactorForShift(shift, masterUpgrades)
}

/** Доход одной активной смены для аналитики */
export interface ShiftIncomeEntry {
  shiftId: number
  /** Доход в секунду (уже с общим множителем открытых смен) */
  income: number
}

/**
 * Доход каждой купленной смены — для круговой диаграммы.
 * Значения включают общий множитель открытых смен, поэтому их сумма
 * равна вкладу персонала смен в пассивный доход.
 */
export function calculateShiftIncomes(
  shifts: ShiftsState,
  upgrades?: StaffUpgrades,
  masterUpgrades?: MasterUpgrades,
  playerLevel?: number,
  debuffs?: StaffDebuffs,
): ShiftIncomeEntry[] {
  const level = playerLevel ?? levelFromXp(0)
  const shiftsMultiplier = calculateShiftsMultiplier(shifts)
  const shiftIds: Record<keyof ShiftsState, number> = { first: 1, second: 2, third: 3, fourth: 4 }
  const result: ShiftIncomeEntry[] = []

  for (const [key, shift] of Object.entries(shifts) as Array<[keyof ShiftsState, Shift]>) {
    if (!shift.isActive) continue
    const shiftId = shiftIds[key]
    const income = calculateSingleShiftIncome(shift, shiftId, upgrades, masterUpgrades, level, debuffs)
    result.push({ shiftId, income: income * shiftsMultiplier })
  }

  return result
}

/**
 * Суммарный доход в секунду от персонала всех активных смен.
 * Считается как сумма KPI сотрудников (скорость × снаряжение × техника).
 * Если смена полностью укомплектована (все водители и сборщики),
 * доход от этой смены умножается на FULLY_STAFFED_MULTIPLIER.
 * Доход каждой смены дополнительно умножается на множитель её мастера.
 */
export function calculateShiftStaffIncome(
  shifts: ShiftsState,
  upgrades?: StaffUpgrades,
  masterUpgrades?: MasterUpgrades,
  playerLevel?: number,
  debuffs?: StaffDebuffs,
): number {
  let income = 0
  const level = playerLevel ?? levelFromXp(0)

  const shiftIds: Record<keyof ShiftsState, number> = { first: 1, second: 2, third: 3, fourth: 4 }

  for (const [key, shift] of Object.entries(shifts) as Array<[keyof ShiftsState, Shift]>) {
    if (!shift.isActive) continue
    income += calculateSingleShiftIncome(shift, shiftIds[key], upgrades, masterUpgrades, level, debuffs)
  }

  return income
}

/**
 * Множитель дохода от открытых смен: вторая смена поднимает его до 1.2,
 * третья — до 1.5, четвёртая (средняя) — до 2.0.
 * Учитывается наибольший из достигнутых уровней.
 */
export function calculateShiftsMultiplier(shifts: ShiftsState): number {
  let multiplier = 1
  if (shifts.second.isActive) multiplier = Math.max(multiplier, 1.2)
  if (shifts.third.isActive) multiplier = Math.max(multiplier, 1.5)
  if (shifts.fourth.isActive) multiplier = Math.max(multiplier, 2)
  return multiplier
}

/**
 * Множитель одного купленного уровня отдела.
 * У обычного уровня factor лежит прямо в описании, у ветвящегося — в выбранном варианте.
 * Если вариант ветки не выбран (сломанный/старый сейв), множитель равен 1.
 */
export function getLevelFactor(levelData: SkillLevel, chosenPath?: SkillPath): number {
  if (levelData.branch) {
    return levelData.branch.find((option) => option.path === chosenPath)?.factor ?? 1
  }
  return levelData.factor
}

/**
 * Множитель дохода от навыков отдела: перемножаются factor'ы
 * всех купленных уровней каждого навыка.
 * Для уровней с ветвлением берётся factor того варианта, что выбран в branchChoices.
 */
function calculateSkillsMultiplier(
  skillLevels: Record<SkillId, number>,
  branchChoices: SkillBranchChoices,
): number {
  let multiplier = 1

  for (const skill of skills) {
    const level = skillLevels[skill.id] ?? 0
    for (const levelData of skill.levels) {
      if (levelData.level > level) continue
      const chosenPath = branchChoices[`${skill.id}-${levelData.level}` as BranchChoiceKey]
      multiplier *= getLevelFactor(levelData, chosenPath)
    }
  }

  return multiplier
}

/**
 * Рассчитывает текущий пассивный доход через мультипликативный метод.
 * Каждый открытый уровень навыка умножает доход на свой factor.
 * Персонал активных смен прибавляет свой KPI (скорость × снаряжение × техника).
 * Открытые смены умножают весь итог (вторая — ×1.2, третья — ×1.5).
 */
export function calculatePassiveIncome(sources: IncomeSources): number {
  const skillsMultiplier = calculateSkillsMultiplier(sources.skills, sources.branchChoices)
  const playerLevel = getUnlockLevel(sources.xpMoney, sources.endingsSeen)
  const staffIncome = calculateShiftStaffIncome(
    sources.shifts,
    sources.staffUpgrades,
    sources.masterUpgrades,
    playerLevel,
    sources.staffDebuffs,
  )
  const shiftsMultiplier = calculateShiftsMultiplier(sources.shifts)

  return roundToCents(
    (BASE_PASSIVE_INCOME * skillsMultiplier + staffIncome) * shiftsMultiplier,
  )
}

/**
 * Пассивный доход, каким он станет, если изучить уровень навыка.
 * Нужен для предпросмотра в модалке навыка: «текущая доходность → будущая».
 * @param path — выбранный вариант ветки (для ветвящихся уровней)
 */
export function calculatePassiveIncomePreview(
  sources: IncomeSources,
  skillId: SkillId,
  level: number,
  path?: SkillPath,
): number {
  const skills = { ...sources.skills, [skillId]: level }
  const branchChoices = path
    ? { ...sources.branchChoices, [`${skillId}-${level}` as BranchChoiceKey]: path }
    : sources.branchChoices

  const skillsMultiplier = calculateSkillsMultiplier(skills, branchChoices)
  const playerLevel = getUnlockLevel(sources.xpMoney, sources.endingsSeen)
  const staffIncome = calculateShiftStaffIncome(
    sources.shifts,
    sources.staffUpgrades,
    sources.masterUpgrades,
    playerLevel,
    sources.staffDebuffs,
  )
  const shiftsMultiplier = calculateShiftsMultiplier(sources.shifts)

  return roundToCents(
    (BASE_PASSIVE_INCOME * skillsMultiplier + staffIncome) * shiftsMultiplier,
  )
}

/**
 * Форматирует пассивный доход для отображения.
 * Показывает целую часть и до 2 знаков после запятой; большие значения — с суффиксом (1.5M).
 */
export function formatPassiveIncome(value: number): string {
  if (Math.abs(value) >= 1000) return formatMoney(value)
  return value % 1 === 0
    ? value.toString()
    : value.toFixed(2).replace(/\.?0+$/, '')
}
