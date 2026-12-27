/**
 * Модалка выбора сейва при первом входе в привязанный к Telegram профиль:
 * в браузере и в Telegram разный прогресс. Закрыть по фону нельзя — игрок
 * должен выбрать, какой прогресс продолжить; проигравший уйдёт в резерв.
 */
import { createModal } from '../utils/modalFactory.ts'
import { playSound } from '../state/audioManager.ts'
import { formatMoney } from '../utils/format.ts'
import { createCreditIcon } from '../utils/creditIcon.ts'

export type SaveConflictChoice = 'browser' | 'telegram'

export interface SaveConflictInfo {
  /** Кредиты в браузерном сейве */
  browserMoney: number
  /** Кредиты в сейве из Telegram */
  telegramMoney: number
}

/** Строка сводки: название сейва и количество кредитов */
function createSummaryRow(label: string, money: number): HTMLElement {
  const row = document.createElement('div')
  row.className = 'save-conflict-summary-row'

  const labelEl = document.createElement('span')
  labelEl.className = 'confirm-modal-details-label'
  labelEl.textContent = label
  row.appendChild(labelEl)

  const amountEl = document.createElement('span')
  amountEl.className = 'confirm-modal-details-amount'
  amountEl.append(formatMoney(money), createCreditIcon())
  row.appendChild(amountEl)

  return row
}

/**
 * Показывает окно выбора сейва.
 * Возвращает выбор игрока: 'browser' или 'telegram'.
 */
export function showSaveConflictModal(
  container: HTMLElement,
  info: SaveConflictInfo,
): Promise<SaveConflictChoice> {
  return new Promise((resolve) => {
    let choice: SaveConflictChoice | null = null

    createModal(container, {
      overlayClass: 'confirm-modal-overlay save-conflict-overlay',
      closeOnOverlayClick: false,
      openSound: 'message',
      renderContent: (onClose) => {
        const modal = document.createElement('div')
        modal.className = 'confirm-modal save-conflict-modal'

        const title = document.createElement('p')
        title.className = 'confirm-modal-message save-conflict-title'
        title.textContent = 'Найден сейв в браузере'
        modal.appendChild(title)

        const text = document.createElement('p')
        text.className = 'save-conflict-text'
        text.textContent =
          'В браузере и в Telegram разный прогресс. Какой продолжить? Проигранный сейв сохраним в резерв.'
        modal.appendChild(text)

        const summary = document.createElement('div')
        summary.className = 'save-conflict-summary'
        summary.appendChild(createSummaryRow('Браузер', info.browserMoney))
        summary.appendChild(createSummaryRow('Telegram', info.telegramMoney))
        modal.appendChild(summary)

        const actions = document.createElement('div')
        actions.className = 'save-conflict-actions'

        const browserBtn = document.createElement('button')
        browserBtn.type = 'button'
        browserBtn.className = 'confirm-modal-btn confirm-modal-btn-yes save-conflict-btn'
        browserBtn.textContent = 'Продолжить из браузера'
        browserBtn.addEventListener('click', () => {
          playSound('click')
          choice = 'browser'
          onClose()
        })
        actions.appendChild(browserBtn)

        const telegramBtn = document.createElement('button')
        telegramBtn.type = 'button'
        telegramBtn.className = 'confirm-modal-btn confirm-modal-btn-no save-conflict-btn'
        telegramBtn.textContent = 'Продолжить из Telegram'
        telegramBtn.addEventListener('click', () => {
          playSound('click')
          choice = 'telegram'
          onClose()
        })
        actions.appendChild(telegramBtn)

        modal.appendChild(actions)
        return modal
      },
      onClose: () => {
        resolve(choice ?? 'telegram')
      },
    })
  })
}
