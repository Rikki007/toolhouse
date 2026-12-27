/**
 * Интеграция с Telegram WebApp SDK.
 *
 * При запуске внутри Telegram разворачивает Mini App на весь экран
 * (ready + expand) и перехватывает системную кнопку «Назад»:
 * - открыта модалка — закрывает верхнюю;
 * - иначе вызывает обработчик текущего экрана (например, выход в меню);
 * - идти некуда — кнопка скрыта, и Telegram сам закрывает Mini App.
 */

/** Кнопка «Назад» Telegram (Bot API 6.1+) */
interface TelegramBackButton {
  isVisible: boolean
  show(): void
  hide(): void
  onClick(callback: () => void): void
  offClick(callback: () => void): void
}

/** Неподписанные (удобные) данные запуска Mini App */
interface TelegramWebAppInitDataUnsafe {
  start_param?: string
  user?: {
    id?: number
    username?: string
  }
}

/** Используемая часть API Telegram WebApp */
interface TelegramWebApp {
  initData?: string
  initDataUnsafe?: TelegramWebAppInitDataUnsafe
  platform?: string
  version?: string
  isExpanded?: boolean
  ready(): void
  expand(): void
  isVersionAtLeast?(version: string): boolean
  BackButton?: TelegramBackButton
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
  }
}

/** Селекторы кнопок закрытия модалок (в порядке приоритета) */
const MODAL_CLOSE_SELECTORS = [
  '.modal-close-btn',
  '.skill-modal-close',
  '.shop-modal-close',
  '.error-modal-close',
  '.confirm-modal-btn-no',
]

let webApp: TelegramWebApp | null = null
let backHandler: (() => void) | null = null
let backButtonBound = false
let overlayObserver: MutationObserver | null = null

/** Запущено ли приложение внутри Telegram, а не в обычном браузере */
export function isTelegramWebApp(): boolean {
  const app = window.Telegram?.WebApp
  if (!app) return false
  return Boolean(app.initData) || Boolean(app.platform && app.platform !== 'unknown')
}

/**
 * Подписанная строка initData для проверки на сервере (Edge Function telegram-auth).
 * Пустая строка — приложение открыто не из Telegram.
 */
export function getTelegramInitData(): string {
  return window.Telegram?.WebApp?.initData ?? ''
}

/**
 * Параметр startapp из deep link (одноразовый токен привязки профиля).
 * Сначала берём из initDataUnsafe, иначе вытаскиваем из подписанной строки initData.
 */
export function getTelegramStartParam(): string {
  const app = window.Telegram?.WebApp
  const unsafeParam = app?.initDataUnsafe?.start_param
  if (unsafeParam) return unsafeParam
  const initData = app?.initData ?? ''
  if (!initData) return ''
  try {
    return new URLSearchParams(initData).get('start_param') ?? ''
  } catch {
    return ''
  }
}

/**
 * Инициализация Telegram WebApp: вызывается один раз при старте приложения.
 * Вне Telegram разворачивать нечего — методы SDK безопасны, но ничего не делают.
 */
export function initTelegramWebApp(): void {
  const app = window.Telegram?.WebApp
  if (!app) return

  try {
    app.ready()
    app.expand()
  } catch (error) {
    console.error('Не удалось развернуть Telegram Mini App', error)
  }

  if (!isTelegramWebApp()) return
  webApp = app
  bindBackButton()
  observeModals()
  syncBackButton()
}

/**
 * Задаёт действие системной кнопки «Назад» для текущего экрана.
 * null — идти некуда (кнопка скрывается, если нет открытых модалок).
 */
export function setTelegramBackHandler(handler: (() => void) | null): void {
  backHandler = handler
  syncBackButton()
}

/** Подписывает Telegram BackButton на обработчик (один раз) */
function bindBackButton(): void {
  if (backButtonBound) return
  const backButton = webApp?.BackButton
  if (!backButton) return
  if (webApp?.isVersionAtLeast && !webApp.isVersionAtLeast('6.1')) return
  backButton.onClick(handleBackButtonClick)
  backButtonBound = true
}

/** Нажатие системной кнопки «Назад» */
function handleBackButtonClick(): void {
  if (closeTopModal()) return
  backHandler?.()
}

/**
 * Открытые модальные окна — прямые дети #app с классом «overlay»
 * (или корень .skill-modal, внутри которого лежит .skill-modal-overlay).
 */
function getOpenModalRoots(): HTMLElement[] {
  const app = document.getElementById('app')
  if (!app) return []
  return Array.from(app.children).filter((el): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false
    if (el.classList.contains('preloader')) return false
    const className = typeof el.className === 'string' ? el.className : ''
    if (className.includes('overlay')) return true
    return el.querySelector('.skill-modal-overlay') !== null
  })
}

/**
 * Закрывает верхнюю модалку, если она открыта.
 * @returns true, если модалка была (нажатие «Назад» поглощено)
 */
function closeTopModal(): boolean {
  const roots = getOpenModalRoots()
  const top = roots[roots.length - 1]
  if (!top) return false

  // Лутбокс: его кнопки — действия с наградой («Забрать»/«Продать»),
  // «Назад» не должен случайно продать предмет — просто поглощаем нажатие
  if (top.classList.contains('lootbox-modal-overlay')) return true

  for (const selector of MODAL_CLOSE_SELECTORS) {
    const closeBtn = top.querySelector<HTMLElement>(selector)
    if (closeBtn) {
      closeBtn.click()
      return true
    }
  }

  // Отдельной кнопки закрытия нет — кликаем по оверлею (закрытие по фону)
  const overlay = top.classList.contains('skill-modal')
    ? top.querySelector<HTMLElement>('.skill-modal-overlay')
    : top
  overlay?.click()
  return true
}

/** Показывает BackButton, когда есть куда возвращаться или что закрыть */
function syncBackButton(): void {
  const backButton = webApp?.BackButton
  if (!backButton) return
  const needed = backHandler !== null || getOpenModalRoots().length > 0
  if (needed === backButton.isVisible) return
  if (needed) backButton.show()
  else backButton.hide()
}

/** Следит за появлением/закрытием модалок, чтобы обновлять видимость BackButton */
function observeModals(): void {
  const app = document.getElementById('app')
  if (!app || overlayObserver) return
  overlayObserver = new MutationObserver(syncBackButton)
  overlayObserver.observe(app, { childList: true })
}
