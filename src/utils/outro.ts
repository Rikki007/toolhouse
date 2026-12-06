import type { AppState } from '../state/state.ts'
import { getState } from '../state/state.ts'
import { achievements } from '../data/achievements.ts'
import { ALL_ENDING_COURSES } from '../data/skillAnalysis.ts'
import type { OutroKind } from '../data/outro.ts'

/** Все возможные концовки игры */
export const ALL_ENDINGS = ALL_ENDING_COURSES

/** Открыты ли все концовки */
export function allEndingsSeen(state: AppState = getState()): boolean {
  return ALL_ENDINGS.every((course) => state.endingsSeen.includes(course))
}

/** Получены ли все достижения */
export function allAchievementsUnlocked(state: AppState = getState()): boolean {
  return achievements.every((ach) => state.achievements[ach.id] === 'unlocked')
}

/**
 * Какой вариант прощания показать:
 * - newWarehouse — открыты не все концовки: переезд на новый склад со сбросом прогресса;
 * - continue — все концовки, но не все ачивки: можно продолжать играть;
 * - thanks — всё открыто: благодарность игроку и разработчику.
 */
export function getOutroKind(state: AppState = getState()): OutroKind {
  if (!allEndingsSeen(state)) return 'newWarehouse'
  return allAchievementsUnlocked(state) ? 'thanks' : 'continue'
}
