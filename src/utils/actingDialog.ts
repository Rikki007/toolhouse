import type { IntroLine } from '../data/intro.ts'
import { ACTING_MANAGER_PROFILE } from '../data/actingManager.ts'
import { mastersImages, riggingImages, storyImages } from '../assets/assetLoader.ts'
import { createModal, type ModalHandle } from './modalFactory.ts'
import { playSound } from '../state/audioManager.ts'

/** Вариант выбора на последней реплике диалога */
export interface ActingDialogChoice {
  /** Подпись кнопки */
  label: string
  /** Действие после выбора (окно уже закрыто) */
  onSelect: () => void
}

export interface ActingDialogOptions {
  /** Реплики диалога: показываются по одной */
  lines: readonly IntroLine[]
  /** Имя говорящего (по умолчанию — И.О.) */
  speakerName?: string
  /** Картинка-портрет говорящего (по умолчанию — портрет И.О.) */
  portraitSrc?: string
  /** Не показывать портрет (например, окно записки) */
  hidePortrait?: boolean
  /** Подпись основной кнопки на промежуточных репликах */
  nextLabel?: string
  /** Подпись основной кнопки на последней реплике */
  finalLabel?: string
  /** Действие основной кнопки на последней реплике (окно уже закрыто) */
  onFinal?: () => void
  /** Подпись второстепенной кнопки — видна только на последней реплике */
  secondaryLabel?: string
  /** Действие второстепенной кнопки (окно уже закрыто) */
  onSecondary?: () => void
  /** Варианты выбора на последней реплике (вместо основной кнопки) */
  choices?: readonly ActingDialogChoice[]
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
    speakerName,
    portraitSrc,
    hidePortrait = false,
    nextLabel = 'Далее',
    finalLabel,
    onFinal,
    secondaryLabel,
    onSecondary,
    choices,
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

      const resolvedPortrait = hidePortrait
        ? ''
        : (portraitSrc ?? mastersImages['actingFirstMet'])
      if (resolvedPortrait) {
        const portrait = document.createElement('img')
        portrait.className = 'intro-portrait'
        portrait.src = resolvedPortrait
        portrait.alt = speakerName ?? ACTING_MANAGER_PROFILE.name
        portrait.draggable = false
        modal.appendChild(portrait)
      }

      const dialog = document.createElement('div')
      dialog.className = 'intro-dialog'

      const name = document.createElement('div')
      name.className = 'intro-name'
      name.textContent = speakerName ?? 'И.О.'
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

      // Картинка-улика под описанием (если задана у реплики)
      const lineImage = document.createElement('img')
      lineImage.className = 'intro-line-image'
      lineImage.alt = ''
      lineImage.draggable = false
      lineImage.hidden = true
      bubble.appendChild(lineImage)

      // Несколько картинок в ряд (например, комплект снаряжения)
      const lineImagesRow = document.createElement('div')
      lineImagesRow.className = 'intro-line-images'
      lineImagesRow.hidden = true
      bubble.appendChild(lineImagesRow)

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

      // Контейнер вариантов выбора — только на последней реплике
      const choicesContainer = document.createElement('div')
      choicesContainer.className = 'intro-choices'
      choicesContainer.hidden = true
      actions.appendChild(choicesContainer)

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

      /** Перерисовывает кнопки выбора для последней реплики */
      const renderChoices = (): void => {
        choicesContainer.replaceChildren()
        if (!choices || choices.length === 0) {
          choicesContainer.hidden = true
          return
        }
        for (const choice of choices) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'intro-next-btn intro-next-btn-buy intro-choice-btn'
          btn.textContent = choice.label
          btn.addEventListener('click', () => {
            playSound('click')
            close()
            choice.onSelect()
          })
          choicesContainer.appendChild(btn)
        }
        choicesContainer.hidden = false
      }

      /** Находит картинку по ключу среди сюжетных и снаряжения */
      const resolveImage = (key: string): string => storyImages[key] || riggingImages[key] || ''

      /** Отрисовывает картинки реплики: одну крупную или ряд маленьких */
      const renderImages = (line: IntroLine): void => {
        const keys = line.imageKeys ?? []
        if (keys.length > 0) {
          lineImage.hidden = true
          lineImage.removeAttribute('src')
          lineImagesRow.replaceChildren()
          for (const key of keys) {
            const src = resolveImage(key)
            if (!src) continue
            const img = document.createElement('img')
            img.className = 'intro-line-image intro-line-image-small'
            img.src = src
            img.alt = ''
            img.draggable = false
            lineImagesRow.appendChild(img)
          }
          lineImagesRow.hidden = lineImagesRow.children.length === 0
          return
        }

        lineImagesRow.hidden = true
        lineImagesRow.replaceChildren()
        const imageSrc = line.imageKey ? resolveImage(line.imageKey) : ''
        if (imageSrc) {
          lineImage.src = imageSrc
          lineImage.hidden = false
        } else {
          lineImage.hidden = true
          lineImage.removeAttribute('src')
        }
      }

      /** Отрисовывает текущую реплику */
      const render = (): void => {
        const line = lines[index]
        title.textContent = line.title ?? ''
        title.hidden = !line.title
        text.textContent = line.text

        renderImages(line)

        const isLast = index === lastIndex
        const hasChoices = Boolean(choices && choices.length > 0)
        nextBtn.textContent = isLast ? (finalLabel ?? nextLabel) : nextLabel
        // Шеврон «далее» уместен на пролистывании, на финальной кнопке действия — нет
        nextBtn.classList.toggle('intro-next-btn-buy', isLast)
        nextBtn.hidden = isLast && hasChoices
        secondaryBtn.hidden = !isLast || !secondaryLabel || hasChoices

        if (isLast) {
          renderChoices()
        } else {
          choicesContainer.hidden = true
        }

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
        onFinal?.()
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
