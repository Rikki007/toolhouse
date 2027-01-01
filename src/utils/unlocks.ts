import type { EndingCourse } from '../data/skillAnalysis.ts'
import { levelFromXp } from '../data/playerLevels.ts'

/**
 * Уровень, которого хватает для всех открытий по уровню:
 * смены, техника, лиги прокачки персонала и расширения смен.
 */
export const ALL_UNLOCKS_LEVEL = 999

/**
 * Получена ли хотя бы одна концовка игры.
 * После первой концовки склад начинает работу заново, но все открытия по уровню
 * остаются доступными с первого уровня.
 */
export function hasCompletedFirstEnding(endingsSeen: readonly EndingCourse[]): boolean {
  return endingsSeen.length > 0
}

/**
 * Уровень игрока для проверок открытий смен, техники, лиг и слотов смен.
 * После первой концовки возвращает ALL_UNLOCKS_LEVEL: всё уже открыто.
 */
export function getUnlockLevel(xpMoney: number, endingsSeen: readonly EndingCourse[]): number {
  return hasCompletedFirstEnding(endingsSeen) ? ALL_UNLOCKS_LEVEL : levelFromXp(xpMoney)
}
