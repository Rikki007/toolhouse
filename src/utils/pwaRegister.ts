import { isTelegramWebApp } from './telegramWebApp.ts'

/**
 * Регистрация service worker и баннер обновления.
 * Вызывать только в production-сборке: SW в dev ломает HMR Vite.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return

  // Просим браузер не вытеснять данные приложения (сейв в localStorage)
  if (navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {
      // Отказ не критичен: игра просто работает без гарантии сохранности
    })
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        // Новая версия могла быть найдена ещё в прошлый визит
        if (registration.waiting) offerUpdate(registration.waiting)

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            // 'installed' при уже работающем контроллере — это новая версия
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              offerUpdate(installing)
            }
          })
        })
      })
      .catch(() => {
        // Без SW игра просто работает без офлайна
      })

    // Новый SW перехватил управление — перезагружаем страницу со свежей версией
    let reloading = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return
      reloading = true
      location.reload()
    })
  })
}

let bannerShown = false

/**
 * Предлагает обновление: в обычном браузере — плашкой с кнопкой,
 * в Telegram Mini App — сразу, без спроса (иначе WebView остаётся на старом кэше).
 */
function offerUpdate(worker: ServiceWorker): void {
  if (isTelegramWebApp()) {
    worker.postMessage('SKIP_WAITING')
    return
  }
  showUpdateBanner(worker)
}

/** Плашка «Доступна новая версия»: обновление только по явному нажатию */
function showUpdateBanner(worker: ServiceWorker): void {
  if (bannerShown) return
  bannerShown = true

  const banner = document.createElement('div')
  banner.className = 'pwa-update-banner'

  const text = document.createElement('span')
  text.textContent = 'Доступна новая версия'
  banner.appendChild(text)

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pwa-update-button'
  button.textContent = 'Обновить'
  button.addEventListener('click', () => {
    button.disabled = true
    button.textContent = 'Обновление…'
    worker.postMessage('SKIP_WAITING')
  })
  banner.appendChild(button)

  // Баннер вешаем на body, а не в #app: экраны внутри #app перерисовываются
  document.body.appendChild(banner)
}
