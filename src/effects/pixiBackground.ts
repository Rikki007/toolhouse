import { Application, Assets, Sprite } from 'pixi.js'
import { resizeBackground, resizeRotatedStretch, resizeToStretch } from '../utils/pixiHelpers.ts'

export type PixiBackgroundResizeMode = 'cover' | 'stretch'

export interface PixiBackgroundConfig {
  /** Контейнер, в который будет добавлен canvas */
  container: HTMLElement
  /** URL фонового изображения */
  backgroundUrl: string
  /** Режим масштабирования: cover (с сохранением пропорций) или stretch (растянуть) */
  resizeMode?: PixiBackgroundResizeMode
  /** Поворот фона в градусах (положительный — по часовой стрелке) */
  rotation?: number
  /** Цвет фона (используется если картинка не загрузилась) */
  backgroundColor?: number
}

let currentApp: Application | null = null
let currentBackgroundUrl: string | null = null

/**
 * Инициализирует PixiJS canvas с фоном.
 * @returns объект с функцией очистки и экземпляром Application
 */
export async function initPixiBackground(config: PixiBackgroundConfig): Promise<{
  /** Функция для очистки (удаляет canvas, слушатели, уничтожает приложение) */
  cleanup: () => void
  /** Экземпляр Application, на который добавлен фон */
  app: Application
}> {
  const {
    container,
    backgroundUrl,
    resizeMode = 'stretch',
    rotation = 0,
    backgroundColor = 0x000000,
  } = config

  // Очистка предыдущего экземпляра если есть
  if (currentApp) {
    if (currentBackgroundUrl) {
      await Assets.unload(currentBackgroundUrl)
      currentBackgroundUrl = null
    }
    currentApp.destroy(true, { children: true, texture: false })
    currentApp = null
  }

  currentApp = new Application()

  try {
    // resizeTo: container — canvas совпадает с вертикальной колонкой #app,
    // а не с окном браузера. Иначе на десктопе фон растягивался бы
    // на всю ширину окна и не совпадал с ограниченной областью игры.
    await currentApp.init({ background: backgroundColor, resizeTo: container })
    container.appendChild(currentApp.canvas)

    const texture = await Assets.load(backgroundUrl)
    const bgSprite = new Sprite(texture)
    currentApp.stage.addChild(bgSprite)
    currentBackgroundUrl = backgroundUrl

    // Обработчик ресайза
    const resizeHandler = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w <= 0 || h <= 0) return
      if (rotation !== 0) {
        // С поворотом растягиваем с запасом, чтобы не было пустых углов
        resizeRotatedStretch(bgSprite, w, h, (rotation * Math.PI) / 180)
      } else if (resizeMode === 'cover') {
        resizeBackground(bgSprite, w, h)
      } else {
        resizeToStretch(bgSprite, w, h)
      }
    }

    // Первичное масштабирование
    resizeHandler()

    window.addEventListener('resize', resizeHandler)

    // Возвращаем объект с функцией очистки и приложением
    return {
      cleanup: () => {
        window.removeEventListener('resize', resizeHandler)
        if (currentApp) {
          if (currentBackgroundUrl) {
            void Assets.unload(currentBackgroundUrl)
            currentBackgroundUrl = null
          }
          currentApp.destroy(true, { children: true, texture: false })
          currentApp = null
        }
      },
      app: currentApp,
    }
  } catch (error) {
    console.error('❌ Ошибка инициализации PixiJS фона:', error)
    // Даже при ошибке возвращаем объект с функцией очистки
    return {
      cleanup: () => {
        if (currentApp) {
          if (currentBackgroundUrl) {
            void Assets.unload(currentBackgroundUrl)
            currentBackgroundUrl = null
          }
          currentApp.destroy(true, { children: true, texture: false })
          currentApp = null
        }
      },
      app: currentApp!,
    }
  }
}

