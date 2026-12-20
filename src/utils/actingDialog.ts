import type { IntroLine } from '../data/intro.ts'
import { ACTING_MANAGER_PROFILE } from '../data/actingManager.ts'
import { mastersImages } from '../assets/assetLoader.ts'
import { createModal, type ModalHandle } from './modalFactory.ts'
import { playSound } from '../state/audioManager.ts'

export interface ActingDialogOptions {
  /** Реплики диалога: показываются по одной */
  lines: readonly IntroLine[]
  /** Подпись основной кнопки на промежуточных репликах */
  nextLabel?: string
  /** Подпись основной кнопки на последней реплике */
  finalLabel: string
  /** Действие основной кнопки на последней реплике (окно уже закрыто) */
  onFinal: () => void
  /** Подпись второстепенной кнопки — видна только на последней реплике */
  secondaryLabel?: string
  /** Действие второстепенной кнопки (окно уже закрыто) */
  onSecondary?: () => void
  /** Колбэк после закрытия окна */
  onClose?: () => void
  /** Отложить показ до конца ускорения склада (для окон-оповещений от событий) */
  deferDuringBoost?: boolean
  /** Вызывается в момент реального показа окна (после возможной задержки) */
  onOpen?: () => void
}

/**
 * Диалог И.О.: портрет, реплики с кнопкой «Далее» и финальным действием.
 * Общий каркас для обучающих окон — разметка и классы совпадают со стартовым
 * приветствием, поэтому отдельные стили не нужны.
 */
export function showActingDialog(
  container: HTMLElement,
  options: ActingDialogOptions
): ModalHandle {
  const {
    lines,
    nextLabel = 'Далее',
    finalLabel,
    onFinal,
    secondaryLabel,
    onSecondary,
    onClose,
    deferDuringBoost = false,
    onOpen,
  } = options
  const lastIndex = lines.length - 1

  return createModal(container, {
    overlayClass: 'intro-overlay',
    closeOnOverlayClick: false,
    onClose,
    deferDuringBoost,
    openSound: 'message',
    renderContent: (close) => {
      onOpen?.()
      let index = 0

      const modal = document.createElement('div')
      modal.className = 'intro-modal'

      const portraitSrc = mastersImages['actingFirstMet']
      if (portraitSrc) {
        const portrait = document.createElement('img')
        portrait.className = 'intro-portrait'
        portrait.src = portraitSrc
        portrait.alt = ACTING_MANAGER_PROFILE.name
        portrait.draggable = false
        modal.appendChild(portrait)
      }

      const dialog = document.createElement('div')
      dialog.className = 'intro-dialog'

      const name = document.createElement('div')
      name.className = 'intro-name'
      name.textContent = 'И.О.'
      dialog.appendChild(name)

      const bubble = document.createElement('div')
      bubble.className = 'intro-bubble'
      dialog.appendChild(bubble)

      const title = document.createElement('div')
      title.className = 'intro-line-title'
      bubble.appendChild(title)

      const text = document.createElement('p')
      text.className = 'intro-line-text'
      bubble.appendChild(text)

      const actions = document.createElement('div')
      actions.className = 'intro-actions'

      // Второстепенная кнопка — только на последней реплике
      const secondaryBtn = document.createElement('button')
      secondaryBtn.type = 'button'
      secondaryBtn.className = 'intro-later-btn'
      secondaryBtn.textContent = secondaryLabel ?? ''
      secondaryBtn.hidden = true
      actions.appendChild(secondaryBtn)

      const nextBtn = document.createElement('button')
      nextBtn.type = 'button'
      nextBtn.className = 'intro-next-btn'
      actions.appendChild(nextBtn)
      dialog.appendChild(actions)

      // Точки прогресса: одна на реплику
      const progress = document.createElement('div')
      progress.className = 'intro-progress'
      const dots: HTMLElement[] = []
      for (let i = 0; i < lines.length; i++) {
        const dot = document.createElement('span')
        dot.className = 'intro-dot'
        progress.appendChild(dot)
        dots.push(dot)
      }
      dialog.appendChild(progress)

      /** Отрисовывает текущую реплику */
      const render = (): void => {
        const line = lines[index]
        title.textContent = line.title ?? ''
        title.hidden = !line.title
        text.textContent = line.text

        const isLast = index === lastIndex
        nextBtn.textContent = isLast ? finalLabel : nextLabel
        // Шеврон «далее» уместен на пролистывании, на финальной кнопке действия — нет
        nextBtn.classList.toggle('intro-next-btn-buy', isLast)
        secondaryBtn.hidden = !isLast || !secondaryLabel

        dots.forEach((dot, i) => {
          dot.classList.toggle('intro-dot-active', i === index)
        })

        // Перезапуск анимации появления текста при смене реплики
        bubble.classList.remove('intro-bubble-enter')
        void bubble.offsetWidth
        bubble.classList.add('intro-bubble-enter')
      }

      nextBtn.addEventListener('click', () => {
        playSound('click')
        if (index < lastIndex) {
          index++
          render()
          return
        }
        close()
        onFinal()
      })

      secondaryBtn.addEventListener('click', () => {
        playSound('click')
        close()
        onSecondary?.()
      })

      render()

      modal.appendChild(dialog)
      return modal
    },
  })
}
