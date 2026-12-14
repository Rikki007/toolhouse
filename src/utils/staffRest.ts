import type { AppState } from '../state/state.ts'

/**
 * Отдыхает ли сотрудник после ранения (сюжет легендарного сотрудника).
 * Пока идёт отдых, сотрудника нельзя поставить в смену.
 */
export function isStaffResting(
  state: Pick<AppState, 'staffRestUntil'>,
  staffId: string,
  now = Date.now(),
): boolean {
  return getStaffRestRemainingMs(state, staffId, now) > 0
}

/** Сколько миллисекунд осталось до возвращения сотрудника (0 — уже не отдыхает) */
export function getStaffRestRemainingMs(
  state: Pick<AppState, 'staffRestUntil'>,
  staffId: string,
  now = Date.now(),
): number {
  const until = state.staffRestUntil[staffId] ?? 0
  return Math.max(0, until - now)
}
