import { LEGENDARY_SETS, type LegendarySet } from '../data/legendarySets.ts'
import type { ShiftStaff } from '../types/index.ts'

/**
 * Бонус к KPI легендарного сотрудника в полном персонажном комплекте.
 * Действует только на легендарных сотрудников из LEGENDARY_SETS.
 */
export const LEGENDARY_FULL_SET_BONUS = 1.1

const SETS_BY_STAFF_ID = new Map<string, LegendarySet>(
  LEGENDARY_SETS.map((set) => [set.staffId, set]),
)

const SETS_BY_KEY = new Map<string, LegendarySet>(
  LEGENDARY_SETS.map((set) => [set.key, set]),
)

/** Легендарный комплект по ID сотрудника (null — сотрудник не легендарный) */
export function getLegendarySetByStaffId(staffId: string): LegendarySet | null {
  return SETS_BY_STAFF_ID.get(staffId) ?? null
}

/** Легендарный комплект по ключу набора (ключ используется в ачивках) */
export function getLegendarySetByKey(key: string): LegendarySet | null {
  return SETS_BY_KEY.get(key) ?? null
}

/**
 * Надет ли на сотрудника его полный персонажный комплект:
 * каска и одежда совпадают с набором, терминал — один из подходящих.
 * Для обычных сотрудников всегда false.
 */
export function isFullLegendarySetWorn(staff: ShiftStaff): boolean {
  const set = getLegendarySetByStaffId(staff.id)
  if (!set || !staff.slots) return false

  const { headdress, uniform, tool } = staff.slots
  return headdress === set.headdress && uniform === set.uniform && tool !== null && set.tools.includes(tool)
}
