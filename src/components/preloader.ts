import { createCoinAnimation } from '../effects/coinAnimation.ts'
import { DISCLAIMER_TEXT } from '../data/disclaimer.ts'

/** Дисклеймер, показываемый при запуске игры */
export const PRELOADER_DISCLAIMER = DISCLAIMER_TEXT

/**
 * Создаёт прелоадер с анимацией монетки
 * @param disclaimer - Необязательный текст дисклеймера внизу прелоадера
 * @returns HTMLElement прелоадера
 */
export function createPreloader(disclaimer?: string): HTMLElement {
  const preloader = document.createElement('div')
  preloader.className = 'preloader'

  const spinner = document.createElement('div')
  spinner.className = 'preloader-spinner'

  // Добавляем анимацию монетки
  const coinAnimation = createCoinAnimation(64)
  spinner.appendChild(coinAnimation)

  const message = document.createElement('div')
  message.className = 'preloader-message'
  message.textContent = 'Загрузка...'

  preloader.appendChild(spinner)
  preloader.appendChild(message)

  if (disclaimer) {
    const disclaimerEl = document.createElement('div')
    disclaimerEl.className = 'preloader-disclaimer'
    disclaimerEl.textContent = disclaimer
    preloader.appendChild(disclaimerEl)
  }

  return preloader
}

/**
 * Показывает прелоадер в контейнере
 * @param container - Контейнер для прелоадера
 * @param disclaimer - Необязательный текст дисклеймера
 * @returns Прелоадер (для последующего удаления)
 */
export function showPreloader(container: HTMLElement, disclaimer?: string): HTMLElement {
  const preloader = createPreloader(disclaimer)
  container.appendChild(preloader)
  return preloader
}

/**
 * Скрывает прелоадер
 * @param preloader - Элемент прелоадера
 */
export function hidePreloader(preloader: HTMLElement): void {
  preloader.style.opacity = '0'
  preloader.style.transition = 'opacity 0.3s ease'
  
  setTimeout(() => {
    preloader.remove()
  }, 300)
}
