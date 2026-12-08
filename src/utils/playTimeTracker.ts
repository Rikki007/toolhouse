import { addPlayTimeMs } from '../state/statsStore.ts'

/** Как часто фиксируем накопленное время в стейте */
const TICK_MS = 15_000

/**
 * Считает время, проведённое в игре, пока открыт игровой экран.
 * Время скрытой вкладки не учитывается: при уходе со вкладки накопленное
 * фиксируется, а при возврате отсчёт начинается заново.
 * @returns cleanup — останавливает отсчёт и фиксирует остаток
 */
export function startPlayTimeTracking(): () => void {
  let lastTick = Date.now()

  /** Засчитать время с прошлой отметки */
  const commit = (): void => {
    const now = Date.now()
    const delta = now - lastTick
    lastTick = now
    addPlayTimeMs(delta)
  }

  const tick = (): void => {
    if (document.hidden) {
      // Вкладка скрыта — это время в игре не считаем
      lastTick = Date.now()
      return
    }
    commit()
  }

  const intervalId = setInterval(tick, TICK_MS)

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      // Уходим со вкладки: фиксируем время до ухода
      commit()
    } else {
      // Вернулись: отсчёт начинается с текущего момента
      lastTick = Date.now()
    }
  }

  window.addEventListener('pagehide', commit)
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    clearInterval(intervalId)
    window.removeEventListener('pagehide', commit)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    // Остаток текущего интервала тоже засчитываем
    commit()
  }
}
