import type { PlayerStats } from '../types/index.ts'
import { getState, updateState } from './state.ts'

/**
 * Счётчики статистики для отчёта И.О.
 * Каждый рекордер вызывается ровно один раз в момент события:
 * открытие лутбокса, активация ускорения, применение жетона.
 */

/** Текущая накопленная статистика */
export function getStats(): PlayerStats {
  return getState().stats
}

/** Засчитать одно открытие лутбокса */
export function recordLootboxOpened(): void {
  const stats = getState().stats
  updateState({ stats: { ...stats, lootboxesOpened: stats.lootboxesOpened + 1 } })
}

/** Засчитать одну активацию ускорения склада (кнопка или жетон) */
export function recordBoostUsed(): void {
  const stats = getState().stats
  updateState({ stats: { ...stats, boostsUsed: stats.boostsUsed + 1 } })
}

/** Засчитать одно применение жетона */
export function recordTokenUsed(): void {
  const stats = getState().stats
  updateState({ stats: { ...stats, tokensUsed: stats.tokensUsed + 1 } })
}

/** Добавить отрезок времени, проведённого в игре (мс) */
export function addPlayTimeMs(ms: number): void {
  if (ms <= 0) return
  const stats = getState().stats
  updateState({ stats: { ...stats, playTimeMs: stats.playTimeMs + ms } })
}
