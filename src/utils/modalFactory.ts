import { playSound } from '../state/audioManager.ts'
import { getState } from '../state/state.ts'
import { createCreditIcon } from './creditIcon.ts'
import { formatMoney } from './format.ts'
import { isBoostActive } from './warehouseBoost.ts'

/**
 * Результат создания модального окна
 */
export interface ModalHandle {
  /** Удалить оверлей из DOM */
  close: () => void
  /** Оверлей */
  overlay: HTMLElement
}

/**
 * Опции для создания модального окна
 */
export interface ModalOptions {
  /** CSS-класс оверлея */
  overlayClass: string
  /** Функция рендера содержимого модалки. Получает onClose в качестве аргумента */
  renderContent: (onClose: () => void) => HTMLElement
  /** Функция, вызываемая при закрытии (после удаления оверлея) */
  onClose?: () => void
  /** Закрытие по клику на оверлей (по умолчанию true) */
  closeOnOverlayClick?: boolean
  /**
   * Отложить показ до конца ускорения склада.
   * Нужно окнам-оповещениям от событий (награды, разблокировки, сюжеты И.О.):
   * во время буста игрок активно кликает, поэтому окна не должны перекрывать экран.
   * Окна, которые игрок открывает сам (магазин, смены, новости), опцию не передают.
   */
  deferDuringBoost?: boolean
  /** Звук, который играет в момент реального открытия окна (вместе с отложенным показом) */
  openSound?: string
}

/**
 * Отложенное окно: ждёт конца ускорения и пока на экране нет других окон.
 */
interface DeferredModal {
  /** Контейнер, в котором откроется оверлей */
  container: HTMLElement
  /** Собирает и показывает окно */
  open: () => void
}

/** Очередь отложенных окон: показываются по одному, в порядке постановки */
const deferredQueue: DeferredModal[] = []

/** Таймер проверки конца ускорения */
let deferredFlushTimer: number | null = null

/**
 * Проверяет очередь отложенных окон: показывает следующее, когда буст закончился
 * и в контейнере нет открытых окон. Пока открыто окно, вызванное игроком,
 * оповещение ждёт его закрытия.
 */
export function flushDeferredQueue(): void {
  if (deferredQueue.length === 0) return

  const next = deferredQueue[0]

  // Экран ускорения больше нет — окно не показываем
  if (!next.container.isConnected) {
    deferredQueue.shift()
    flushDeferredQueue()
    return
  }

  // Буст снова активен (жетон продлил действие) — переносим проверку
  if (isBoostActive(getState())) {
    scheduleDeferredFlush()
    return
  }

  // Игрок что-то открыл сам — не мешаем ему
  if (hasOpenModal(next.container)) return

  deferredQueue.shift()
  next.open()
}

/** Ставит проверку конца ускорения: показываем отложенные окна сразу после буста */
function scheduleDeferredFlush(): void {
  if (deferredQueue.length === 0) return

  const remaining = getState().boostActiveUntil - Date.now()
  const delay = Math.max(0, remaining) + 50

  // Один таймер на очередь: повторная постановка ничего не ломает
  if (deferredFlushTimer !== null) {
    window.clearTimeout(deferredFlushTimer)
  }
  deferredFlushTimer = window.setTimeout(() => {
    deferredFlushTimer = null
    flushDeferredQueue()
  }, delay)
}

/**
 * Снимает с очереди окна контейнера: вызывается при уходе с игрового экрана,
 * чтобы оповещения не открылись на чужом экране.
 */
export function cancelDeferredModals(container: HTMLElement): void {
  for (let i = deferredQueue.length - 1; i >= 0; i--) {
    if (deferredQueue[i].container === container) {
      deferredQueue.splice(i, 1)
    }
  }

  if (deferredQueue.length === 0 && deferredFlushTimer !== null) {
    window.clearTimeout(deferredFlushTimer)
    deferredFlushTimer = null
  }
}

/**
 * Создаёт модальное окно с оверлеем.
 * Инкапсулирует паттерн: оверлей + рендер контента + закрытие по клику на фон.
 */
export function createModal(
  container: HTMLElement,
  options: ModalOptions
): ModalHandle {
  const {
    overlayClass,
    renderContent,
    onClose,
    closeOnOverlayClick = true,
    deferDuringBoost = false,
    openSound,
  } = options

  const overlay = document.createElement('div')
  overlay.className = overlayClass

  let mounted = false
  let cancelled = false
  let modalEl: HTMLElement | null = null

  /** Собирает содержимое и добавляет оверлей в DOM */
  function open(): void {
    if (mounted || cancelled) return
    mounted = true

    if (openSound) playSound(openSound)

    modalEl = renderContent(() => close())
    overlay.appendChild(modalEl)
    container.appendChild(overlay)

    // Закрытие по клику на оверлей
    if (closeOnOverlayClick) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          close()
        }
      })
    }
  }

  function close(): void {
    // Отложенное окно ещё не показано — просто снимаем его с очереди
    if (!mounted) {
      cancelled = true
      const index = deferredQueue.findIndex((item) => item.open === open)
      if (index !== -1) deferredQueue.splice(index, 1)
      if (deferredQueue.length === 0 && deferredFlushTimer !== null) {
        window.clearTimeout(deferredFlushTimer)
        deferredFlushTimer = null
      }
      return
    }

    // модалка может вернуть cleanup-функцию (отписка от стейта и т.п.)
    const cleanup = (modalEl as (HTMLElement & { cleanup?: () => void }) | null)?.cleanup
    cleanup?.()
    overlay.remove()
    onClose?.()

    // Освободилось место — можно показывать следующее отложенное окно
    flushDeferredQueue()
  }

  // Во время ускорения оповещение-окно не показываем: игрок активно кликает
  if (deferDuringBoost && isBoostActive(getState())) {
    deferredQueue.push({ container, open })
    scheduleDeferredFlush()
    return { close, overlay }
  }

  open()
  return { close, overlay }
}

/**
 * Открыта ли сейчас какая-нибудь модалка.
 * Нужно наблюдателям событий: они не должны накладывать окно поверх окна.
 */
export function hasOpenModal(container: HTMLElement): boolean {
  return Array.from(container.children).some((child) => {
    const className = (child as HTMLElement).className
    return typeof className === 'string' && className.includes('overlay')
  })
}

/**
 * Закрывает верхнюю модалку контейнера через её штатную кнопку закрытия.
 * Нужно, чтобы обучающие окна не наслаивались на окно, из которого их открыли:
 * клик по кнопке прогоняет cleanup и onClose, поэтому хэндлы модалок остаются верными.
 */
export function closeTopModal(container: HTMLElement): void {
  const overlays = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el.querySelector('.modal-close-btn') !== null
  )
  const top = overlays[overlays.length - 1]
  top?.querySelector<HTMLElement>('.modal-close-btn')?.click()
}

/**
 * Показывает модальное окно с ошибкой.
 */
export function showErrorModal(
  container: HTMLElement,
  message: string
): ModalHandle {
  playSound('message')

  return createModal(container, {
    overlayClass: 'error-modal-overlay',
    renderContent: (onClose) => {
      const modal = document.createElement('div')
      modal.className = 'error-modal'

      const messageEl = document.createElement('p')
      messageEl.className = 'error-modal-message'
      messageEl.textContent = message
      modal.appendChild(messageEl)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'error-modal-close'
      closeBtn.textContent = 'OK'
      closeBtn.addEventListener('click', () => {
        playSound('click')
        onClose()
      })
      modal.appendChild(closeBtn)

      return modal
    },
  })
}

/**
 * Дополнительная строка в окне подтверждения: сумма, которую игрок получит.
 * Рендерится под сообщением с иконкой кредита.
 */
export interface ConfirmModalDetails {
  /** Подпись, например «К получению» */
  label: string
  /** Сумма */
  amount: number
}

/**
 * Показывает модальное окно подтверждения с кнопками «Да» и «Нет».
 * «Да» вызывает onYes; «Нет» и клик по фону просто закрывают окно.
 * @param details — необязательная строка с суммой к получению
 */
export function showConfirmModal(
  container: HTMLElement,
  message: string,
  onYes: () => void,
  details?: ConfirmModalDetails,
): ModalHandle {
  playSound('message')

  return createModal(container, {
    overlayClass: 'confirm-modal-overlay',
    renderContent: (onClose) => {
      const modal = document.createElement('div')
      modal.className = 'confirm-modal'

      const messageEl = document.createElement('p')
      messageEl.className = 'confirm-modal-message'
      messageEl.textContent = message
      modal.appendChild(messageEl)

      if (details) {
        const detailsEl = document.createElement('div')
        detailsEl.className = 'confirm-modal-details'

        const labelEl = document.createElement('span')
        labelEl.className = 'confirm-modal-details-label'
        labelEl.textContent = details.label
        detailsEl.appendChild(labelEl)

        const amountEl = document.createElement('span')
        amountEl.className = 'confirm-modal-details-amount'
        amountEl.append(formatMoney(details.amount), createCreditIcon())
        detailsEl.appendChild(amountEl)

        modal.appendChild(detailsEl)
      }

      const actions = document.createElement('div')
      actions.className = 'confirm-modal-actions'

      const noBtn = document.createElement('button')
      noBtn.type = 'button'
      noBtn.className = 'confirm-modal-btn confirm-modal-btn-no'
      noBtn.textContent = 'Нет'
      noBtn.addEventListener('click', () => {
        playSound('click')
        onClose()
      })
      actions.appendChild(noBtn)

      const yesBtn = document.createElement('button')
      yesBtn.type = 'button'
      yesBtn.className = 'confirm-modal-btn confirm-modal-btn-yes'
      yesBtn.textContent = 'Да'
      yesBtn.addEventListener('click', () => {
        onClose()
        onYes()
      })
      actions.appendChild(yesBtn)

      modal.appendChild(actions)
      return modal
    },
  })
}
