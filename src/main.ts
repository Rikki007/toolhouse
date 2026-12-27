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
import { getState, applyRemoteState, updateState } from './state/state.ts'
import { setTheme } from './state/settingsStore.ts'
import { initEquipmentImages, initSkillsImages, getAllAssetUrls } from './assets/assetLoader.ts'
import { showPreloader, hidePreloader, PRELOADER_DISCLAIMER } from './components/preloader.ts'
import { preloadImagesAll } from './utils/assetPreloader.ts'
import { initAudioFromSettings } from './state/audioManager.ts'
import { registerServiceWorker } from './utils/pwaRegister.ts'
import { initSyncIndicator } from './components/syncIndicator.ts'
import { initTelegramWebApp, setTelegramBackHandler } from './utils/telegramWebApp.ts'
import {
  initCloudSync,
  registerCloudSyncHooks,
  startCloudSync,
  pullSave,
  pushSave,
  getPendingTelegramConflict,
  resolveTelegramConflict,
} from './utils/cloudSync.ts'
import { showSaveConflictModal } from './components/saveConflictModal.ts'

// Инициализация изображений техники
initEquipmentImages()

// Инициализация изображений навыков
initSkillsImages()

// Инициализация аудио из настроек
initAudioFromSettings()

// Telegram Mini App: ready + expand, перехват системной кнопки «Назад»
initTelegramWebApp()

// PWA: офлайн-режим и обновления — только в production, в dev SW ломает HMR
if (import.meta.env.PROD) registerServiceWorker()

// Индикатор синхронизации в правом верхнем углу (живёт на body, виден на всех экранах)
initSyncIndicator()

// ==================== ОБЛАЧНАЯ СИНХРОНИЗАЦИЯ ====================

const app = document.querySelector<HTMLDivElement>('#app')!

/** Главное меню отрисовано — можно показывать окна поверх него */
let resolveMenuReady: (() => void) | null = null
let menuReadyResolved = false
const menuReady = new Promise<void>((resolve) => {
  resolveMenuReady = resolve
})

function markMenuReady(): void {
  if (menuReadyResolved) return
  menuReadyResolved = true
  resolveMenuReady?.()
}

/**
 * Инициализация облачного сейва (Supabase, анонимный вход).
 * Не блокирует загрузку: игра стартует на localStorage, синк идёт в фоне.
 * При старте: подтягиваем сейв из облака, если он свежее локального,
 * и запускаем периодические выгрузки.
 */
async function initCloudSyncFlow(): Promise<void> {
  registerCloudSyncHooks({
    getSnapshot: getState,
    onRemoteLoaded: applyRemoteState,
    touchSave: () => updateState({ lastSaveTime: Date.now() }),
  })

  await initCloudSync()

  // Переключились на привязанный к Telegram профиль, а сейвы в браузере
  // и Telegram разные — спрашиваем игрока, какой прогресс продолжить.
  const conflict = getPendingTelegramConflict()
  if (conflict) {
    await menuReady
    const browserMoney =
      typeof conflict.browserSave.data.money === 'number' ? conflict.browserSave.data.money : 0
    const choice = await showSaveConflictModal(app, {
      browserMoney,
      telegramMoney: conflict.telegramSave.money,
    })
    await resolveTelegramConflict(choice)
  }

  // Автосинхронизация работает сразу и без действий игрока:
  // подтягиваем облачный сейв, если он свежее локального, и запускаем
  // периодические выгрузки (каждые 5 минут, online, скрытие вкладки).
  const loaded = await pullSave()
  if (loaded) {
    // Облачный сейв свежее: перерисовываем текущий экран с новыми данными
    if (document.querySelector('#app')?.classList.contains('game-screen')) {
      await showGame()
    }
  }
  startCloudSync()
  void pushSave({ reason: 'start' })
}

void initCloudSyncFlow()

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
    // Локальная ссылка: если игрок успеет уйти с экрана, чужой прелоадер не пострадает
    const currentPreloader = showPreloader(app)
    
    const checkDuration = () => {
      const elapsed = Date.now() - startTime
      if (elapsed >= minDuration) {
        hidePreloader(currentPreloader)
        resolve()
      } else {
        requestAnimationFrame(checkDuration)
      }
    }
    
    requestAnimationFrame(checkDuration)
  })
}

export async function showMenu(): Promise<void> {
  // Главное меню — корневой экран: системной кнопке «Назад» идти некуда
  setTelegramBackHandler(null)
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
  // Меню готово — можно показывать окно конфликта сейвов
  markMenuReady()
}

export async function showGame(): Promise<void> {
  currentCleanup?.()
  currentCleanup = null
  resetAppScreen()
  const gameCleanup = await renderGameScreen(app, showMenu, showSettings)
  currentCleanup = gameCleanup
  // В игре системная «Назад» возвращает в меню, а не закрывает Mini App
  setTelegramBackHandler(() => { void showMenu() })
  // Показываем прелоадер минимум 2 секунды при переходе из меню в игру
  await showPreloaderWithMinDuration(2000)
  // Игрок мог уйти с экрана во время прелоадера — приветствие показываем только в игре
  if (currentCleanup === gameCleanup) maybeShowIntro(app)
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
  setTelegramBackHandler(() => { void showMenu() })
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
  setTelegramBackHandler(() => { void showMenu() })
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
  setTelegramBackHandler(() => { void showMenu() })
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
  setTelegramBackHandler(() => { void showMenu() })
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