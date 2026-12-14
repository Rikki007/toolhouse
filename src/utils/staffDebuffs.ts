import type { StaffDebuffs } from '../types/index.ts'

/**
 * Множитель производительности сотрудника с учётом временных эффектов.
 * Истёкший эффект не учитывается, даже если ещё лежит в состоянии.
 */
export function getStaffPerformanceFactor(
  debuffs: StaffDebuffs | undefined,
  staffId: string,
  now = Date.now(),
): number {
  const debuff = debuffs?.[staffId]
  if (!debuff) return 1
  if (debuff.until <= now) return 1
  return debuff.factor
}

/**
 * Убирает истёкшие эффекты. Если убирать нечего — возвращает тот же объект,
 * чтобы вызывающий код мог понять, нужен ли пересчёт дохода.
 */
export function pruneStaffDebuffs(debuffs: StaffDebuffs, now = Date.now()): StaffDebuffs {
  const entries = Object.entries(debuffs)
  const alive = entries.filter(([, debuff]) => debuff.until > now)
  if (alive.length === entries.length) return debuffs
  return Object.fromEntries(alive)
}
