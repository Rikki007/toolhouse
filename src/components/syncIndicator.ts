/**
 * Глобальный индикатор синхронизации: облако и вращающаяся шестерня
 * в правом верхнем углу. Живёт на body, поэтому не пропадает при перерисовке
 * экранов (#app очищается). Показывается, пока идёт синхронизация, и ещё
 * 1.5 секунды после успешного завершения.
 */
import { syncAnimationImages } from '../assets/assetLoader.ts'
import { subscribeCloudSync, type CloudSyncInfo } from '../utils/cloudSync.ts'

/** Сколько индикатор держится на экране после успешной синхронизации */
const SHOW_AFTER_SYNC_MS = 1500

export function initSyncIndicator(): () => void {
  const indicator = document.createElement('div')
  indicator.className = 'sync-indicator'
  indicator.setAttribute('aria-hidden', 'true')

  const gear = document.createElement('img')
  gear.className = 'sync-indicator-gear'
  gear.src = syncAnimationImages.gear
  gear.alt = ''

  const cloud = document.createElement('img')
  cloud.className = 'sync-indicator-cloud'
  cloud.src = syncAnimationImages.cloud
  cloud.alt = ''

  indicator.appendChild(gear)
  indicator.appendChild(cloud)
  document.body.appendChild(indicator)

  let hideTimerId: number | null = null

  function show(): void {
    if (hideTimerId !== null) {
      clearTimeout(hideTimerId)
      hideTimerId = null
    }
    indicator.classList.add('active')
  }

  function hide(): void {
    if (hideTimerId !== null) {
      clearTimeout(hideTimerId)
      hideTimerId = null
    }
    indicator.classList.remove('active')
  }

  function hideAfterDelay(): void {
    if (hideTimerId !== null) clearTimeout(hideTimerId)
    hideTimerId = window.setTimeout(() => {
      hideTimerId = null
      indicator.classList.remove('active')
    }, SHOW_AFTER_SYNC_MS)
  }

  const unsubscribe = subscribeCloudSync((info: CloudSyncInfo) => {
    switch (info.status) {
      case 'syncing':
        show()
        break
      case 'synced':
        // Синхронизация завершилась — держим индикатор ещё 1.5 секунды
        if (indicator.classList.contains('active')) hideAfterDelay()
        break
      default:
        hide()
        break
    }
  })

  return () => {
    unsubscribe()
    hide()
    indicator.remove()
  }
}
