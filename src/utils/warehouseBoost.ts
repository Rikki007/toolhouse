import {
  ACTING_BOOST_MULTIPLIER_BASE,
  ACTING_BOOST_MULTIPLIER_MAX,
  ACTING_BOOST_MULTIPLIER_STEP,
} from '../data/actingManager.ts'

/**
 * Константы буста «Ускорение работы склада».
 */
export const BOOST_DURATION_MS = 30_000  // 30 секунд
export const BOOST_COOLDOWN_MS = 5 * 60_000  // 5 минут

/**
 * Запускает буст.
 * @returns true если буст успешно активирован
 */
export function startBoost(state: { boostActiveUntil: number; boostCooldownEndsAt: number }): { success: boolean; error?: string } {
  const now = Date.now()

  // Уже активен
  if (state.boostActiveUntil > now) {
    return { success: false, error: 'Буст уже активен' }
  }

  // На кулдауне
  if (state.boostCooldownEndsAt > now) {
    return { success: false, error: 'Буст ещё не готов' }
  }

  return { success: true }
}

/**
 * Активирует буст.
 * Возвращает новые значения полей состояния.
 */
export function activateBoost(_state: { boostActiveUntil: number; boostCooldownEndsAt: number }): { boostActiveUntil: number; boostCooldownEndsAt: number } {
  const now = Date.now()
  return {
    boostActiveUntil: now + BOOST_DURATION_MS,
    boostCooldownEndsAt: now + BOOST_DURATION_MS + BOOST_COOLDOWN_MS,
  }
}

/**
 * Проверяет, активен ли буст.
 */
export function isBoostActive(state: { boostActiveUntil: number; boostCooldownEndsAt: number }): boolean {
  return state.boostActiveUntil > Date.now()
}

/**
 * Множитель дохода ускорения для указанного уровня навыка «Ускорение» И.О.
 * Без прокачки ×2, каждый уровень +0.2, потолок ×4.
 */
export function getBoostMultiplierForLevel(level: number): number {
  const raw = ACTING_BOOST_MULTIPLIER_BASE + ACTING_BOOST_MULTIPLIER_STEP * Math.max(0, level)
  const capped = Math.min(ACTING_BOOST_MULTIPLIER_MAX, raw)
  // Шаг 0.2 в двоичной дроби даёт погрешность — округляем до десятых
  return Math.round(capped * 10) / 10
}

/**
 * Получает множитель дохода от буста (1, если буст неактивен).
 * @param boostLevel — уровень навыка «Ускорение» И.О.
 */
export function getBoostMultiplier(
  state: { boostActiveUntil: number; boostCooldownEndsAt: number },
  boostLevel = 0,
): number {
  return isBoostActive(state) ? getBoostMultiplierForLevel(boostLevel) : 1
}

/**
 * Получает оставшееся время в мс (отрицательное если истекло).
 * @param targetTimestamp timestamp окончания
 */
export function getTimeRemaining(targetTimestamp: number): number {
  return Math.max(0, targetTimestamp - Date.now())
}

/**
 * Форматирует время в мм:сс.
 */
export function formatTime(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}
