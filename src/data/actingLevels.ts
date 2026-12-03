/**
 * Пороги накопленного оффлайн-дохода И.О. (actingManager.xp) для её уровня.
 * Индекс + 1 = номер уровня. ACTING_XP_THRESHOLDS[0] = 0 → уровень 1 с самого начала.
 *
 * Шкала отделена от шкалы игрока (playerLevels.ts) намеренно: опыт И.О. капает
 * только оффлайн-доходом, поэтому уровни должны стоить дороже и дорожать
 * быстрее, чем у игрока. Иначе очки навыков приходят чаще, чем игрок успевает
 * накопить деньги на их покупку.
 */
export const ACTING_XP_THRESHOLDS: number[] = [
  0,               // ур. 1
  6_000,           // ур. 2
  20_000,          // ур. 3
  60_000,          // ур. 4
  180_000,         // ур. 5
  500_000,         // ур. 6
  1_500_000,       // ур. 7
  4_000_000,       // ур. 8
  10_000_000,      // ур. 9
  22_000_000,      // ур. 10
  45_000_000,      // ур. 11
  90_000_000,      // ур. 12
  170_000_000,     // ур. 13
  300_000_000,     // ур. 14
  550_000_000,     // ур. 15
  1_000_000_000,   // ур. 16
  1_800_000_000,   // ур. 17
  2_800_000_000,   // ур. 18
  3_800_000_000,   // ур. 19
  5_000_000_000,   // ур. 20
]

/**
 * Множитель роста порога за пределами таблицы.
 * Больше игрока (1.5), но без взрывного разгона: последние уровни дерева
 * всё равно должны оставаться достижимыми.
 */
const ACTING_XP_GROWTH_FACTOR = 1.35

/**
 * Версия шкалы опыта И.О. Сейвы, записанные по старой шкале (общей с игроком),
 * переводятся в новую один раз — см. migrateActingManager в state/state.ts.
 */
export const ACTING_XP_SCALE_VERSION = 2

/**
 * Вычисляет уровень И.О. по накопленному оффлайн-доходу.
 * Уровень 1 — с самого начала (xp >= 0).
 */
export function actingLevelFromXp(xp: number): number {
  if (xp < 0) return 1

  const last = ACTING_XP_THRESHOLDS.length - 1
  const tailThreshold = ACTING_XP_THRESHOLDS[last]

  // В пределах таблицы — бинарный поиск
  if (xp < tailThreshold) {
    let lo = 0
    let hi = last
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1
      if (xp >= ACTING_XP_THRESHOLDS[mid]) {
        lo = mid
      } else {
        hi = mid - 1
      }
    }
    return lo + 1
  }

  // За пределами таблицы — экспоненциальный хвост
  let level = ACTING_XP_THRESHOLDS.length
  let threshold = tailThreshold
  while (true) {
    const nextThreshold = Math.floor(threshold * ACTING_XP_GROWTH_FACTOR)
    if (xp >= nextThreshold) {
      threshold = nextThreshold
      level++
    } else {
      break
    }
  }
  return level
}

/**
 * Минимальный опыт И.О. для достижения указанного уровня.
 * Уровень 1 → 0.
 */
export function actingXpForLevel(level: number): number {
  if (level <= 1) return 0
  if (level <= ACTING_XP_THRESHOLDS.length) return ACTING_XP_THRESHOLDS[level - 1]

  // Экспоненциальный хвост
  let threshold = ACTING_XP_THRESHOLDS[ACTING_XP_THRESHOLDS.length - 1]
  for (let i = ACTING_XP_THRESHOLDS.length; i < level; i++) {
    threshold = Math.floor(threshold * ACTING_XP_GROWTH_FACTOR)
  }
  return threshold
}

/**
 * Прогресс И.О. до следующего уровня.
 * @returns current — опыт в начале текущего уровня, next — порог следующего,
 * progress — доля заполнения 0..1
 */
export function actingNextLevelProgress(xp: number): {
  current: number
  next: number
  progress: number
} {
  const level = actingLevelFromXp(xp)
  const current = actingXpForLevel(level)
  const next = actingXpForLevel(level + 1)
  const span = next - current
  const progress = span > 0 ? Math.min(1, Math.max(0, (xp - current) / span)) : 1
  return { current, next, progress }
}
