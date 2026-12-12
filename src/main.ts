import './styles/variables.css'
import './styles/buttons.css'
import './styles/menu.css'
import './styles/about.css'
import './styles/settings.css'
import './styles/share.css'
import './styles/tutorial.css'
import './styles/modalsWindows.css'
import './styles/cards.css'
import './styles/skills.css'
import './styles/game.css'
import { renderMenu } from './ui/menu.ts'
import { renderAbout } from './ui/about.ts'
import { renderSettings } from './ui/settings.ts'
import { renderShare } from './ui/share.ts'
import { renderTutorial } from './ui/tutorial.ts'
import { renderGameScreen } from './ui/gameScreen.ts'
import { maybeShowIntro } from './components/introModal.ts'
import { getState } from './state/state.ts'
import { setTheme } from './state/settingsStore.ts'
import { initEquipmentImages, initSkillsImages, getAllAssetUrls } from './assets/assetLoader.ts'
import { showPreloader, hidePreloader, PRELOADER_DISCLAIMER } from './components/preloader.ts'
import { preloadImagesAll } from './utils/assetPreloader.ts'
import { initAudioFromSettings } from './state/audioManager.ts'
import { registerServiceWorker } from './utils/pwaRegister.ts'

// Инициализация изображений техники
initEquipmentImages()

// Инициализация изображений навыков
initSkillsImages()

// Инициализация аудио из настроек
initAudioFromSettings()

// PWA: офлайн-режим и обновления — только в production, в dev SW ломает HMR
if (import.meta.env.PROD) registerServiceWorker()

const app = document.querySelector<HTMLDivElement>('#app')!

let currentCleanup: (() => void) | null = null

/**
 * Готовит #app к отрисовке нового экрана.
 * Класс сбрасывается обязательно: renderGameScreen ставит #app класс .game-screen,
 * и если его не снять, меню унаследует стили игрового экрана.
 */
function resetAppScreen(): void {
  app.className = ''
  app.innerHTML = ''
}

// Загружаем дефолтные настройки для старта
const initialSettings = getState().settings
setTheme(initialSettings.theme)

// Показываем прелоадер при старте
let preloader = showPreloader(app, PRELOADER_DISCLAIMER)

/** Момент показа стартового прелоадера — чтобы выдержать минимальную длительность */
const preloaderShownAt = Date.now()

/** Загрузка всех картинок игры: разрешается, когда они все в кэше браузера */
const assetsLoaded = preloadImagesAll(getAllAssetUrls())

/**
 * Скрывает стартовый прелоадер, когда истекла минимальная длительность И
 * все картинки загрузились. Если данные грузятся быстрее minDuration —
 * прелоадер всё равно провисит minDuration.
 * Не создаёт второй прелоадер поверх первого.
 */
async function waitAndHideStartPreloader(minDuration: number = 3000): Promise<void> {
  await Promise.all([
    new Promise<void>((resolve) => {
      const tick = () => {
        if (Date.now() - preloaderShownAt >= minDuration) resolve()
        else setTimeout(tick, 100)
      }
      tick()
    }),
    assetsLoaded,
  ])
  hidePreloader(preloader)
}

/**
 * Показывает прелоадер минимум на указанное время
 * @param minDuration - Минимальное время показа в миллисекундах
 * @returns Promise, который разрешится после завершения прелоадера
 */
function showPreloaderWithMinDuration(minDuration: number = 2000): Promise<void> {
  return new Promise((resolve) => {
    const startTime = Date.now()
    preloader = showPreloader(app)
    
    const checkDuration = () => {
      const elapsed = Date.now() - startTime
      if (elapsed >= minDuration) {
        hidePreloader(preloader)
        resolve()
      } else {
        requestAnimationFrame(checkDuration)
      }
    }
    
    requestAnimationFrame(checkDuration)
  })
}

export async function showMenu(): Promise<void> {
  // Очищаем интервалы кликера
  if (app.dataset.clickerIntervalId) {
    clearInterval(Number(app.dataset.clickerIntervalId))
    delete app.dataset.clickerIntervalId
  }
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  const menuCleanup = await renderMenu(app, { onPlay: showGame, onTutorial: showTutorial, onSettings: showSettings, onAbout: showAbout, onShare: showShare })
  currentCleanup = menuCleanup.cleanup
}

export async function showGame(): Promise<void> {
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  const gameCleanup = await renderGameScreen(app, showMenu, showSettings)
  currentCleanup = gameCleanup
  // Показываем прелоадер минимум 2 секунды при переходе из меню в игру
  await showPreloaderWithMinDuration(2000)
  // Стартовое приветствие И.О. — только при первом входе в игру
  maybeShowIntro(app)
}

export async function showSettings(): Promise<void> {
  // Очищаем интервалы кликера
  if (app.dataset.clickerIntervalId) {
    clearInterval(Number(app.dataset.clickerIntervalId))
    delete app.dataset.clickerIntervalId
  }
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  await renderSettings(app, showMenu)
  // Показываем прелоадер минимум 2 секунды
  await showPreloaderWithMinDuration(2000)
}

export async function showAbout(): Promise<void> {
  // Очищаем интервалы кликера
  if (app.dataset.clickerIntervalId) {
    clearInterval(Number(app.dataset.clickerIntervalId))
    delete app.dataset.clickerIntervalId
  }
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  renderAbout(app, showMenu)
  // Показываем прелоадер минимум 2 секунды
  await showPreloaderWithMinDuration(2000)
}

export async function showShare(): Promise<void> {
  // Очищаем интервалы кликера
  if (app.dataset.clickerIntervalId) {
    clearInterval(Number(app.dataset.clickerIntervalId))
    delete app.dataset.clickerIntervalId
  }
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  const shareCleanup = renderShare(app, showMenu)
  currentCleanup = shareCleanup.cleanup
  // Показываем прелоадер минимум 2 секунды
  await showPreloaderWithMinDuration(2000)
}

export async function showTutorial(): Promise<void> {
  // Очищаем интервалы кликера
  if (app.dataset.clickerIntervalId) {
    clearInterval(Number(app.dataset.clickerIntervalId))
    delete app.dataset.clickerIntervalId
  }
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  renderTutorial(app, showMenu)
  // Показываем прелоадер минимум 2 секунды
  await showPreloaderWithMinDuration(2000)
}

// Скрываем прелоадер после полной загрузки страницы
window.addEventListener('load', async () => {
  // Держим прелоадер, пока не загрузятся все картинки, но не меньше 2 секунд
  await waitAndHideStartPreloader(2000)
  await showMenu()
})

// Переезд на новый склад после концовки: состояние уже сброшено (beginNewWarehouse),
// остаётся заново собрать игровой экран с новыми данными.
window.addEventListener('toolhouse:new-warehouse', () => {
  void showGame()
})