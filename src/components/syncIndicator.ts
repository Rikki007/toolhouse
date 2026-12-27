/**
 * Глобальный индикатор синхронизации: облако и вращающаяся шестерня
 * в правом верхнем углу. Живёт на body, поэтому не пропадает при перерисовке
 * экранов (#app очищается). Показывается, пока идёт синхронизация, и ещё
 * 1.5 секунды после успешного завершения.
 *
 * Индикатор виден только при входе в игру — на стартовом прелоадере и в меню.
 * В самой игре синхронизация продолжается, но облачко не показывается.
 */
import { syncAnimationImages } from '../assets/assetLoader.ts'
import { subscribeCloudSync, type CloudSyncInfo } from '../utils/cloudSync.ts'

/** Сколько индикатор держится на экране после успешной синхронизации */
const SHOW_AFTER_SYNC_MS = 1500

/** Можно ли сейчас показывать индикатор: прелоадер или меню, но не игровой экран */
function isIndicatorAllowed(): boolean {
  if (document.querySelector('.game-screen')) return false
  return Boolean(document.querySelector('.preloader, .menu'))
}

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
  let currentStatus: CloudSyncInfo['status'] = 'off'

  function show(): void {
    if (!isIndicatorAllowed()) {
      hide()
      return
    }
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
    if (hideTimerId !== null) return
    hideTimerId = window.setTimeout(() => {
      hideTimerId = null
      indicator.classList.remove('active')
    }, SHOW_AFTER_SYNC_MS)
  }

  /** Приводит видимость индикатора в соответствие с экраном и статусом синхронизации */
  function refresh(): void {
    if (!isIndicatorAllowed()) {
      hide()
      return
    }
    if (currentStatus === 'syncing') {
      show()
    } else if (currentStatus === 'synced') {
      // Синхронизация завершилась — держим индикатор ещё 1.5 секунды
      if (indicator.classList.contains('active')) hideAfterDelay()
    } else {
      hide()
    }
  }

  const unsubscribe = subscribeCloudSync((info: CloudSyncInfo) => {
    currentStatus = info.status
    refresh()
  })

  // При смене экрана (меню → игра и обратно) сразу прячем/показываем индикатор
  let lastAllowed = isIndicatorAllowed()
  let scheduled = false
  const observer = new MutationObserver(() => {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      const allowed = isIndicatorAllowed()
      if (allowed === lastAllowed) return
      lastAllowed = allowed
      refresh()
    })
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  })

  return () => {
    unsubscribe()
    observer.disconnect()
    hide()
    indicator.remove()
  }
}
